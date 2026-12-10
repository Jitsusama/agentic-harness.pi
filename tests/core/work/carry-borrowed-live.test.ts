/**
 * Bundling a tree that views no remote's branch, through real git.
 *
 * A tree may hold none of its repository's history itself: it borrows
 * a store's objects by an alternates file, with nothing fetched into
 * it, and so views no remote's branch at all. What a bundle of it
 * leaves out is then read from the store its machine names, which only
 * git can answer, so the trees here are made as such a tree is and
 * bundled by real git.
 */

import { execFile } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { bundleTree } from "../../../lib/core/work/carry.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

type Said = { code: number; stdout: string; stderr: string };

/** An exec over real processes, shaped the way the library expects. */
const exec = (command: string, args: readonly string[]) =>
	new Promise<Said>((done) =>
		execFile(command, [...args], (error, stdout, stderr) =>
			done({
				code:
					error === null ? 0 : typeof error.code === "number" ? error.code : 1,
				stdout: stdout ?? "",
				stderr: stderr ?? "",
			}),
		),
	);

/** The exec above, but for a git asked with `word`, which ends as `said`. */
const endingAt =
	(word: string, said: Said) => (command: string, args: readonly string[]) =>
		args.includes(word) ? Promise.resolve(said) : exec(command, args);

/** The exec above, but for a git asked of the store with `word`, which ends as `said`. */
const storeEndingAt =
	(word: string, said: Said) => (command: string, args: readonly string[]) =>
		args[0]?.startsWith("--git-dir=") === true &&
		args.some((arg) => arg.startsWith(word))
			? Promise.resolve(said)
			: exec(command, args);

/** A git that was stopped before it answered. */
const STOPPED: Said = { code: 143, stdout: "", stderr: "" };

/** Where the tree's origin is said to be. */
const ORIGIN = "https://example.com/r.git";

let dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs) disposeRepo(dir);
	dirs = [];
});

/** A folder of its own, removed after the test. */
function folder(name: string): string {
	const made = realpathSync(mkdtempSync(join(tmpdir(), `borrowed-${name}-`)));
	dirs.push(made);
	return made;
}

/** One more commit on the branch the repo at `repo` is on; its id. */
async function commit(repo: string, name: string): Promise<string> {
	writeFileSync(join(repo, `${name}.txt`), `${name}\n`);
	await git(repo, "add", ".");
	await git(repo, "commit", "-q", "-m", name);
	return git(repo, "rev-parse", "HEAD");
}

/**
 * A store on `main`, three commits long, and a tree that borrows its
 * objects, names an origin and views no remote's branch, on `topic`
 * at the store's main. The store is answered as its git folder.
 */
async function borrowing(): Promise<{
	lender: string;
	store: string;
	tree: string;
	main: string;
}> {
	const lender = await freshRepo("borrowed-lender");
	dirs.push(lender);
	await commit(lender, "second");
	const main = await commit(lender, "third");
	const tree = folder("tree");
	await git(tree, "init", "-q", "-b", "main");
	writeFileSync(
		join(tree, ".git", "objects", "info", "alternates"),
		`${join(lender, ".git", "objects")}\n`,
	);
	await git(tree, "config", "user.email", "test@example.com");
	await git(tree, "config", "user.name", "Test");
	await git(tree, "config", "commit.gpgsign", "false");
	await git(tree, "config", "remote.origin.url", ORIGIN);
	await git(tree, "checkout", "-q", "-b", "topic", main);
	return { lender, store: join(lender, ".git"), tree, main };
}

/**
 * A commit past the store's main that only its view of the remote
 * `remote`, said to be at `url`, holds; its id.
 */
async function viewedBy(
	lender: string,
	remote: string,
	url: string,
): Promise<string> {
	await git(lender, "config", `remote.${remote}.url`, url);
	await git(lender, "checkout", "-q", "--detach");
	const ahead = await commit(lender, "ahead");
	await git(lender, "update-ref", `refs/remotes/${remote}/main`, ahead);
	await git(lender, "checkout", "-q", "main");
	return ahead;
}

describe("bundling a tree that views no remote, told its machine's store", () => {
	it("bundles only what it has past the store's own branch", async () => {
		const { lender, store, tree, main } = await borrowing();
		const head = await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "its one commit is bundled").toMatchObject({
			kind: "bundled",
			carried: { branch: "topic", head, commits: 1 },
		});
		expect(
			outcome.kind === "bundled" ? outcome.carried.needs : [],
			"it needs what the store holds, named by the store's own branch",
		).toEqual([{ commit: main, on: "origin/main" }]);
		await git(lender, "fetch", "-q", join(into, "topic-tree.bundle"), "topic");
		expect(
			await git(lender, "rev-parse", "FETCH_HEAD"),
			"a repository holding the store's branch takes the bundle",
		).toBe(head);
		// What a bundle stands on opens its file, a line each, before its pack.
		const opens = readFileSync(join(into, "topic-tree.bundle"))
			.subarray(0, 400)
			.toString("latin1");
		expect(opens, "the file itself stands on the store's branch").toContain(
			`\n-${main}`,
		);
	});

	it("bundles nothing where it stands on the store's own branch", async () => {
		const { store, tree, main } = await borrowing();
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "its head is the store's").toEqual({
			kind: "nothing",
			branch: "topic",
			head: main,
			left: [],
			needs: [{ commit: main, on: "origin/main" }],
		});
	});

	it("bundles what only another branch of the store's holds, so each need has a name", async () => {
		const { lender, store, tree, main } = await borrowing();
		await git(lender, "checkout", "-q", "-b", "side");
		const side = await commit(lender, "side");
		await git(lender, "checkout", "-q", "main");
		await git(tree, "reset", "-q", "--hard", side);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"the side branch's commit goes with its own, past the store's branch",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	it("leaves out what the store's view of a remote at the tree's origin holds", async () => {
		const { lender, store, tree } = await borrowing();
		const ahead = await viewedBy(lender, "upstream", ORIGIN);
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "origin holds it, by the store's view").toMatchObject({
			kind: "bundled",
			carried: { commits: 1, needs: [{ commit: ahead, on: "origin/main" }] },
		});
	});

	it("bundles what only the store's view of a remote at another address holds", async () => {
		const { lender, store, tree, main } = await borrowing();
		const ahead = await viewedBy(lender, "fork", "https://example.com/f.git");
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"the tree's origin isn't known to hold it, so it goes with its own",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	it("bundles what the store's view of a remote holds where its address is written another way", async () => {
		const { lender, store, tree, main } = await borrowing();
		const ahead = await viewedBy(lender, "upstream", "https://example.com/r");
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"only an address written as the tree writes it is taken for its origin",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	// A need is named by its branch alone, and a view under a remote
	// whose name holds a slash reads as a branch of another name.
	it("bundles what only the store's view of a remote with a slash in its name holds", async () => {
		const { lender, store, tree, main } = await borrowing();
		const ahead = await viewedBy(lender, "team/up", ORIGIN);
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "left out, it would be needed under no name").toMatchObject(
			{
				kind: "bundled",
				carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
			},
		);
	});

	// git reads a name asked of it as a pattern, and one that matches
	// every remote would take a view of another address for origin's.
	it("bundles what only a view of another address holds, though a remote named as a pattern is at the tree's origin", async () => {
		const { lender, store, tree, main } = await borrowing();
		const ahead = await viewedBy(
			lender,
			"other",
			"https://example.com/other.git",
		);
		await git(lender, "config", "remote.*.url", ORIGIN);
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "left out, origin would be asked for it").toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	it("leaves out the store's own branch alone where its tree names no origin", async () => {
		const { lender, store, tree, main } = await borrowing();
		const ahead = await viewedBy(lender, "upstream", ORIGIN);
		await git(tree, "config", "--unset", "remote.origin.url");
		await git(tree, "reset", "-q", "--hard", ahead);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"a tree that says it has none is answered, not unread",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	// Its tree reads none of the store's commits, and says so by
	// answering with none of them, which is no reading that failed.
	it("bundles all of it, as before, where the store holds nothing its tree reads", async () => {
		const { store } = await borrowing();
		const apart = await freshRepo("borrowed-apart");
		dirs.push(apart);
		await commit(apart, "work");
		const all = Number(await git(apart, "rev-list", "--count", "HEAD"));
		const branch = await git(apart, "branch", "--show-current");
		const into = folder("handover");

		const outcome = await bundleTree(exec, apart, into, "apart-tree", store);

		expect(outcome, `all ${all} commits of ${branch}`).toMatchObject({
			kind: "bundled",
			carried: { commits: all, needs: [] },
		});
	});

	it("bundles all of it, as before, where the store is on a branch it doesn't hold", async () => {
		const { lender, store, tree } = await borrowing();
		await git(lender, "symbolic-ref", "HEAD", "refs/heads/gone");
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(outcome, "nothing stands where it would leave out").toMatchObject({
			kind: "bundled",
			carried: { commits: 4, needs: [] },
		});
	});

	it("bundles all of it, as before, where the store is on no branch", async () => {
		const { lender, store, tree } = await borrowing();
		await git(lender, "checkout", "-q", "--detach");
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"with no branch to name what it would need, it needs nothing",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 4, needs: [] },
		});
	});
});

describe("bundling a tree that views no remote, told no store", () => {
	it("bundles all of it, as before, whatever it borrows", async () => {
		const { tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(
			outcome,
			"no folder a tree names for itself is asked what to leave out",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 4, needs: [] },
		});
	});
});

describe("bundling a tree that borrows its history and views a remote", () => {
	// The tree's own views say what to leave out where the store can't
	// be read, as they did before any store was asked.
	it("goes by its own views where git didn't finish reading the store", async () => {
		const { store, tree } = await borrowing();
		const pushed = await commit(tree, "pushed");
		await git(tree, "update-ref", "refs/remotes/origin/topic", pushed);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(
			storeEndingAt("--format=", STOPPED),
			tree,
			into,
			"topic-tree",
			store,
		);

		expect(
			outcome,
			"it is not refused for a store it didn't need",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 1, needs: [{ commit: pushed, on: "origin/topic" }] },
		});
	});

	// What the store's own branch holds is left out on the store's word,
	// so only the store can name it: the tree views no branch holding it.
	it("refuses one that leaves out what only the store names, where git couldn't say which branch holds it", async () => {
		const { store, tree, main } = await borrowing();
		await git(tree, "checkout", "-q", "-B", "topic", `${main}~1`);
		const side = await commit(tree, "side");
		await git(tree, "update-ref", "refs/remotes/origin/topic", side);
		await git(tree, "merge", "-q", "--no-edit", main);
		const into = folder("handover");

		const outcome = await bundleTree(
			storeEndingAt("--contains=", { ...STOPPED, stderr: "Terminated" }),
			tree,
			into,
			"topic-tree",
			store,
		);

		expect(outcome, "a need under no name can't be fetched").toEqual({
			kind: "refused",
			reason: `git couldn't say which branch of the store at ${store} holds ${main}, which a bundle of topic leaves out, so where it arrives couldn't be told what to fetch first: Terminated`,
		});
		expect(
			existsSync(join(into, "topic-tree.bundle")),
			"and no bundle is written",
		).toBe(false);
	});

	it("leaves out what the remote holds, as any tree's bundle does", async () => {
		const { lender, store, tree } = await borrowing();
		const first = await git(lender, "rev-parse", "main~2");
		await git(tree, "update-ref", "refs/remotes/origin/main", first);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", store);

		expect(
			outcome,
			"the two commits the remote wasn't seen to hold go with its own",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 3, needs: [{ commit: first, on: "origin/main" }] },
		});
	});
});

// Read as a store with nothing to leave out, each of these would send
// the tree as the whole of what the store holds.
describe("bundling a tree that views no remote, of a store git didn't finish reading", () => {
	/** The outcome for a tree with one commit of its own, or with `none`. */
	const refusedFor = async (through: typeof exec, none = false) => {
		const { store, tree, main } = await borrowing();
		if (!none) await commit(tree, "work");
		const into = folder("handover");
		const outcome = await bundleTree(through, tree, into, "topic-tree", store);
		return {
			store,
			main,
			outcome,
			written: existsSync(join(into, "topic-tree.bundle")),
		};
	};

	it("refuses one whose store couldn't say which branch it is on", async () => {
		const { store, outcome, written } = await refusedFor(
			storeEndingAt("symbolic-ref", STOPPED),
		);

		expect(
			outcome,
			"a store that didn't answer is not one on no branch",
		).toEqual({
			kind: "refused",
			reason: `git couldn't say which branch the store at ${store} is on, so what a bundle of topic may leave out isn't known: git exited 143`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	// A git that never started ends 1 as well, with why it didn't.
	it("refuses one whose store's git ended as one on no branch does, but with words", async () => {
		const { store, outcome, written } = await refusedFor(
			storeEndingAt("symbolic-ref", {
				code: 1,
				stdout: "",
				stderr: "spawn git EAGAIN",
			}),
		);

		expect(outcome, "only a silent end says it is on no branch").toEqual({
			kind: "refused",
			reason: `git couldn't say which branch the store at ${store} is on, so what a bundle of topic may leave out isn't known: spawn git EAGAIN`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose store is no repository, in git's own words", async () => {
		const { tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");
		const missing = join(folder("none"), "no-store.git");

		const outcome = await bundleTree(exec, tree, into, "topic-tree", missing);

		const reason = outcome.kind === "refused" ? outcome.reason : "not refused";
		expect(reason).toContain(
			`git couldn't say which branch the store at ${missing} is on`,
		);
		expect(reason, "what real git says of it").toMatch(/not a git repository/i);
	});

	it("refuses one whose store couldn't say which remotes it names", async () => {
		const { store, outcome, written } = await refusedFor(
			storeEndingAt("--list", STOPPED),
		);

		expect(
			outcome,
			"it is not one that names none at the tree's origin",
		).toEqual({
			kind: "refused",
			reason: `git couldn't say which remotes the store at ${store} names, so what a bundle of topic may leave out isn't known: git exited 143`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose tree couldn't say where its origin is", async () => {
		const inTree = (command: string, args: readonly string[]) =>
			args[0] === "-C" && args.includes("remote.origin.url")
				? Promise.resolve({ ...STOPPED, stderr: "Terminated" })
				: exec(command, args);

		const { outcome, written } = await refusedFor(inTree);

		expect(outcome, "it is not one that names no origin").toEqual({
			kind: "refused",
			reason:
				"git couldn't say where its tree's origin is, so what a bundle of topic may leave out isn't known: Terminated",
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose store couldn't say where its branch stands", async () => {
		const { store, outcome, written } = await refusedFor(
			storeEndingAt("--format=", STOPPED),
		);

		expect(outcome, "nor is it one that holds nothing").toEqual({
			kind: "refused",
			reason: `git couldn't say where the branch of the store at ${store} stands, so what a bundle of topic may leave out isn't known: git exited 143`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose store couldn't say which commits it holds", async () => {
		const { store, outcome, written } = await refusedFor(
			storeEndingAt("--no-walk", { ...STOPPED, stderr: "Terminated" }),
		);

		expect(outcome, "nor is it one that holds none of them").toEqual({
			kind: "refused",
			reason: `git couldn't say which commits the store at ${store} and its tree both hold, so what a bundle of topic may leave out isn't known: Terminated`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose tree couldn't say which of the store's commits it holds", async () => {
		const inTree = (command: string, args: readonly string[]) =>
			args[0] === "-C" && args.includes("--no-walk")
				? Promise.resolve(STOPPED)
				: exec(command, args);

		const { store, outcome, written } = await refusedFor(inTree);

		expect(outcome, "nor is it one that holds none of them").toEqual({
			kind: "refused",
			reason: `git couldn't say which commits the store at ${store} and its tree both hold, so what a bundle of topic may leave out isn't known: git exited 143`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one whose store couldn't say which branch holds what it leaves out", async () => {
		const { store, main, outcome, written } = await refusedFor(
			storeEndingAt("--contains=", { ...STOPPED, stderr: "Terminated" }),
		);

		expect(outcome, "a need under no name can't be fetched").toEqual({
			kind: "refused",
			reason: `git couldn't say which branch of the store at ${store} holds ${main}, which a bundle of topic leaves out, so where it arrives couldn't be told what to fetch first: Terminated`,
		});
		expect(written, "and no bundle is written").toBe(false);
	});

	it("refuses one with nothing to bundle whose store couldn't say which branch holds its head", async () => {
		const { store, main, outcome } = await refusedFor(
			storeEndingAt("--contains=", STOPPED),
			true,
		);

		expect(outcome, "its head would be needed under no name").toEqual({
			kind: "refused",
			reason: `git couldn't say which branch of the store at ${store} holds ${main}, which a bundle of topic leaves out, so where it arrives couldn't be told what to fetch first: git exited 143`,
		});
	});

	it("refuses one git couldn't say views no remote", async () => {
		const { outcome, written } = await refusedFor(
			endingAt("--count=1", { ...STOPPED, stderr: "Terminated" }),
		);

		expect(outcome, "it is not taken for one that views some").toEqual({
			kind: "refused",
			reason:
				"git couldn't say whether its tree views a remote's branch, so what a bundle of topic may leave out isn't known: Terminated",
		});
		expect(written, "and no bundle is written").toBe(false);
	});
});

describe("bundling a tree git didn't finish reading", () => {
	it("refuses one whose count of commits was stopped, saying what git said", async () => {
		const { store, tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");
		const stopped = endingAt("--count", {
			code: 143,
			stdout: "",
			stderr: "Terminated",
		});

		const outcome = await bundleTree(stopped, tree, into, "topic-tree", store);

		expect(outcome, "a count that failed is no count of none").toEqual({
			kind: "refused",
			reason:
				"git couldn't count the commits a bundle of topic would hold, so what to bundle of it isn't known: Terminated",
		});
	});

	it("refuses one whose count of commits is no number", async () => {
		const { store, tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");
		const silent = endingAt("--count", { code: 0, stdout: "", stderr: "" });

		const outcome = await bundleTree(silent, tree, into, "topic-tree", store);

		expect(outcome, "no answer is no count of none either").toEqual({
			kind: "refused",
			reason:
				"git couldn't count the commits a bundle of topic would hold, so what to bundle of it isn't known: git answered no number",
		});
	});

	it("refuses one whose bundle git couldn't say what it stands on, writing none", async () => {
		const { store, tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");
		const stopped = endingAt("--boundary", {
			code: 143,
			stdout: "",
			stderr: "",
		});

		const outcome = await bundleTree(stopped, tree, into, "topic-tree", store);

		expect(outcome, "a bundle that names no need is not sent").toEqual({
			kind: "refused",
			reason:
				"git couldn't say what a bundle of topic stands on, so where it arrives couldn't be told what to fetch first: git exited 143",
		});
		expect(
			existsSync(join(into, "topic-tree.bundle")),
			"and no bundle is written",
		).toBe(false);
	});
});
