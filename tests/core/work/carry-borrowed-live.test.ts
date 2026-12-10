/**
 * Bundling a tree that borrows its history, through real git.
 *
 * A tree may hold none of its repository's history itself: it borrows
 * another repository's objects by an alternates file, and may view no
 * remote's branch at all. What a bundle of it leaves out is then read
 * from what it borrows, which only git can answer, so the trees here
 * are made as such a tree is and bundled by real git.
 */

import { execFile } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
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
 * A lender holding `main`, three commits long, and a tree that borrows
 * its objects, names an origin and views no remote's branch, on
 * `topic` at the lender's main.
 */
async function borrowing(): Promise<{
	lender: string;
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
	await git(tree, "config", "remote.origin.url", "https://example.com/r.git");
	await git(tree, "checkout", "-q", "-b", "topic", main);
	return { lender, tree, main };
}

describe("bundling a tree that borrows its history and views no remote", () => {
	it("bundles only what it has past what it borrows", async () => {
		const { lender, tree, main } = await borrowing();
		const head = await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(outcome, "its one commit is bundled").toMatchObject({
			kind: "bundled",
			carried: { branch: "topic", head, commits: 1 },
		});
		expect(
			outcome.kind === "bundled" ? outcome.carried.needs : [],
			"it needs what it borrowed, named by the lender's own branch",
		).toEqual([{ commit: main, on: "origin/main" }]);
		await git(lender, "fetch", "-q", join(into, "topic-tree.bundle"), "topic");
		expect(
			await git(lender, "rev-parse", "FETCH_HEAD"),
			"a repository holding what it borrowed takes the bundle",
		).toBe(head);
	});

	it("bundles nothing where it stands on what it borrows", async () => {
		const { tree, main } = await borrowing();
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(outcome, "its head is the lender's").toEqual({
			kind: "nothing",
			branch: "topic",
			head: main,
			left: [],
			needs: [{ commit: main, on: "origin/main" }],
		});
	});

	it("bundles the same told the store the machine's trees are made from", async () => {
		const { lender, tree, main } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(
			exec,
			tree,
			into,
			"topic-tree",
			join(lender, ".git"),
		);

		expect(outcome, "its one commit is bundled").toMatchObject({
			kind: "bundled",
			carried: { commits: 1, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	it("bundles what only another branch of the lender's holds, so each need has a name", async () => {
		const { lender, tree, main } = await borrowing();
		await git(lender, "checkout", "-q", "-b", "side");
		const side = await commit(lender, "side");
		await git(lender, "checkout", "-q", "main");
		await git(tree, "reset", "-q", "--hard", side);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(
			outcome,
			"the side branch's commit goes with its own, past the lender's branch",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 2, needs: [{ commit: main, on: "origin/main" }] },
		});
	});

	it("bundles all of it, as before, where the lender is on no branch", async () => {
		const { lender, tree } = await borrowing();
		await git(lender, "checkout", "-q", "--detach");
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(
			outcome,
			"with no branch to name what it would need, it needs nothing",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 4, needs: [] },
		});
	});

	it("reads a lender named from the tree's own objects folder", async () => {
		const { lender, tree, main } = await borrowing();
		writeFileSync(
			join(tree, ".git", "objects", "info", "alternates"),
			`# where its history is\n../../../${basename(lender)}/.git/objects\n`,
		);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(outcome, "its one commit is bundled").toMatchObject({
			kind: "bundled",
			carried: { commits: 1, needs: [{ commit: main, on: "origin/main" }] },
		});
	});
});

describe("bundling a tree that borrows its history and views a remote", () => {
	it("leaves out what the remote holds, as any tree's bundle does", async () => {
		const { lender, tree, main } = await borrowing();
		const first = await git(lender, "rev-parse", "main~2");
		await git(tree, "update-ref", "refs/remotes/origin/main", first);
		await commit(tree, "work");
		const into = folder("handover");

		const outcome = await bundleTree(exec, tree, into, "topic-tree");

		expect(
			outcome,
			"the two commits the remote wasn't seen to hold go with its own",
		).toMatchObject({
			kind: "bundled",
			carried: { commits: 3, needs: [{ commit: first, on: "origin/main" }] },
		});
		expect(main, "which the lender holds").not.toBe(first);
	});
});

describe("bundling a tree whose commits git couldn't count", () => {
	it("refuses it, saying what git said", async () => {
		const { tree } = await borrowing();
		await commit(tree, "work");
		const into = folder("handover");
		const stopped = (command: string, args: readonly string[]) =>
			args.includes("--count")
				? Promise.resolve({ code: 143, stdout: "", stderr: "Terminated" })
				: exec(command, args);

		const outcome = await bundleTree(stopped, tree, into, "topic-tree");

		expect(outcome, "a count that failed is no count of none").toEqual({
			kind: "refused",
			reason:
				"git couldn't count what topic holds past what a remote does, so what to bundle of it isn't known: Terminated",
		});
	});
});
