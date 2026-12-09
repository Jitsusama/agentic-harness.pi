/**
 * Putting an ended tree's work aside, against real git.
 *
 * Performed rather than faked: the claim is that a tree removed after
 * this comes back as it stood, every file and what was staged of it,
 * and only git can be asked whether what it wrote holds that.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	INDEX_BEFORE,
	type NotAside,
	type PutAside,
	putAside,
} from "../../../lib/core/work/sweep-put-aside.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { exec } from "./support/sweep-live.ts";

let dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs) disposeRepo(dir);
	dirs = [];
});

/** A day on, so nothing a test just wrote reads as changed since. */
const LATER = () => Date.now() + 24 * 60 * 60 * 1000;

/** A repository with one worktree on a branch of its own, and what names it. */
async function treeOf(name = "topic") {
	const main = await freshRepo("aside");
	dirs.push(main);
	writeFileSync(join(main, ".gitignore"), "node_modules/\n*.log\nsecret.env\n");
	writeFileSync(join(main, "kept.txt"), "as committed\n");
	writeFileSync(join(main, "gone.txt"), "to be deleted\n");
	await git(main, "add", "-A");
	await git(main, "commit", "-qm", "what the tree starts from");
	const tree = `${main}-${name}`;
	dirs.push(tree);
	await git(main, "worktree", "add", "-q", "-b", name, tree);
	const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
	const ask = (more: { stillSince?: number; mostBytes?: number } = {}) => ({
		tree,
		gitDir,
		main,
		path: tree,
		why: "it holds uncommitted changes",
		stillSince: LATER(),
		now: Date.parse("2026-01-02T03:04:05Z"),
		...more,
	});
	return { main, tree, gitDir, ask };
}

/** Work of every kind a tree can hold that no commit does. */
function workIn(tree: string): void {
	writeFileSync(join(tree, "kept.txt"), "staged\n");
	writeFileSync(join(tree, "new-staged.txt"), "added\n");
	rmSync(join(tree, "gone.txt"));
	mkdirSync(join(tree, "notes"));
	writeFileSync(join(tree, "notes", "untracked.txt"), "nobody added this\n");
	writeFileSync(join(tree, "run.log"), "ignored, and found nowhere else\n");
	writeFileSync(join(tree, "secret.env"), "TOKEN=made-up\n");
	mkdirSync(join(tree, "node_modules", "dep"), { recursive: true });
	writeFileSync(join(tree, "node_modules", "dep", "index.js"), "built\n");
}

/** A tree's status, ignored files included, as one text. */
const statusOf = (tree: string) =>
	git(tree, "status", "--porcelain", "--ignored", "--untracked-files=all");

/** What putAside answered, as put aside: a test fails saying why it wasn't. */
function put(answer: PutAside | NotAside): PutAside {
	if ("kept" in answer) throw new Error(`kept: ${answer.kept}`);
	return answer;
}

/** What putAside answered, as kept. */
function kept(answer: PutAside | NotAside): NotAside {
	if (!("kept" in answer)) throw new Error(`put aside as ${answer.ref}`);
	return answer;
}

/** The refs under refs/pi-aside in `main`. */
const asides = async (main: string) =>
	(await git(main, "for-each-ref", "--format=%(refname)", "refs/pi-aside"))
		.split("\n")
		.filter((line) => line !== "");

describe("putting a tree's work aside", () => {
	it("holds every file the tree had but what a build makes again", async () => {
		const { main, tree, ask } = await treeOf();
		workIn(tree);
		await git(tree, "add", "kept.txt", "new-staged.txt");
		writeFileSync(join(tree, "kept.txt"), "staged, then changed again\n");

		const aside = put(await putAside(exec, ask()));

		const held = (await git(main, "ls-tree", "-r", "--name-only", aside.ref))
			.split("\n")
			.sort();
		expect(held).toEqual([
			".gitignore",
			"README.md",
			"kept.txt",
			"new-staged.txt",
			"notes/untracked.txt",
			"run.log",
			"secret.env",
		]);
		expect(await git(main, "show", `${aside.ref}:kept.txt`)).toBe(
			"staged, then changed again",
		);
		expect(await git(main, "show", `${aside.ref}^1^2:kept.txt`)).toBe("staged");
		expect(aside.ref).toMatch(
			/^refs\/pi-aside\/20260102T030405Z-aside-\w+-topic-[0-9a-f]{8}$/,
		);
		expect(aside.branch).toBe("topic");
		expect(aside.files).toBe(6);
	});

	it("brings the tree back as it stood by the words its record gives", async () => {
		const { main, tree, ask } = await treeOf();
		workIn(tree);
		await git(tree, "add", "kept.txt", "new-staged.txt");
		writeFileSync(join(tree, "kept.txt"), "staged, then changed again\n");
		rmSync(join(tree, "node_modules"), { recursive: true });
		const before = await statusOf(tree);

		const aside = put(await putAside(exec, ask()));
		await git(main, "worktree", "remove", "--force", tree);
		expect(existsSync(tree), "the tree is gone").toBe(false);
		for (const words of aside.restore) {
			await git(
				main,
				...words.map((word) =>
					word.replace(/^(--source=)?REF/, `$1${aside.ref}`),
				),
			);
		}

		expect(await statusOf(tree)).toBe(before);
		expect(readFileSync(join(tree, "kept.txt"), "utf8")).toBe(
			"staged, then changed again\n",
		);
		expect(readFileSync(join(tree, "secret.env"), "utf8")).toBe(
			"TOKEN=made-up\n",
		);
		expect(await git(tree, "diff", "--cached", "--name-only")).toBe(
			"kept.txt\nnew-staged.txt",
		);
		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		for (const words of aside.restore) {
			expect(record).toContain(`git ${words.join(" ")}`);
		}
		expect(record).toContain("it holds uncommitted changes");
	});

	it("keeps each commit only the tree's reflog held", async () => {
		const { main, tree, ask } = await treeOf();
		writeFileSync(join(tree, "kept.txt"), "committed, then left\n");
		await git(tree, "commit", "-qam", "left behind");
		const left = await git(tree, "rev-parse", "HEAD");
		await git(tree, "checkout", "-q", "--detach", "main");
		await git(tree, "branch", "-q", "-D", "topic");
		writeFileSync(join(tree, "kept.txt"), "work on no branch\n");

		const aside = put(await putAside(exec, ask()));
		await git(main, "worktree", "remove", "--force", tree);
		await git(main, "reflog", "expire", "--expire=now", "--all");
		await git(main, "gc", "-q", "--prune=now");

		expect(aside.branch).toBeUndefined();
		expect(await git(main, "cat-file", "-t", left)).toBe("commit");
		expect(await git(main, "rev-list", "--parents", "-1", aside.ref)).toContain(
			left,
		);
		expect(aside.restore[0]).toEqual([
			"-C",
			main,
			"worktree",
			"add",
			"--detach",
			tree,
			aside.head,
		]);
	});

	it("says a tree with nothing but its commits holds no files", async () => {
		const { main, ask } = await treeOf();

		const aside = put(await putAside(exec, ask()));

		expect(aside.files).toBe(0);
		expect(await git(main, "rev-parse", `${aside.ref}^{tree}`)).toBe(
			await git(main, "rev-parse", "main^{tree}"),
		);
	});
});

describe("what keeps a tree's work from being put aside", () => {
	/** The tree is as it was: no ref, and the index byte for byte. */
	async function asItWas(
		setup: Awaited<ReturnType<typeof treeOf>>,
		index: Buffer,
	): Promise<void> {
		expect(await asides(setup.main)).toEqual([]);
		expect(
			readFileSync(join(setup.gitDir, "index")).equals(index),
			"the index is byte for byte what it was",
		).toBe(true);
		expect(
			existsSync(join(setup.gitDir, INDEX_BEFORE)),
			"no copy of the index is left beside it",
		).toBe(false);
	}

	it.each([
		"MERGE_HEAD",
		"CHERRY_PICK_HEAD",
		"REVERT_HEAD",
		"BISECT_LOG",
		"rebase-merge",
		"rebase-apply",
	])("a command of git's part way, by %s", async (mark) => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));
		writeFileSync(join(setup.gitDir, mark), "");

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/part way in it/);
		expect(answer.settles).toBeUndefined();
		await asItWas(setup, index);
	});

	it("a file changed since the time it must have been still", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(
			await putAside(exec, setup.ask({ stillSince: Date.now() - 60_000 })),
		);

		expect(answer.settles, "time alone lifts it").toBe(true);
		expect(answer.kept).toMatch(/within the day/);
		await asItWas(setup, index);
	});

	it("more untracked and ignored bytes than it may hold", async () => {
		const setup = await treeOf();
		mkdirSync(join(setup.tree, "data"));
		writeFileSync(join(setup.tree, "data", "big.bin"), Buffer.alloc(3000));
		writeFileSync(join(setup.tree, "big.log"), Buffer.alloc(3000));
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask({ mostBytes: 5000 })));

		expect(answer.kept).toMatch(/more than is put aside unasked/);
		await asItWas(setup, index);
		const fits = put(await putAside(exec, setup.ask({ mostBytes: 6000 })));
		expect(fits.files).toBe(2);
	});

	it("a build's output is neither counted nor held", async () => {
		const setup = await treeOf();
		mkdirSync(join(setup.tree, "node_modules"));
		writeFileSync(
			join(setup.tree, "node_modules", "big.js"),
			Buffer.alloc(9000),
		);
		writeFileSync(join(setup.main, "store"), "");
		symlinkSync(join(setup.main, "store"), join(setup.tree, "result.log"));

		const aside = put(await putAside(exec, setup.ask({ mostBytes: 5000 })));

		expect(aside.files).toBe(0);
	});

	it("a file git was told to assume unchanged", async () => {
		const setup = await treeOf();
		await git(setup.tree, "update-index", "--assume-unchanged", "kept.txt");
		writeFileSync(
			join(setup.tree, "kept.txt"),
			"changed where git won't look\n",
		);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/assume a file of it unchanged/);
		await asItWas(setup, index);
	});

	it("a file on disk that its sparse checkout leaves out", async () => {
		const setup = await treeOf();
		await git(setup.tree, "update-index", "--skip-worktree", "kept.txt");
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/sparse checkout leaves out/);
		await asItWas(setup, index);
	});

	it("a repository inside it, whose commits only it holds", async () => {
		const setup = await treeOf();
		const inner = join(setup.tree, "inner");
		mkdirSync(inner);
		await git(inner, "init", "-q");
		writeFileSync(join(inner, "file.txt"), "its own work\n");
		await git(inner, "add", "-A");
		await git(
			inner,
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@example.com",
			"commit",
			"-qm",
			"inside",
		);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/another repository/);
		await asItWas(setup, index);
	});

	it("an index a git holds, or ended holding", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));
		writeFileSync(join(setup.gitDir, "index.lock"), "");

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/holds its index/);
		expect(
			existsSync(join(setup.gitDir, "index.lock")),
			"a lock that was there is left there",
		).toBe(true);
		await asItWas(setup, index);
	});

	it("a tree that names submodules", async () => {
		const setup = await treeOf();
		writeFileSync(join(setup.tree, ".gitmodules"), "");
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/submodules/);
		await asItWas(setup, index);
	});

	it("files a merge left unmerged", async () => {
		const setup = await treeOf();
		writeFileSync(join(setup.tree, "kept.txt"), "one side\n");
		await git(setup.tree, "commit", "-qam", "one side");
		writeFileSync(join(setup.main, "kept.txt"), "the other side\n");
		await git(setup.main, "commit", "-qam", "the other side");
		await git(setup.tree, "merge", "-q", "main").catch(() => undefined);
		// The merge's own mark is taken away, to reach what the index says.
		rmSync(join(setup.gitDir, "MERGE_HEAD"));
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/unmerged/);
		await asItWas(setup, index);
	});
});
