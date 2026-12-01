/**
 * Where a local range's base is read: from where its head leaves a fresh
 * trunk when the base names the trunk, at its upstream's tip when a
 * local branch off the trunk has only fallen behind it, and as named
 * otherwise. Run against real repositories, a clone of a bare origin
 * that another checkout pushes to, since what is checked is what git
 * says about them.
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	EXIT_TIMED_OUT,
	type Exec,
	spawnExec,
} from "../../../lib/core/exec/index.ts";
import {
	clearReviewProviders,
	createDraftStore,
	createGitProvider,
	createReviewEngine,
	filePath,
	registerReviewProvider,
} from "../../../lib/core/review/index.ts";
import {
	TRUNK_FETCH_MS,
	upstreamBase,
} from "../../../lib/core/review/upstream-base.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

/** The checkout other people push the trunk from. */
let elsewhere: string;
/** The bare repository both checkouts call origin. */
let origin: string;
/** The checkout the range is asked about in. */
let clone: string;
/** The trunk's first commit, where the clone's origin/main stands. */
let first: string;
const exec = spawnExec();
const fetch = spawnExec({ timeoutMs: TRUNK_FETCH_MS });

beforeEach(async () => {
	elsewhere = await freshRepo("upstream-elsewhere");
	origin = await freshRepo("upstream-origin");
	clone = await freshRepo("upstream-clone");
	disposeRepo(origin);
	disposeRepo(clone);
	await git(elsewhere, "clone", "-q", "--bare", elsewhere, origin);
	await git(elsewhere, "remote", "add", "origin", origin);
	await git(elsewhere, "clone", "-q", origin, clone);
	await git(clone, "config", "user.name", "Test");
	// A clone keeps none of its origin's config, so the fixture's own
	// identity, and its signing turned off, are set again here.
	await git(clone, "config", "user.email", "test@example.com");
	await git(clone, "config", "commit.gpgsign", "false");
	first = await git(clone, "rev-parse", "origin/main");
});

afterEach(() => {
	disposeRepo(elsewhere);
	disposeRepo(origin);
	disposeRepo(clone);
	clearReviewProviders();
});

async function commit(repo: string, file: string): Promise<string> {
	writeFileSync(join(repo, file), `${file}\n`);
	await git(repo, "add", file);
	await git(repo, "commit", "-q", "-m", `feat: add ${file}`);
	return git(repo, "rev-parse", "HEAD");
}

/** How many commits the trunk has moved on by, so each adds a file of its own. */
let moved = 0;

/** The trunk moves on in origin, which the clone has not fetched. */
async function trunkMoves(by: number): Promise<string> {
	let tip = "";
	for (let at = 0; at < by; at += 1) {
		moved += 1;
		tip = await commit(elsewhere, `t${moved}.ts`);
	}
	await git(elsewhere, "push", "-q", "origin", "main");
	return tip;
}

/** A branch cut from `from` in the clone, with one commit of its own. */
async function branch(name: string, from: string): Promise<string> {
	await git(clone, "checkout", "-q", "-b", name, from);
	return commit(clone, `${name}.ts`);
}

/** The fetch, counting the times it is asked to run. */
function counted(): { fetch: Exec; runs: string[][] } {
	const runs: string[][] = [];
	return {
		runs,
		fetch: (command, args) => {
			runs.push(args);
			return fetch(command, args);
		},
	};
}

describe("a base that names the trunk", () => {
	it("is read from the merge base when its sha is from before the head was rebased", async () => {
		await branch("topic", "origin/main");
		const tip = await trunkMoves(2);
		await git(clone, "fetch", "-q", "origin");
		await git(clone, "rebase", "-q", "origin/main", "topic");

		expect(
			await upstreamBase(exec, fetch, clone, first, "topic"),
			"the old base sha would hand reviewers the trunk's two commits too",
		).toEqual({
			reason: "trunk",
			ref: "origin/main",
			commit: tip,
			named: first,
		});
	});

	it("is read against origin's trunk as it is now, fetching a stale tracking ref first", async () => {
		const tip = await trunkMoves(2);
		// The head was cut from the fresh trunk elsewhere; only it was fetched.
		await git(elsewhere, "checkout", "-q", "-b", "topic");
		await commit(elsewhere, "topic.ts");
		await git(elsewhere, "push", "-q", "origin", "topic");
		await git(clone, "fetch", "-q", "origin", "topic:topic");

		expect(
			await upstreamBase(exec, fetch, clone, "origin/main", "topic"),
		).toEqual({
			reason: "trunk",
			ref: "origin/main",
			commit: tip,
			named: first,
		});
		expect(
			await git(clone, "rev-parse", "origin/main"),
			"the trunk alone was fetched into its tracking ref",
		).toBe(tip);
	});

	it("is read at a prefetch ref, fetching nothing", async () => {
		const tip = await trunkMoves(2);
		await git(elsewhere, "checkout", "-q", "-b", "topic");
		await commit(elsewhere, "topic.ts");
		await git(elsewhere, "push", "-q", "origin", "topic");
		await git(clone, "fetch", "-q", "origin", "topic:topic");
		await git(clone, "update-ref", "refs/prefetch/remotes/origin/main", tip);
		const { fetch: watched, runs } = counted();

		expect(await upstreamBase(exec, watched, clone, "main", "topic")).toEqual({
			reason: "trunk",
			ref: "refs/prefetch/remotes/origin/main",
			commit: tip,
			named: first,
		});
		expect(runs, "a prefetched repository was fetched").toEqual([]);
		expect(await git(clone, "rev-parse", "origin/main")).toBe(first);
	});

	it("is read from the tracking ref as it stands when the fetch fails, and says why", async () => {
		await branch("topic", "origin/main");
		await git(clone, "remote", "set-url", "origin", join(clone, "gone"));

		expect(
			await upstreamBase(exec, fetch, clone, "main", "topic"),
		).toMatchObject({
			reason: "trunk",
			ref: "origin/main",
			commit: first,
			named: first,
			stale: expect.stringMatching(/gone/),
		});
	});

	it("is read as named when the merge base is what it names", async () => {
		await branch("topic", "origin/main");

		expect(
			await upstreamBase(exec, fetch, clone, "main", "topic"),
		).toBeUndefined();
	});

	it("reads the trunk's name from origin's HEAD only when it is a plain branch's, so a planted one never reaches the fetch as an option", async () => {
		await branch("topic", "origin/main");
		const marker = join(clone, "planted");
		// Any command that writes the repository may write this file.
		writeFileSync(
			join(clone, ".git/refs/remotes/origin/HEAD"),
			`ref: refs/remotes/origin/--upload-pack=touch\${IFS}${marker}\n`,
		);
		const { fetch: watched, runs } = counted();

		expect(
			await upstreamBase(exec, watched, clone, "origin/main", "topic"),
		).toBeUndefined();
		expect(existsSync(marker), "the planted program ran").toBe(false);
		expect(runs.flat().filter((word) => word.includes("upload-pack"))).toEqual(
			[],
		);
		expect(runs[0]?.slice(-3)).toEqual([
			"--end-of-options",
			"origin",
			"+refs/heads/main:refs/remotes/origin/main",
		]);
	});

	it("is read at the tracking ref when it is newer than the prefetch ref", async () => {
		const tip = await trunkMoves(2);
		await git(clone, "update-ref", "refs/prefetch/remotes/origin/main", first);
		await git(clone, "fetch", "-q", "origin");
		await branch("topic", "origin/main");

		expect(
			await upstreamBase(exec, fetch, clone, first, "topic"),
			"an older prefetch would read the trunk's two commits as the change's",
		).toEqual({
			reason: "trunk",
			ref: "origin/main",
			commit: tip,
			named: first,
		});
	});

	it("says a fetch that ran past its time as that", async () => {
		await branch("topic", "origin/main");
		const slow: Exec = async () => ({
			code: EXIT_TIMED_OUT,
			stdout: "",
			stderr: "remote: counting objects\n",
		});

		expect(
			await upstreamBase(exec, slow, clone, "main", "topic"),
		).toMatchObject({ stale: `git fetch ran past ${TRUNK_FETCH_MS / 1000} s` });
	});

	it("counts a local branch of the trunk's name as the trunk while it tracks origin's, commits of its own and all", async () => {
		await git(clone, "checkout", "-q", "main");
		const own = await commit(clone, "local-only.ts");
		await branch("topic", "origin/main");

		expect(
			await upstreamBase(exec, fetch, clone, "main", "topic"),
			"main..topic, topic cut from origin's trunk, would be refused",
		).toEqual({
			reason: "trunk",
			ref: "origin/main",
			commit: first,
			named: own,
		});
	});

	it("leaves a tracking local trunk's unpushed commits out of a topic cut from it", async () => {
		await git(clone, "checkout", "-q", "main");
		await commit(clone, "local-only.ts");
		await branch("topic", "main");

		expect(
			await upstreamBase(exec, fetch, clone, "main", "topic"),
			"the merge base with origin's trunk would review the local main's own commit as the change's",
		).toBeUndefined();
	});

	it("counts no local branch of the trunk's name that tracks another branch", async () => {
		await git(clone, "push", "-q", "origin", "origin/main:refs/heads/other");
		await git(clone, "fetch", "-q", "origin", "other");
		await git(clone, "branch", "-q", "--set-upstream-to=origin/other", "main");
		await git(clone, "checkout", "-q", "main");
		await commit(clone, "local-only.ts");
		await branch("topic", "origin/main");

		await expect(
			upstreamBase(exec, fetch, clone, "main", "topic"),
		).rejects.toThrow(/is on neither topic nor origin\/main/);
	});

	it("refuses a head that parted from both the trunk and a tracking local trunk", async () => {
		await git(clone, "checkout", "-q", "main");
		await commit(clone, "local-only.ts");
		await branch("topic", "main");
		await trunkMoves(1);
		await git(clone, "fetch", "-q", "origin", "main");
		await git(clone, "merge", "-q", "--no-edit", "origin/main");

		await expect(
			upstreamBase(exec, fetch, clone, "main", "topic"),
		).rejects.toThrow(/neither holds the other/);
	});

	it("reads a local branch of the trunk's name that tracks nothing as named", async () => {
		await git(clone, "checkout", "-q", "main");
		await commit(clone, "local-only.ts");
		await git(clone, "branch", "--unset-upstream", "main");
		await branch("topic", "main");

		expect(
			await upstreamBase(exec, fetch, clone, "main", "topic"),
			"the merge base with origin's trunk would review the local main's own commit too",
		).toBeUndefined();
	});

	it("refuses a landed head its base already holds, since the range is empty", async () => {
		const landed = await trunkMoves(1);
		await git(clone, "fetch", "-q", "origin");

		await expect(
			upstreamBase(exec, fetch, clone, "origin/main", landed),
		).rejects.toThrow(/has landed on origin\/main.*range is empty/);
	});

	it("is read as named when the trunk already holds the head", async () => {
		const landed = await trunkMoves(1);
		await trunkMoves(1);
		await git(clone, "fetch", "-q", "origin");

		expect(
			await upstreamBase(exec, fetch, clone, first, landed),
			"a landed head reads the commits since the base named",
		).toBeUndefined();
	});
});

describe("a base off the trunk", () => {
	it("is read as named when the head holds it, as a stack's parent", async () => {
		const parent = await branch("parent", "origin/main");
		await branch("child", "parent");
		await trunkMoves(1);

		expect(
			await upstreamBase(exec, fetch, clone, "parent", "child"),
		).toBeUndefined();
		expect(
			await upstreamBase(exec, fetch, clone, parent, "child"),
		).toBeUndefined();
	});

	it("is refused when neither the head nor the trunk holds it, naming the merge base", async () => {
		await branch("side", "origin/main");
		await branch("topic", "origin/main");

		await expect(
			upstreamBase(exec, fetch, clone, "side", "topic"),
		).rejects.toThrow(
			`Ask with ${first} as the base, the merge base of origin/main and topic.`,
		);
	});

	it("is its upstream's tip when the local branch has only fallen behind", async () => {
		await git(elsewhere, "checkout", "-q", "-b", "release");
		await commit(elsewhere, "release.ts");
		await git(elsewhere, "push", "-q", "origin", "release");
		await git(clone, "fetch", "-q", "origin");
		await git(clone, "branch", "-q", "release", "origin/release");
		await commit(elsewhere, "r1.ts");
		const r2 = await commit(elsewhere, "r2.ts");
		await git(elsewhere, "push", "-q", "origin", "release");
		await git(clone, "fetch", "-q", "origin");
		await branch("topic", "origin/release");

		expect(await upstreamBase(exec, fetch, clone, "release", "topic")).toEqual({
			reason: "behind",
			ref: "origin/release",
			commit: r2,
			behind: 2,
		});
	});

	it("is the tracking ref's tip, never a tag of the same short name", async () => {
		await git(elsewhere, "checkout", "-q", "-b", "release");
		const cut = await commit(elsewhere, "release.ts");
		await git(elsewhere, "push", "-q", "origin", "release");
		await git(clone, "fetch", "-q", "origin");
		await git(clone, "branch", "-q", "release", "origin/release");
		const tip = await commit(elsewhere, "r1.ts");
		await git(elsewhere, "push", "-q", "origin", "release");
		await git(clone, "fetch", "-q", "origin");
		// A tag of the upstream's short name, which git finds before a
		// remote-tracking ref of the same name.
		await git(clone, "update-ref", "refs/tags/origin/release", cut);
		await branch("topic", "remotes/origin/release");

		expect(
			await upstreamBase(exec, fetch, clone, "release", "topic"),
			"the upstream's own tip, under the name git gives it beside the tag",
		).toMatchObject({ ref: "remotes/origin/release", commit: tip });
	});

	it("is read as named when it tracks nothing", async () => {
		// Not even where git would set one up for a branch cut from a
		// remote's, as branch.autoSetupMerge may say.
		await git(
			clone,
			"checkout",
			"-q",
			"--no-track",
			"-b",
			"solo",
			"origin/main",
		);
		await commit(clone, "solo.ts");
		await branch("topic", "solo");

		expect(
			await upstreamBase(exec, fetch, clone, "solo", "topic"),
		).toBeUndefined();
	});
});

describe("a runner that says yes to everything and prints nothing", () => {
	it("reads no commit from a blank answer, so the range isn't refused as landed", async () => {
		const blank: Exec = async () => ({ code: 0, stdout: "", stderr: "" });

		expect(
			await upstreamBase(blank, blank, clone, "main", "topic"),
		).toBeUndefined();
	});
});

describe("a checkout with no origin", () => {
	it("reads its base as named, refusing nothing, since there is no trunk to read", async () => {
		const repo = await freshRepo("upstream-alone");
		try {
			await git(repo, "checkout", "-q", "-b", "side");
			await commit(repo, "side.ts");
			await git(repo, "checkout", "-q", "-b", "topic", "main");
			await commit(repo, "topic.ts");

			expect(
				await upstreamBase(exec, fetch, repo, "side", "topic"),
			).toBeUndefined();
		} finally {
			disposeRepo(repo);
		}
	});
});

describe("a range bound from a checkout", () => {
	it("diffs from the merge base it describes", async () => {
		await branch("topic", "origin/main");
		await trunkMoves(2);
		await git(clone, "fetch", "-q", "origin");
		await git(clone, "rebase", "-q", "origin/main", "topic");
		registerReviewProvider(createGitProvider({ exec }));
		const drafts = mkdtempSync(join(tmpdir(), "upstream-drafts-"));
		try {
			const engine = createReviewEngine({
				exec,
				fetch,
				store: createDraftStore(drafts),
			});

			const bound = await engine.fromLocal(clone, {
				base: first,
				head: "topic",
			});
			const files = (await bound.diffModel()).files.map(filePath);

			expect(files, "the trunk's own commits were diffed too").toEqual([
				"topic.ts",
			]);
			expect(bound.target).toMatchObject({ kind: "range", base: first });
		} finally {
			rmSync(drafts, { recursive: true, force: true });
		}
	});
});
