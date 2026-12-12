/**
 * A branch asked to start from a remote's branch starts from where that
 * branch is now, not where the last fetch left it.
 *
 * Run against real repositories: a bare origin, a clone that falls behind
 * it, and a second clone that pushes past it, since what is being checked
 * is what git's tracking ref says after the fetch.
 */

import {
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { forgetTreeBroker } from "../../../extensions/work-integration/broker.ts";
import workIntegration from "../../../extensions/work-integration/index.ts";
import { spawnExec } from "../../../lib/core/exec/index.ts";
import {
	FETCHED_LATELY_MS,
	refreshStart,
	remoteBranchOf,
} from "../../../lib/core/work/fresh-start.ts";
import {
	type TreeClaims,
	WORK_TREE_CLAIMS,
} from "../../../lib/core/work/index.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import {
	activateWith,
	HEADLESS,
	toolNamed,
} from "../support/review-extension.ts";

let seed: string;
let place: string;
let origin: string;
let behind: string;
let ahead: string;
let savedState: string | undefined;
let savedHome: string | undefined;

beforeEach(async () => {
	savedState = process.env.XDG_STATE_HOME;
	savedHome = process.env.HOME;
	forgetTreeBroker();
	seed = await freshRepo("fresh-start-seed");
	place = realpathSync(mkdtempSync(join(tmpdir(), "fresh-start-")));
	origin = join(place, "origin.git");
	// pi runs git in a tree it cuts only when the tree's repository is
	// one the fence guards, a checkout under the home's src.
	behind = join(place, "src", "behind");
	ahead = join(place, "ahead");
	process.env.HOME = place;
	await git(place, "clone", "-q", "--bare", seed, origin);
	await git(place, "clone", "-q", origin, behind);
	await git(place, "clone", "-q", origin, ahead);
	process.env.XDG_STATE_HOME = join(place, "state");
	for (const dir of [behind, ahead]) {
		await git(dir, "config", "user.email", "test@example.com");
		await git(dir, "config", "user.name", "Test");
		await git(dir, "config", "commit.gpgsign", "false");
	}
});

afterEach(() => {
	forgetTreeBroker();
	if (savedState === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = savedState;
	if (savedHome === undefined) delete process.env.HOME;
	else process.env.HOME = savedHome;
	disposeRepo(seed);
	rmSync(place, { recursive: true, force: true });
});

/** Push a commit adding `name` to origin's main from the other clone; its hash. */
async function moveOriginOn(name = "later"): Promise<string> {
	writeFileSync(join(ahead, `${name}.md`), `${name}\n`);
	await git(ahead, "add", `${name}.md`);
	await git(ahead, "commit", "-qm", name);
	await git(ahead, "push", "-q", "origin", "main");
	return git(ahead, "rev-parse", "HEAD");
}

describe("the remote branch a start point names", () => {
	it("is read from the remote's name and the rest", () => {
		expect(remoteBranchOf("origin/main", ["origin"])).toEqual({
			remote: "origin",
			branch: "main",
		});
		expect(remoteBranchOf("origin/jg/topic", ["origin"])).toEqual({
			remote: "origin",
			branch: "jg/topic",
		});
	});

	it("takes the longest remote a name could belong to", () => {
		expect(
			remoteBranchOf("origin/mirror/main", ["origin", "origin/mirror"]),
		).toEqual({ remote: "origin/mirror", branch: "main" });
	});

	it("reads the full spellings of a remote's branch the same way", () => {
		const main = { remote: "origin", branch: "main" };
		expect(remoteBranchOf("refs/remotes/origin/main", ["origin"])).toEqual(
			main,
		);
		expect(remoteBranchOf("remotes/origin/main", ["origin"])).toEqual(main);
		expect(remoteBranchOf(" origin/main ", ["origin"])).toEqual(main);
	});

	it("is nothing for a local branch or a commit", () => {
		expect(remoteBranchOf("main", ["origin"])).toBeUndefined();
		expect(remoteBranchOf("0f34b0ba", ["origin"])).toBeUndefined();
		expect(remoteBranchOf("origin/", ["origin"])).toBeUndefined();
	});

	it("is nothing for a start point the branch call will refuse, so it costs no fetch", () => {
		// `origin/*` would otherwise have become a forced fetch of every branch.
		expect(remoteBranchOf("origin/*", ["origin"])).toBeUndefined();
		expect(remoteBranchOf("origin/main~1", ["origin"])).toBeUndefined();
		expect(remoteBranchOf("origin/a:b", ["origin"])).toBeUndefined();
	});
});

/** The work tool, holding the behind clone as a quest's tree. */
function workTool() {
	const stub = activateWith(workIntegration);
	stub.pi.events.on(WORK_TREE_CLAIMS, (data) => {
		(data as TreeClaims).paths.push(behind);
	});
	const work = toolNamed(stub, "work");
	return (args: Record<string, unknown>) =>
		work.execute("call", args, undefined, undefined, HEADLESS) as Promise<{
			content: { text: string }[];
			details?: { ok?: boolean; fresh?: boolean };
		}>;
}

describe("refreshing a start point before branching", () => {
	it("brings a remote's branch up to where the remote has it now", async () => {
		const now = await moveOriginOn();
		expect(await git(behind, "rev-parse", "origin/main")).not.toBe(now);

		const said = await refreshStart(spawnExec(), behind, "origin/main");

		expect(said).toEqual({ start: "refs/remotes/origin/main" });
		expect(await git(behind, "rev-parse", "origin/main")).toBe(now);
	});

	it("does not fetch the remote's default pointer, and says to name the branch", async () => {
		await git(behind, "remote", "set-head", "origin", "main");

		const said = await refreshStart(spawnExec(), behind, "origin/HEAD");

		expect(said.start).toBe("refs/remotes/origin/HEAD");
		expect(said.stale).toMatch(/name the branch itself/);
	});

	it("brings it up even where the checkout's configured fetch leaves that branch out", async () => {
		// A large repository's checkout is often set to fetch only a few branches.
		await git(
			behind,
			"config",
			"remote.origin.fetch",
			"+refs/heads/elsewhere:refs/remotes/origin/elsewhere",
		);
		const now = await moveOriginOn();

		await refreshStart(spawnExec(), behind, "origin/main");

		expect(await git(behind, "rev-parse", "origin/main")).toBe(now);
	});

	it("is what work branch does, naming the commit the branch starts at", async () => {
		const now = await moveOriginOn();

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(await git(behind, "rev-parse", "jg/topic")).toBe(now);
		expect(answer.content[0]?.text).toContain(
			`is on jg/topic, at ${now.slice(0, 12)} from origin/main.`,
		);
		expect(answer).toMatchObject({ details: { fresh: true } });
		expect(
			await git(behind, "rev-parse", "--abbrev-ref", "jg/topic@{upstream}"),
		).toBe("origin/main");
	});

	it("gives the branch no upstream where the repository says a new branch gets none", async () => {
		// One of git's other spellings of false.
		await git(behind, "config", "branch.autoSetupMerge", "no");

		await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(
			await git(behind, "rev-parse", "--abbrev-ref", "HEAD"),
			"the branch was made",
		).toBe("jg/topic");

		expect(
			await git(behind, "config", "--get-regexp", "^branch\\."),
		).not.toContain("jg/topic");
	});

	it("says where the upstream couldn't be set, the branch standing", async () => {
		const now = await moveOriginOn();
		// Git writes its config through this lock, and refuses while it stands.
		writeFileSync(join(behind, ".git", "config.lock"), "");

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(await git(behind, "rev-parse", "jg/topic")).toBe(now);
		expect(answer.content[0]?.text).toContain("is on jg/topic");
		expect(answer.content[0]?.text).toContain(
			"Its upstream couldn't be set to refs/remotes/origin/main (error: could not lock config file .git/config: File exists); `git branch --set-upstream-to=refs/remotes/origin/main jg/topic` sets it.",
		);
	});

	it("moves a branch the tree is already on, as work tree made it at a stale base, up to the remote's branch", async () => {
		// work tree made the branch where the last fetch left main, and
		// tracking nothing, so the move is what sets its upstream.
		await git(
			behind,
			"checkout",
			"-q",
			"--no-track",
			"-b",
			"jg/topic",
			"origin/main",
		);
		const stale = await git(behind, "rev-parse", "HEAD");
		// A staged change and a different one on top, which a hard or
		// mixed reset would each lose.
		writeFileSync(join(behind, "README.md"), "staged\n");
		await git(behind, "add", "README.md");
		writeFileSync(join(behind, "README.md"), "still typing\n");
		const now = await moveOriginOn();

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(answer.content[0]?.text).toContain(
			`is on jg/topic, moved up from ${stale.slice(0, 12)}, at ${now.slice(0, 12)} from origin/main.`,
		);
		expect(answer).toMatchObject({ details: { ok: true, moved: true } });
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(now);
		expect(await git(behind, "branch", "--show-current")).toBe("jg/topic");
		expect(
			await git(behind, "rev-parse", "--abbrev-ref", "jg/topic@{upstream}"),
		).toBe("origin/main");
		expect(await git(behind, "show", ":README.md")).toBe("staged");
		expect(readFileSync(join(behind, "README.md"), "utf8")).toBe(
			"still typing\n",
		);
	});

	it("says a branch already at the remote's branch is there, rather than moved", async () => {
		const now = await moveOriginOn();
		await git(behind, "fetch", "-q", "origin");
		await git(behind, "checkout", "-q", "-b", "jg/topic", "origin/main");

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(answer.content[0]?.text).toContain(
			`is on jg/topic, already, at ${now.slice(0, 12)} from origin/main.`,
		);
		expect(answer).not.toMatchObject({ details: { moved: true } });
	});

	it("leaves the branch and the change alone when the remote's branch would overwrite it", async () => {
		await git(behind, "checkout", "-q", "-b", "jg/topic", "origin/main");
		const stale = await git(behind, "rev-parse", "HEAD");
		// The start adds later.md, which this tree has as its own.
		writeFileSync(join(behind, "later.md"), "mine\n");
		await moveOriginOn();

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(answer).not.toMatchObject({ details: { ok: true } });
		expect(answer.content[0]?.text).toMatch(
			/jg\/topic could not move up to origin\/main, so it was left where it is\. Git said: .*later\.md/,
		);
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(stale);
		expect(readFileSync(join(behind, "later.md"), "utf8")).toBe("mine\n");
	});

	it("moves nothing for a start that is not a remote's branch", async () => {
		await git(behind, "checkout", "-q", "-b", "jg/topic", "main");
		await git(behind, "branch", "jg/ahead", "main");
		writeFileSync(join(behind, "ahead.md"), "ahead\n");
		await git(behind, "checkout", "-q", "jg/ahead");
		await git(behind, "add", "ahead.md");
		await git(behind, "commit", "-qm", "ahead");
		await git(behind, "checkout", "-q", "jg/topic");
		const was = await git(behind, "rev-parse", "jg/topic");

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "jg/ahead",
		});

		expect(answer).not.toMatchObject({ details: { ok: true } });
		expect(answer.content[0]?.text).toMatch(/already exists/);
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(was);
	});

	it("leaves a branch with commits of its own where it is, and says to rebase", async () => {
		await git(behind, "checkout", "-q", "-b", "jg/topic", "origin/main");
		writeFileSync(join(behind, "mine.md"), "mine\n");
		await git(behind, "add", "mine.md");
		await git(behind, "commit", "-qm", "mine");
		const mine = await git(behind, "rev-parse", "HEAD");
		await moveOriginOn();

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(answer).not.toMatchObject({ details: { ok: true } });
		expect(answer.content[0]?.text).toMatch(
			/jg\/topic already exists here with commits origin\/main lacks, so it was not moved.*Rebase it onto origin\/main/,
		);
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(mine);
	});

	it("leaves a branch of that name alone when the tree is on another", async () => {
		await git(behind, "branch", "jg/topic", "origin/main");
		const was = await git(behind, "rev-parse", "jg/topic");
		await moveOriginOn();

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(answer.content[0]?.text).toMatch(
			/jg\/topic already exists and this tree is not on it, so it was left where it is\. Switch this tree to it first, or name a new branch\./,
		);
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(was);
		expect(await git(behind, "branch", "--show-current")).toBe("main");
	});

	it("starts from the remote's branch even when a local branch shares its short name", async () => {
		// A local branch called origin/main makes the short name ambiguous.
		await git(behind, "branch", "origin/main", "HEAD");
		const now = await moveOriginOn();

		await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(await git(behind, "rev-parse", "jg/topic")).toBe(now);
	});

	it("still makes the branch when the fetch fails, and says it is from the last fetch", async () => {
		const before = await git(behind, "rev-parse", "origin/main");
		await git(behind, "remote", "set-url", "origin", join(place, "gone.git"));

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});

		expect(await git(behind, "rev-parse", "jg/topic")).toBe(before);
		expect(answer.content[0]?.text).toMatch(/Could not fetch origin\/main/);
		expect(answer).toMatchObject({ details: { fresh: false } });
	});

	it("keeps the fetch's reason when there was no earlier fetch to fall back on", async () => {
		await git(behind, "remote", "set-url", "origin", join(place, "gone.git"));

		const answer = await workTool()({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/never-fetched",
		});

		expect(answer).not.toMatchObject({ details: { ok: true } });
		expect(answer.content[0]?.text).toMatch(
			/Could not fetch origin\/never-fetched/,
		);
	});

	it("is what work tree does for a new branch, naming the commit it starts at", async () => {
		const now = await moveOriginOn();
		await git(behind, "remote", "set-head", "origin", "main");

		const answer = (await workTool()({
			action: "tree",
			repo: "github:someone/fresh",
			checkout: behind,
			branch: "jg/new",
			purpose: "fresh",
		})) as { content: { text: string }[]; details?: { path?: string } };

		const path = answer.details?.path ?? "";
		expect(await git(path, "rev-parse", "HEAD")).toBe(now);
		expect(answer.content[0]?.text).toContain(`at ${now.slice(0, 12)}`);
	});

	it("is what work rebase does onto a remote's branch", async () => {
		const now = await moveOriginOn();
		await git(behind, "checkout", "-q", "-b", "jg/topic");

		const answer = await workTool()({
			action: "rebase",
			tree: behind,
			onto: "origin/main",
		});

		expect(await git(behind, "rev-parse", "HEAD")).toBe(now);
		expect(answer.content[0]?.text).toContain(
			"jg/topic moved up to origin/main",
		);
	});

	it("fetches nothing for a local start point", async () => {
		const now = await moveOriginOn();
		const before = await git(behind, "rev-parse", "origin/main");

		const said = await refreshStart(spawnExec(), behind, "main");

		expect(said).toEqual({ start: "main" });
		expect(await git(behind, "rev-parse", "origin/main")).toBe(before);
		expect(before).not.toBe(now);
	});

	it("says so when the remote cannot be reached, and leaves the start point as it was", async () => {
		const before = await git(behind, "rev-parse", "origin/main");
		await git(behind, "remote", "set-url", "origin", join(place, "gone.git"));

		const said = await refreshStart(spawnExec(), behind, "origin/main");

		expect(said.stale).toMatch(
			/^Could not fetch origin\/main just now \(.+\), so it starts where origin\/main stood at the last fetch\.$/,
		);
		expect(await git(behind, "rev-parse", "origin/main")).toBe(before);
	});
});

describe("new work started soon after a fetch", () => {
	/** Fetch origin's main into the behind clone, as another session would. */
	async function fetchedJustNow(): Promise<string> {
		const first = await moveOriginOn();
		await git(
			behind,
			"fetch",
			"-q",
			"origin",
			"+refs/heads/main:refs/remotes/origin/main",
		);
		return first;
	}

	it("starts where that fetch left the remote's branch, saying so", async () => {
		const first = await fetchedJustNow();
		await moveOriginOn("later-again");

		const said = await refreshStart(
			spawnExec(),
			behind,
			"origin/main",
			undefined,
			{ fetchedWithin: FETCHED_LATELY_MS },
		);

		expect(said.start).toBe("refs/remotes/origin/main");
		expect(said.lately).toMatch(
			/^origin\/main was fetched 1 min ago, so new work starts there without fetching it again/,
		);
		expect(await git(behind, "rev-parse", "origin/main")).toBe(first);
	});

	it("fetches again once that fetch is older than the window", async () => {
		await fetchedJustNow();
		const second = await moveOriginOn("later-again");

		const said = await refreshStart(
			spawnExec(),
			behind,
			"origin/main",
			undefined,
			{
				fetchedWithin: FETCHED_LATELY_MS,
				now: () => Date.now() + FETCHED_LATELY_MS + 60_000,
			},
		);

		expect(said).toEqual({ start: "refs/remotes/origin/main" });
		expect(await git(behind, "rev-parse", "origin/main")).toBe(second);
	});

	it("fetches when the remote's branch was only cloned, which says nothing of the remote now", async () => {
		const now = await moveOriginOn();

		const said = await refreshStart(
			spawnExec(),
			behind,
			"origin/main",
			undefined,
			{ fetchedWithin: FETCHED_LATELY_MS },
		);

		expect(said).toEqual({ start: "refs/remotes/origin/main" });
		expect(await git(behind, "rev-parse", "origin/main")).toBe(now);
	});

	it("is what work branch does, while work rebase still fetches", async () => {
		const first = await fetchedJustNow();
		const second = await moveOriginOn("later-again");
		const work = workTool();

		const branched = await work({
			action: "branch",
			tree: behind,
			name: "jg/topic",
			from: "origin/main",
		});
		expect(await git(behind, "rev-parse", "jg/topic")).toBe(first);
		expect(branched.content[0]?.text).toContain("origin/main was fetched");
		expect(branched).toMatchObject({ details: { fresh: false } });

		await work({ action: "rebase", tree: behind, onto: "origin/main" });
		expect(await git(behind, "rev-parse", "HEAD")).toBe(second);
	});
});
