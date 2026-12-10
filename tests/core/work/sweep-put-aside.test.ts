/**
 * Putting an ended tree's work aside, against real git.
 *
 * Performed rather than faked: the claim is that a tree removed after
 * this comes back as it stood, every file and what was staged of it,
 * and only git can be asked whether what it wrote holds that.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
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

/** Two days back, as a file left alone since. */
const settled = (...paths: string[]) => {
	const then = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
	for (const path of paths) utimesSync(path, then, then);
};

/** The real exec, but for a git command holding `word`, cut off by its clock. */
const cutOffAt =
	(word: string): Exec =>
	(command, args) =>
		args.includes(word)
			? Promise.resolve({ code: 124, stdout: "", stderr: "" })
			: exec(command, args);

/**
 * A repository with one worktree on a branch of its own, in a folder
 * named for `folder`, and what names it.
 */
async function treeOf(name = "topic", folder = name) {
	const main = await freshRepo("aside");
	dirs.push(main);
	writeFileSync(join(main, ".gitignore"), "node_modules/\n*.log\nsecret.env\n");
	writeFileSync(join(main, "kept.txt"), "as committed\n");
	writeFileSync(join(main, "gone.txt"), "to be deleted\n");
	await git(main, "add", "-A");
	await git(main, "commit", "-qm", "what the tree starts from");
	const tree = `${main}-${folder}`;
	dirs.push(tree);
	await git(main, "worktree", "add", "-q", "-b", name, tree);
	const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
	const ask = (
		more: {
			stillSince?: number;
			mostBytes?: number;
			claim?: { quests: readonly string[]; by: string };
		} = {},
	) => ({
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
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");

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
		expect(record).toContain("it holds uncommitted changes");
	});

	it("brings it back by the record's lines as a shell reads them, whatever its names hold", async () => {
		// A branch may hold what a shell would run, and a folder a space.
		const branch = ["it's-$(touch$", "{IFS}pwned);x"].join("");
		const { main, tree, ask } = await treeOf(branch, "with a space");
		workIn(tree);
		await git(tree, "add", "kept.txt", "new-staged.txt");
		rmSync(join(tree, "node_modules"), { recursive: true });
		const before = await statusOf(tree);
		const where = mkdtempSync(join(tmpdir(), "aside-shell-"));
		dirs.push(where);

		const aside = put(await putAside(exec, ask()));
		await git(main, "worktree", "remove", "--force", tree);
		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		const lines = record
			.split("\n")
			.filter((line) => line.startsWith("    git "))
			.map((line) => line.trim().replace(/(?<==)REF(?=\^)/, aside.ref));
		for (const line of lines) {
			execFileSync("sh", ["-c", line], { cwd: where, stdio: "pipe" });
		}

		expect(
			lines.length,
			"the tree, its files, what was staged, its branch",
		).toBe(4);
		expect(await statusOf(tree)).toBe(before);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe(branch);
		expect(await git(tree, "diff", "--cached", "--name-only")).toBe(
			"kept.txt\nnew-staged.txt",
		);
		expect(existsSync(join(where, "pwned")), "nothing in a name ran").toBe(
			false,
		);
	});

	it("brings back one whose branch has gone since, at the commit it stood at", async () => {
		const { main, tree, ask } = await treeOf();
		workIn(tree);
		// What a build makes again is not held, so not brought back.
		rmSync(join(tree, "node_modules"), { recursive: true });
		const before = await statusOf(tree);

		const aside = put(await putAside(exec, ask()));
		await git(main, "worktree", "remove", "--force", tree);
		await git(main, "branch", "-q", "-D", "topic");
		for (const words of aside.restore.slice(0, 3)) {
			await git(
				main,
				...words.map((word) =>
					word.replace(/^(--source=)?REF/, `$1${aside.ref}`),
				),
			);
		}

		expect(await statusOf(tree)).toBe(before);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(aside.head);
	});

	it("names the branch it stood on where a tag has its name", async () => {
		const { main, ask } = await treeOf();
		await git(main, "tag", "topic");

		const aside = put(await putAside(exec, ask()));

		expect(aside.branch).toBe("topic");
	});

	it("holds a file its sparse checkout leaves out, which is on no disk", async () => {
		const { main, tree, ask } = await treeOf();
		await git(tree, "sparse-checkout", "set", "--no-cone", "/*", "!/gone.txt");
		expect(existsSync(join(tree, "gone.txt")), "left out").toBe(false);
		writeFileSync(join(tree, "kept.txt"), "changed beside it\n");

		const aside = put(await putAside(exec, ask()));

		expect(aside.files).toBe(1);
		expect(await git(main, "show", `${aside.ref}:gone.txt`)).toBe(
			"to be deleted",
		);
		expect(await git(main, "show", `${aside.ref}:kept.txt`)).toBe(
			"changed beside it",
		);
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

	it("says which quests claimed it and the word it went by, where it was claimed", async () => {
		const { main, ask } = await treeOf();

		const aside = put(
			await putAside(
				exec,
				ask({
					claim: {
						quests: ["QEST-1", "QEST-2\nforged: a line of its own"],
						by: "a node said so",
					},
				}),
			),
		);

		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		expect(record.split("\n")).toContain(
			"A quest claimed it (QEST-1, QEST-2 forged: a line of its own), and its work went aside because a node said so.",
		);
	});

	it("names eight of the quests that claimed it and counts the rest", async () => {
		const { main, ask } = await treeOf();
		const quests = Array.from({ length: 10 }, (_, at) => `QEST-${at + 1}`);

		const aside = put(
			await putAside(exec, ask({ claim: { quests, by: "a node said so" } })),
		);

		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		expect(record.split("\n")).toContain(
			`A quest claimed it (${quests.slice(0, 8).join(", ")}, 2 more), and its work went aside because a node said so.`,
		);
	});

	it("says a quest claimed it where the claims name none", async () => {
		const { main, ask } = await treeOf();

		const aside = put(
			await putAside(
				exec,
				ask({ claim: { quests: [], by: "a node said so" } }),
			),
		);

		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		expect(record.split("\n")).toContain(
			"A quest claimed it, and its work went aside because a node said so.",
		);
	});

	it("says nothing of a claim where no quest claimed it", async () => {
		const { main, ask } = await treeOf();

		const aside = put(await putAside(exec, ask()));

		const record = await git(main, "log", "-1", "--format=%B", aside.ref);
		expect(record).not.toContain("claimed");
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

	it("an index changed since the time it must have been still", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(
			await putAside(exec, setup.ask({ stillSince: Date.now() - 60_000 })),
		);

		expect(answer.settles, "time alone lifts it").toBe(true);
		expect(answer.kept).toBe("git's index of it changed within the day");
		await asItWas(setup, index);
	});

	it("a file changed since the time it must have been still", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		settled(join(setup.gitDir, "index"));
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(
			await putAside(exec, setup.ask({ stillSince: Date.now() - 60_000 })),
		);

		expect(answer.settles, "time alone lifts it").toBe(true);
		expect(answer.kept).toBe("a file of it changed within the day");
		await asItWas(setup, index);
	});

	it("a file changed since then below a folder git ignores whole", async () => {
		const setup = await treeOf();
		const scratch = join(setup.tree, "scratch");
		writeFileSync(join(setup.tree, ".gitignore"), "scratch/\n");
		mkdirSync(scratch);
		writeFileSync(join(scratch, "notes.md"), "still being written\n");
		// A folder's time moves only as names come and go in it.
		settled(
			join(setup.gitDir, "index"),
			join(setup.tree, ".gitignore"),
			scratch,
		);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(
			await putAside(exec, setup.ask({ stillSince: Date.now() - 60_000 })),
		);

		expect(answer.settles, "time alone lifts it").toBe(true);
		expect(answer.kept).toBe("a file of it changed within the day");
		await asItWas(setup, index);
	});

	it.each(["commit-tree", "diff-index", "reflog", "rev-list", "update-ref"])(
		"a git cut off by its clock at %s, once all was staged",
		async (word) => {
			const setup = await treeOf();
			workIn(setup.tree);
			await git(setup.tree, "add", "kept.txt", "new-staged.txt");
			writeFileSync(join(setup.tree, "kept.txt"), "staged, then changed\n");
			const index = readFileSync(join(setup.gitDir, "index"));
			const staged = await git(setup.tree, "diff", "--cached", "--name-only");

			const answer = kept(await putAside(cutOffAt(word), setup.ask()));

			expect(answer.unanswered, "no verdict to remember").toBe(true);
			expect(answer.settles).toBeUndefined();
			await asItWas(setup, index);
			expect(await git(setup.tree, "diff", "--cached", "--name-only")).toBe(
				staged,
			);
		},
	);

	it("a git cut off as it says which branch the tree stands on", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));

		const answer = kept(await putAside(cutOffAt("symbolic-ref"), setup.ask()));

		expect(answer.kept).toMatch(/which branch it stands on/);
		expect(answer.unanswered, "no verdict to remember").toBe(true);
		await asItWas(setup, index);
	});

	it("an index kept from a put-aside that ended part way", async () => {
		const setup = await treeOf();
		workIn(setup.tree);
		const index = readFileSync(join(setup.gitDir, "index"));
		writeFileSync(join(setup.gitDir, INDEX_BEFORE), "what was staged then");

		const answer = kept(await putAside(exec, setup.ask()));

		expect(answer.kept).toMatch(/ended part way/);
		expect(await asides(setup.main)).toEqual([]);
		expect(
			readFileSync(join(setup.gitDir, "index")).equals(index),
			"the index is byte for byte what it was",
		).toBe(true);
		expect(
			readFileSync(join(setup.gitDir, INDEX_BEFORE), "utf8"),
			"the copy it kept is never written over",
		).toBe("what was staged then");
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
