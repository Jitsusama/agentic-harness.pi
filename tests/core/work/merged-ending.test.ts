/**
 * A merge ends the branch it merged.
 *
 * These run real git against a remote beside the checkout, since what
 * matters is what each is left holding: a branch that went though
 * something still stood on it is work or a pull request lost.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	endMergedBranch,
	type MergedChange,
} from "../../../lib/core/work/merged-ending.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

/** Real git, answering as the work layer's exec does. */
const exec: Exec = async (command, args) => {
	const { execFile } = await import("node:child_process");
	const { promisify } = await import("node:util");
	try {
		const { stdout, stderr } = await promisify(execFile)(command, [...args]);
		return { code: 0, stdout, stderr };
	} catch (error) {
		const e = error as { code?: number; stdout?: string; stderr?: string };
		return {
			code: typeof e.code === "number" ? e.code : 1,
			stdout: e.stdout ?? "",
			stderr: e.stderr ?? "",
		};
	}
};

const BRANCH = "lane/tidy-the-shelf";

let root: string;
let origin: string;
let checkout: string;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "merged-ending-"));
	// Named as a host names a repository, so the checkout's origin can be
	// told from another's.
	mkdirSync(join(root, "acme"));
	origin = join(root, "acme", "tern");
	const made = await freshRepo("ending-origin");
	await git(made, "clone", "-q", made, origin);
	disposeRepo(made);
	checkout = join(root, "checkout");
	await git(root, "clone", "-q", origin, checkout);
	await git(checkout, "config", "user.email", "test@example.com");
	await git(checkout, "config", "user.name", "Test");
	await git(checkout, "config", "commit.gpgsign", "false");
	await git(origin, "config", "user.email", "test@example.com");
	await git(origin, "config", "user.name", "Test");
	await git(origin, "config", "commit.gpgsign", "false");
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Commit on the branch in the checkout, push it, and go back to trunk. */
async function pushedWork(): Promise<string> {
	const trunk = await git(checkout, "rev-parse", "--abbrev-ref", "HEAD");
	await git(checkout, "checkout", "-q", "-b", BRANCH);
	writeFileSync(join(checkout, "shelf.md"), "tidy\n");
	await git(checkout, "add", ".");
	await git(checkout, "commit", "-qm", "tidy the shelf");
	await git(checkout, "push", "-q", "-u", "origin", BRANCH);
	await git(checkout, "checkout", "-q", trunk.trim());
	return (await git(checkout, "rev-parse", BRANCH)).trim();
}

/** Merge the branch into the remote's trunk, as its host does. */
async function mergedOnOrigin(): Promise<void> {
	await git(origin, "merge", "-q", "--no-ff", "-m", "merge it", BRANCH);
}

/** The change as the act that merged it knows it, nothing holding it. */
async function merged(over: Partial<MergedChange> = {}): Promise<MergedChange> {
	const head = await pushedWork();
	await mergedOnOrigin();
	const base = (await git(origin, "rev-parse", "--abbrev-ref", "HEAD")).trim();
	return {
		branch: BRANCH,
		head,
		base,
		repo: "acme/tern",
		proposedHere: true,
		holding: async () => 0,
		kept: async () => false,
		...over,
	};
}

/**
 * Real git, but for the first call whose arguments hold `word`, which
 * `instead` answers: a remote that fails, or one that moves between two
 * of this code's own commands.
 */
function butFor(word: string, instead: Exec): Exec {
	let met = false;
	return async (command, args) => {
		if (!met && args.includes(word)) {
			met = true;
			return instead(command, args);
		}
		return exec(command, args);
	};
}

/** A command that failed, saying `words`. */
const failing =
	(words: string): Exec =>
	async () => ({ code: 1, stdout: "", stderr: words });

/** How a commit is said in a line. */
const short = (commit: string | undefined): string =>
	(commit ?? "").slice(0, 12);

/** Whether `ref` stands in the repository at `at`. */
async function stands(at: string, ref: string): Promise<boolean> {
	const found = await exec("git", [
		"-C",
		at,
		"rev-parse",
		"--verify",
		"--quiet",
		ref,
	]);
	return found.code === 0;
}

describe("the branch of a change that has just merged", () => {
	it("goes from the remote and from the checkout, said in one line", async () => {
		const change = await merged();

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: true,
			local: true,
			said: `Its branch ${BRANCH} (${short(change.head)}) went from origin and from this checkout.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(false);
		expect(
			await stands(checkout, `refs/remotes/origin/${BRANCH}`),
			"the checkout's view of the remote's",
		).toBe(false);
	});

	it("stays where an open change is based on it, since its host would close that change for good", async () => {
		const change = await merged({ holding: async () => 1 });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since 1 open change is based on it or proposes it too.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays where what holds it couldn't be read", async () => {
		const change = await merged({ holding: async () => undefined });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since whether an open change is based on it couldn't be read.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("stays where no record here says a tool put the change up", async () => {
		const change = await merged({ proposedHere: false });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since no record on this machine says a tool here put the change up.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays on a remote that has moved it since the merge, and still goes from the checkout", async () => {
		const change = await merged();
		await git(origin, "checkout", "-q", BRANCH);
		writeFileSync(join(origin, "later.md"), "more\n");
		await git(origin, "add", ".");
		await git(origin, "commit", "-qm", "pushed after the merge");
		const moved = (await git(origin, "rev-parse", "HEAD")).trim();
		await git(origin, "checkout", "-q", change.base);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: true,
			said: `Its branch ${BRANCH} stays on origin, which has it at ${moved.slice(0, 12)} now and not the head that merged, and went from this checkout.`,
		});
		expect(
			(await git(origin, "rev-parse", `refs/heads/${BRANCH}`)).trim(),
		).toBe(moved);
	});

	it("stays in a checkout that has it out, and still goes from the remote", async () => {
		const change = await merged();
		await git(checkout, "checkout", "-q", BRANCH);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: true,
			local: false,
			said: `Its branch ${BRANCH} (${short(change.head)}) went from origin, and stays in this checkout, where a tree has it out, a branch is stacked on it or trunk as fetched lacks it.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	// Said as it is found, not as gone: a change from a fork names a
	// branch its base repository never held.
	it("is said as not on origin where the remote took it itself, and the checkout's view of it goes too", async () => {
		const change = await merged();
		await git(origin, "branch", "-q", "-D", BRANCH);
		expect(
			await stands(checkout, `refs/remotes/origin/${BRANCH}`),
			"the checkout's view of the remote's, before",
		).toBe(true);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: true,
			said: `Its branch ${BRANCH} is not on origin, and went from this checkout.`,
		});
		expect(
			await stands(checkout, `refs/remotes/origin/${BRANCH}`),
			"the checkout's view of the remote's",
		).toBe(false);
	});

	it("stays where another merged change was based on it or proposed it, since it is kept beyond this change", async () => {
		const change = await merged({ kept: async () => true });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since another merged change was based on it or proposed it, so it is taken for one kept beyond this change.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays where whether it is kept beyond this change couldn't be read", async () => {
		const change = await merged({ kept: async () => undefined });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since whether it is kept beyond this change couldn't be read.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("stays where its forge doesn't answer in the time one command has, rather than hold the merge's answer", async () => {
		const change = await merged({ holding: () => new Promise(() => {}) });
		const began = Date.now();

		const ended = await endMergedBranch(exec, checkout, change, 50);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since whether an open change is based on it couldn't be read.`,
		);
		expect(Date.now() - began, "milliseconds waited").toBeLessThan(4000);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("stays where the checkout pushes origin somewhere else than it fetches from", async () => {
		const change = await merged();
		await git(
			checkout,
			"config",
			"remote.origin.pushurl",
			join(root, "acme", "heron"),
		);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since the checkout pushes origin somewhere other than acme/tern.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("says an origin that can't be read as that, not as another repository's", async () => {
		const change = await merged();
		await git(checkout, "remote", "remove", "origin");

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toContain(
			`Its branch ${BRANCH} stays, since the checkout's origin couldn't be read (`,
		);
		expect(ended.said).not.toContain("is not acme/tern");
	});

	// The lease is what refuses here: read at the head that merged, the
	// branch moves before the delete reaches the remote. A bare delete
	// would take the commit pushed in between.
	it("loses no commit pushed between its read of the remote and its delete", async () => {
		const change = await merged();
		let moved = "";
		const racing = butFor("ls-remote", async (command, args) => {
			const read = await exec(command, args);
			await git(origin, "checkout", "-q", BRANCH);
			writeFileSync(join(origin, "later.md"), "more\n");
			await git(origin, "add", ".");
			await git(origin, "commit", "-qm", "pushed as the delete was sent");
			moved = (await git(origin, "rev-parse", "HEAD")).trim();
			await git(origin, "checkout", "-q", change.base);
			return read;
		});

		const ended = await endMergedBranch(racing, checkout, change);

		expect(ended.remote, "said as gone from the remote").toBe(false);
		expect(
			(await git(origin, "rev-parse", `refs/heads/${BRANCH}`)).trim(),
		).toBe(moved);
		// Not said as the remote's refusal alone: a guard here, or the
		// clock, ends a delete the same way.
		expect(ended.said).toContain(
			`Its branch ${BRANCH} may still be on origin, where the delete didn't go through (`,
		);
	});

	it("stays on a remote that can't be read, said with what git said", async () => {
		const change = await merged();

		const ended = await endMergedBranch(
			butFor("ls-remote", failing("fatal: unable to access the remote")),
			checkout,
			change,
		);

		expect(ended.remote, "said as gone from the remote").toBe(false);
		expect(ended.said).toContain(
			`Its branch ${BRANCH} stays on origin, which couldn't be read (fatal: unable to access the remote)`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	// A host's commonest landing: trunk holds the change as one new
	// commit, so the branch's own commits are on no branch once it goes.
	it("goes from the remote after a squash, named with the commit it stood at, and stays in the checkout", async () => {
		const head = await pushedWork();
		await git(origin, "merge", "-q", "--squash", BRANCH);
		await git(origin, "commit", "-qm", "tidy the shelf (squashed)");
		const base = (
			await git(origin, "rev-parse", "--abbrev-ref", "HEAD")
		).trim();

		const ended = await endMergedBranch(exec, checkout, {
			branch: BRANCH,
			head,
			base,
			repo: "acme/tern",
			proposedHere: true,
			holding: async () => 0,
			kept: async () => false,
		});

		expect(ended).toEqual({
			remote: true,
			local: false,
			said: `Its branch ${BRANCH} (${short(head)}) went from origin, and stays in this checkout, where a tree has it out, a branch is stacked on it or trunk as fetched lacks it.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("says trunk couldn't be fetched where it couldn't, rather than that trunk lacks the branch", async () => {
		const change = await merged();

		const ended = await endMergedBranch(
			butFor("fetch", failing("fatal: unable to access the remote")),
			checkout,
			change,
		);

		expect(ended).toEqual({
			remote: true,
			local: false,
			said: `Its branch ${BRANCH} (${short(change.head)}) went from origin, and stays in this checkout, since trunk couldn't be fetched to judge it by.`,
		});
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("still says what the remote took where git fails after it", async () => {
		const change = await merged();
		const breaking = butFor("rev-parse", async () => {
			throw new Error("spawn git EAGAIN");
		});

		const ended = await endMergedBranch(breaking, checkout, change);

		expect(ended.remote, "said as gone from the remote").toBe(true);
		expect(ended.local, "said as gone from the checkout").toBe(false);
		expect(ended.said).toContain(
			"went from origin, and stays in this checkout",
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
	});

	it("stays where the checkout's origin is another repository's", async () => {
		const change = await merged({ repo: "acme/heron" });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since the checkout's origin is not acme/heron.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays where the head it merged at wasn't read, or no checkout was named", async () => {
		const change = await merged();

		const unread = await endMergedBranch(exec, checkout, {
			...change,
			head: undefined,
		});
		const nowhere = await endMergedBranch(exec, undefined, change);

		expect(unread.said).toBe(
			`Its branch ${BRANCH} stays, since the head it merged at wasn't read.`,
		);
		expect(nowhere.said).toBe(
			`Its branch ${BRANCH} stays, since no checkout of its repository was named.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("never deletes the branch a change merged into, or a name that is no branch's", async () => {
		const change = await merged();

		const trunk = await endMergedBranch(exec, checkout, {
			...change,
			branch: change.base,
		});
		const odd = await endMergedBranch(exec, checkout, {
			...change,
			branch: "refs/heads/x y",
		});

		expect(trunk.said).toBe(
			`Its branch ${change.base} stays, since its name is not one this tool deletes.`,
		);
		expect(odd.remote || odd.local, "an odd name").toBe(false);
		expect(await stands(origin, `refs/heads/${change.base}`), "trunk").toBe(
			true,
		);
	});

	it("says why and fails nothing where git can't be run", async () => {
		const change = await merged();
		const broken: Exec = async () => {
			throw new Error("spawn git ENOENT");
		};

		const ended = await endMergedBranch(broken, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since ending it failed (spawn git ENOENT).`,
		});
	});
});
