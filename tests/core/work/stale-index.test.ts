/**
 * A commit whose index changes files the sparse tree doesn't hold is
 * one no edit there made: the index stands behind the branch, and is
 * brought up to it where that keeps every edit.
 *
 * Long because each refusal's words, and each call git is asked,
 * are pinned here against a git that answers as told.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_ABORTED } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { fakeExec } from "../../support/fake-exec.ts";
import { broughtUp, commandsIn, refusal } from "../../support/index-found.ts";

/** What git leaves standing in its folder while a commit of its own making is under way. */
const LEFT_STANDING = [
	"MERGE_HEAD",
	"SQUASH_MSG",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"REBASE_HEAD",
	"rebase-merge",
	"rebase-apply",
];

/** The three of those a reftable keeps as refs, with no file to show. */
const LEFT_AS_REFS = ["CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD"];

/** The index differs from HEAD at `paths`. */
const staged = (...paths: string[]) => ({
	when: ["diff", "--cached"],
	stdout: paths.map((path) => `${path}\0`).join(""),
});

/** One entry as `git ls-files -t -s -z` lists it: a file's. */
const entry = (mark: string, path: string) =>
	`${mark} 100644 ${"0".repeat(40)} 0\t${path}\0`;

/** The tree holds (`H`) or skips (`S`) each path. */
const listed = (...marks: [string, string][]) => ({
	when: ["ls-files"],
	stdout: marks.map(([mark, path]) => entry(mark, path)).join(""),
});

/** The tree's top is `top`, and its git folder is `gitDir`. */
const stands = (top: string, gitDir = join(top, ".git")) => ({
	when: ["rev-parse", "--show-toplevel"],
	stdout: `${[top, ...LEFT_STANDING.map((name) => join(gitDir, name))].join("\n")}\n`,
});

/** A tree at /trees/one with nothing under way. */
const idle = stands("/trees/one");

/** A commit's or a tree's name, of one letter. */
const object = (letter: string) => letter.repeat(40);

/** The index, written as a tree, is `tree`. */
const written = (tree: string) => ({
	when: ["write-tree"],
	stdout: `${tree}\n`,
});

/** The branch's commits, newest first, each with its tree. */
const commits = (...pairs: [string, string][]) => ({
	when: ["log", "--first-parent"],
	stdout: pairs.map(([commit, tree]) => `${commit} ${tree}\n`).join(""),
});

/**
 * No file is only meant to be added. Put before what is staged,
 * which answers any diff of the index.
 */
const noneMeant = { when: ["--diff-filter=D"] };

/** An index two commits behind a branch whose commits are b, c and a. */
const twoBehind = [
	noneMeant,
	staged("out/theirs.ts"),
	idle,
	listed(["S", "out/theirs.ts"]),
	written(object("1")),
	commits(
		[object("b"), object("3")],
		[object("c"), object("2")],
		[object("a"), object("1")],
	),
];

/** The arguments of each call among `calls` that names `word`. */
const asked = (calls: { args: string[] }[], word: string) =>
	calls.filter((call) => call.args.includes(word)).map((call) => call.args);

describe("an index that would commit files the tree doesn't hold", () => {
	let made: string | undefined;
	afterEach(() => {
		if (made !== undefined) rmSync(made, { recursive: true, force: true });
		made = undefined;
	});

	it("names up to five of them in quotes, counts the rest, and names no reset where it is no commit's tree", async () => {
		const skipped = ["a", "b", "c", "d", "e", "f", "g"].map(
			(name) => `out/${name}.ts`,
		);
		const { exec } = fakeExec([
			staged("in/mine.ts", ...skipped),
			idle,
			listed(
				["H", "in/mine.ts"],
				...skipped.map((path): [string, string] => ["S", path]),
			),
			written(object("9")),
			commits([object("b"), object("3")], [object("a"), object("1")]),
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain("changes 7 files this sparse tree doesn't hold");
		expect(said).toContain(
			'("out/a.ts", "out/b.ts", "out/c.ts", "out/d.ts", "out/e.ts" and 2 more)',
		);
		expect(said).not.toContain("in/mine.ts");
		expect(said).toContain(
			"It is the tree of none of the last 5000 commits of its branch",
		);
		expect(said).toContain("Nothing of this record was staged or committed.");
		expect(said).toContain(
			"If you staged those files yourself, commit with git.",
		);
		expect(said).toContain("Cut a fresh tree at the branch");
		expect(commandsIn(said)).toEqual([
			"git add",
			"git diff --cached --stat HEAD",
		]);
	});

	it("names five as five, with no count after", async () => {
		const skipped = ["a", "b", "c", "d", "e"].map((name) => `out/${name}.ts`);
		const { exec } = fakeExec([
			staged(...skipped),
			idle,
			listed(...skipped.map((path): [string, string] => ["S", path])),
		]);

		expect(refusal(await indexBehind(exec, "/trees/one"))).toContain(
			'("out/a.ts", "out/b.ts", "out/c.ts", "out/d.ts", "out/e.ts")',
		);
	});

	// Read as text it is another name, which git lists nothing
	// under: it is asked for by a pattern, and what reads alike
	// answers for it.
	it("lets by a staged name that isn't text which the tree holds", async () => {
		const { exec, calls } = fakeExec([
			staged("in/caf\ufffd[1].txt"),
			idle,
			{
				when: ["ls-files", ":(glob)"],
				stdout: `${entry("H", "in/caf\ufffd[1].txt")}${entry("S", "in/cafe[1].txt")}`,
			},
			{ when: ["ls-files"] },
		]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
		expect(asked(calls, ":(glob)in/caf*\\[1].txt")).toEqual([
			[
				"-C",
				"/trees/one",
				"--no-literal-pathspecs",
				"ls-files",
				"-t",
				"-s",
				"-z",
				"--",
				":(glob)in/caf*\\[1].txt",
			],
		]);
		// A setting can hide a submodule from a diff, and git holds
		// nothing against what stands at one.
		expect(asked(calls, "--cached")).toEqual([
			[
				"-C",
				"/trees/one",
				"diff",
				"--cached",
				"--name-only",
				"--no-renames",
				"--no-relative",
				"--ignore-submodules=dirty",
				"-z",
				"HEAD",
			],
		]);
	});

	it("counts a staged name that isn't text which the sparse tree skips", async () => {
		const { exec } = fakeExec([
			staged("out/caf\ufffd.txt"),
			idle,
			{
				when: ["ls-files", ":(glob)"],
				stdout: entry("S", "out/caf\ufffd.txt"),
			},
			{ when: ["ls-files"] },
			written(object("9")),
			commits([object("b"), object("3")], [object("a"), object("1")]),
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			'changes 1 file this sparse tree doesn\'t hold ("out/caf\ufffd.txt"), and no edit',
		);
	});

	// A name may hold the mark itself, and is then listed under its
	// own name as well.
	it("counts once a skipped name that is listed by its own name and by the pattern", async () => {
		const { exec } = fakeExec([
			staged("out/caf\ufffd.txt"),
			idle,
			listed(["S", "out/caf\ufffd.txt"]),
			written(object("9")),
			commits([object("b"), object("3")], [object("a"), object("1")]),
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			'changes 1 file this sparse tree doesn\'t hold ("out/caf\ufffd.txt"), and no edit',
		);
	});

	it("throws where git can't list what a name that isn't text may be", async () => {
		const { exec } = fakeExec([
			staged("out/caf\ufffd.txt"),
			idle,
			{ when: ["ls-files", ":(glob)"], code: 128, stderr: "fatal: bad index" },
			{ when: ["ls-files"] },
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			"Couldn't read which files are held of /trees/one (git exit 128: fatal: bad index)",
		);
	});

	it("says a name as data: quoted, its odd characters escaped, a long one cut", async () => {
		const odd = 'out/a "b"\nc.ts';
		const long = `out/${"x".repeat(300)}.ts`;
		const { exec, calls } = fakeExec([
			staged(odd, long),
			idle,
			listed(["S", odd], ["S", long]),
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			`(${JSON.stringify(odd)}, "out/${"x".repeat(116)}...")`,
		);
		expect(asked(calls, "ls-files")).toEqual([
			[
				"-C",
				"/trees/one",
				"--literal-pathspecs",
				"ls-files",
				"-t",
				"-s",
				"-z",
				"--",
				odd,
				long,
			],
		]);
	});

	it("throws where git was stopped, rather than letting the commit by", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: EXIT_ABORTED },
			idle,
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/Stopped while reading what .* would commit; nothing was staged or committed/,
		);
	});

	// A git that was killed or timed out says nothing about the index,
	// and a net that reads that as "nothing staged" lets the commit by.
	it("throws where the index can't be held against a HEAD that stands", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: 128, stderr: "index file corrupt" },
			{ when: ["rev-parse", "--is-inside-work-tree"], stdout: "true\n" },
			{ when: ["rev-parse", "--verify", "HEAD^{commit}"], stdout: "abc\n" },
			idle,
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/index file corrupt.*nothing was staged or committed/s,
		);
	});

	it("says nothing before a first commit, where git runs and there is no HEAD to hold it against", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: 128, stderr: "bad revision" },
			{ when: ["rev-parse", "--is-inside-work-tree"], stdout: "true\n" },
			{ when: ["rev-parse", "--verify", "HEAD^{commit}"], code: 1 },
			idle,
		]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
	});

	// A git that couldn't be started exits as git's own "no" does, with
	// nothing said: read as "before a first commit", it let the commit by.
	it("throws where git couldn't be started, which is no word that there is no HEAD", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: 1, stderr: "spawn git ENOENT" },
			{ when: ["rev-parse", "--is-inside-work-tree"], code: 1 },
			{ when: ["rev-parse", "--verify", "HEAD^{commit}"], code: 1 },
			idle,
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/spawn git ENOENT.*nothing was staged or committed/s,
		);
	});

	it("throws where git can't say which files the tree holds", async () => {
		const { exec } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			{ when: ["ls-files"], code: 128, stderr: "out of memory" },
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/out of memory.*nothing was staged or committed/s,
		);
	});

	it("throws where git can't say where the tree's top is", async () => {
		const { exec } = fakeExec([
			staged("out/theirs.ts"),
			{
				when: ["rev-parse", "--show-toplevel"],
				code: 128,
				stderr: "not a tree",
			},
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/not a tree.*nothing was staged or committed/s,
		);
	});

	it("says nothing where the tree holds every file staged", async () => {
		const { exec } = fakeExec([
			staged("in/mine.ts", "in/other.ts"),
			idle,
			listed(["H", "in/mine.ts"], ["H", "in/other.ts"]),
		]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
	});

	it("asks git nothing more where nothing is staged", async () => {
		const { exec, calls } = fakeExec([staged(), idle]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
		expect(calls.map((call) => call.args.slice(2, 4))).toEqual([
			["diff", "--cached"],
		]);
	});

	it.each(LEFT_STANDING)(
		"says nothing while %s stands, whose commit brings in files of its own, and lists no file",
		async (name) => {
			made = mkdtempSync(join(tmpdir(), "under-way-"));
			writeFileSync(join(made, name), "abc\n");
			const { exec, calls } = fakeExec([
				staged("out/theirs.ts"),
				stands("/trees/one", made),
				listed(["S", "out/theirs.ts"]),
			]);

			expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
			expect(asked(calls, "ls-files")).toEqual([]);
		},
	);

	// Where refs are kept in a reftable, git leaves no file for a pick,
	// a revert or a rebase stopped midway: the ref answers, by its
	// exact name.
	it.each(LEFT_AS_REFS)(
		"says nothing while %s stands as a ref with no file, and brings nothing up",
		async (name) => {
			const { exec, calls } = fakeExec([
				...twoBehind,
				{ when: ["show-ref", name], code: 0 },
				{ when: ["read-tree"] },
			]);

			expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
			expect(asked(calls, "show-ref")).toContainEqual([
				"-C",
				"/trees/one",
				"show-ref",
				"--verify",
				"--quiet",
				"--",
				name,
			]);
			expect(asked(calls, "read-tree")).toEqual([]);
		},
	);

	it("asks git where each of those files would stand, for this tree", async () => {
		const { exec, calls } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
		]);

		await indexBehind(exec, "/trees/one");

		expect(asked(calls, "--show-toplevel")).toEqual([
			[
				"-C",
				"/trees/one",
				"rev-parse",
				"--show-toplevel",
				...LEFT_STANDING.flatMap((name) => ["--git-path", name]),
			],
		]);
	});

	it("asks from the tree's top, where git names what is staged from", async () => {
		const { exec, calls } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
		]);

		expect(refusal(await indexBehind(exec, "/trees/one/in"))).toContain(
			'("out/theirs.ts")',
		);
		expect(asked(calls, "ls-files").map((args) => args.slice(0, 2))).toEqual([
			["-C", "/trees/one"],
		]);
	});

	it("asks about two hundred names at a time and counts what each batch skips", async () => {
		const names = Array.from({ length: 450 }, (_, at) => `out/f${at}.ts`);
		const { exec, calls } = fakeExec([
			staged(...names),
			idle,
			...[0, 200, 400].map((first) => ({
				when: ["ls-files", ` out/f${first}.ts`],
				stdout:
					entry("S", `out/f${first}.ts`) + entry("H", `out/f${first + 1}.ts`),
			})),
		]);

		expect(refusal(await indexBehind(exec, "/trees/one"))).toContain(
			'changes 3 files this sparse tree doesn\'t hold ("out/f0.ts", "out/f200.ts", "out/f400.ts")',
		);
		expect(
			asked(calls, "ls-files").map(
				(args) => args.length - args.indexOf("--") - 1,
			),
		).toEqual([200, 200, 50]);
	});

	it("brings an index that is an older commit's tree up to the branch, and says what it did", async () => {
		const { exec, calls } = fakeExec([...twoBehind, { when: ["read-tree"] }]);

		expect(broughtUp(await indexBehind(exec, "/trees/one"))).toBe(
			`The index of /trees/one stood 2 commits behind its branch, at aaaaaaaaaaaa, as when a branch is started from a ref a fetch moved meanwhile, so a commit would have undone what the branch has in 1 file this sparse tree doesn't hold ("out/theirs.ts"). It was brought up to the branch before anything was staged (\`git read-tree -m -u --no-recurse-submodules ${object("a")} HEAD\`), and every edit here was kept as it was.`,
		);
		// Git is told to look at the files again first, so one only
		// touched since doesn't read as edited.
		expect(
			calls
				.map((call) => call.args.slice(2))
				.filter(([verb]) => verb === "update-index" || verb === "read-tree"),
		).toEqual([
			["update-index", "-q", "--refresh"],
			["read-tree", "-m", "-u", "--no-recurse-submodules", object("a"), "HEAD"],
		]);
		expect(asked(calls, "log")).toEqual([
			[
				"-C",
				"/trees/one",
				"log",
				"--first-parent",
				"-n",
				"5000",
				"--format=%H %T",
				"HEAD",
			],
		]);
	});

	it("takes the newest commit whose tree the index is", async () => {
		const { exec } = fakeExec([
			noneMeant,
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
			written(object("1")),
			commits(
				[object("b"), object("3")],
				[object("c"), object("1")],
				[object("a"), object("1")],
			),
			{ when: ["read-tree"] },
		]);

		expect(broughtUp(await indexBehind(exec, "/trees/one"))).toContain(
			"stood 1 commit behind its branch, at cccccccccccc,",
		);
	});

	// Git exits 0 from a bringing up it had something to say of, as
	// where it wrote over a file it said it wouldn't: what it said is
	// then no footnote to a record that goes on.
	it("stops, staging nothing, where git spoke of a bringing up that worked", async () => {
		const { exec } = fakeExec([
			...twoBehind,
			{
				when: ["read-tree"],
				stderr:
					"error: Path 'in/new.txt' already present; will not overwrite with sparse update.\n",
			},
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			"was brought up to its branch, and git said of it: error: Path 'in/new.txt' already present; will not overwrite with sparse update.",
		);
		expect(said).toContain(
			"Read `git status` there before anything else, since a file here may have been written over.",
		);
		expect(said).toContain("Nothing was staged or committed by this record.");
	});

	/**
	 * An index one commit behind, in a tree at `top`, where the branch
	 * changed `held` files the tree holds and added `added` ones, and
	 * its head has a file at each of `has`.
	 */
	const oneBehind = (
		top: string,
		held: string[],
		added: string[],
		has: string[] = held,
	) => [
		noneMeant,
		staged("out/theirs.ts", ...held, ...added),
		stands(top),
		listed(
			["S", "out/theirs.ts"],
			...held.map((path): [string, string] => ["H", path]),
		),
		written(object("1")),
		commits([object("b"), object("2")], [object("a"), object("1")]),
		{
			when: ["ls-tree"],
			stdout: has.map((path) => `${path}\0`).join(""),
		},
	];

	it("counts and names what is gone and what stands in the way, and brings nothing up", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "in"));
		writeFileSync(join(made, "in", "new.ts"), "mine\n");
		writeFileSync(join(made, "in", "newer.ts"), "mine\n");
		const { exec, calls } = fakeExec([
			...oneBehind(
				made,
				["in/a.ts", "in/b.ts"],
				["in/new.ts", "in/newer.ts", "in/none.ts"],
			),
			{ when: ["read-tree"] },
		]);

		const said = refusal(await indexBehind(exec, made));

		expect(said).toContain(
			'2 files the branch changed are gone from this tree ("in/a.ts", "in/b.ts") and would have come back',
		);
		expect(said).toContain(
			'2 files stand here where the branch has one of its own ("in/new.ts", "in/newer.ts") and would have been written over',
		);
		expect(asked(calls, "read-tree")).toEqual([]);
		expect(asked(calls, "update-index")).toEqual([]);
		expect(asked(calls, "ls-tree")).toEqual([
			[
				"-C",
				made,
				"--literal-pathspecs",
				"ls-tree",
				"-r",
				"-z",
				"--name-only",
				"--full-tree",
				"HEAD",
				"--",
				"in/a.ts",
				"in/b.ts",
			],
		]);
	});

	it("names only the way out for what stands in the way, where nothing is gone", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "in"));
		writeFileSync(join(made, "in", "new.ts"), "mine\n");
		const { exec, calls } = fakeExec(oneBehind(made, [], ["in/new.ts"]));

		const said = refusal(await indexBehind(exec, made));

		expect(said).toContain("Move what stands in the way out of the tree");
		expect(said).not.toContain("checkout-index");
		expect(said).not.toContain("gone from this tree");
		expect(asked(calls, "ls-tree"), "nothing gone to ask of").toEqual([]);
	});

	it("names a link once, however far above the files it stands, and says nothing else of them", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "aside"));
		symlinkSync(join(made, "aside"), join(made, "far"));
		const { exec, calls } = fakeExec([
			...oneBehind(
				made,
				["far/deep/held.ts"],
				["far/a/b/new.ts", "far/a/c.ts"],
			),
			{ when: ["read-tree"] },
		]);

		const said = refusal(await indexBehind(exec, made));

		expect(said).toContain(
			'1 link stands here on the way to a file the branch changed ("far") and would have been taken away',
		);
		expect(said).not.toContain("gone from this tree");
		expect(said).not.toContain("checkout-index");
		expect(asked(calls, "read-tree")).toEqual([]);
	});

	it("brings it up where every file that is gone is one the branch took away", async () => {
		const { exec, calls } = fakeExec([
			...oneBehind("/trees/one", ["in/a.ts"], [], []),
			{ when: ["read-tree"] },
		]);

		const said = broughtUp(await indexBehind(exec, "/trees/one"));

		expect(asked(calls, "read-tree")).toHaveLength(1);
		// Our own council: a file taken away here that the branch moved
		// comes back under its new name, which "every edit was kept"
		// passed over.
		expect(said).toContain(
			'1 file gone from this tree is gone from the branch as well ("in/a.ts"); where the branch moved one, it stands here again under its new name.',
		);
	});

	// Our own council found this refused though git loses nothing
	// there: tried against git 2.56, it takes such a folder away for
	// the branch's file.
	it("leaves to git a folder the tree holds files in, which the branch made a file", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "in", "dir", "deep"), { recursive: true });
		writeFileSync(join(made, "in", "dir", "deep", "a.ts"), "held\n");
		const { exec, calls } = fakeExec([
			...oneBehind(made, ["in/dir/deep/a.ts"], ["in/dir"], []),
			{ when: ["read-tree"] },
		]);

		broughtUp(await indexBehind(exec, made));

		expect(asked(calls, "read-tree")).toHaveLength(1);
	});

	// Git's names and the folder's are each read as text, and two
	// names that aren't text read alike.
	it("refuses a folder holding a name that may not be the one git has", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "in", "dir"), { recursive: true });
		writeFileSync(join(made, "in", "dir", "\ufffd.ts"), "mine\n");
		const { exec, calls } = fakeExec([
			...oneBehind(made, ["in/dir/\ufffd.ts"], ["in/dir"], []),
			{ when: ["read-tree"] },
		]);

		const said = refusal(await indexBehind(exec, made));

		expect(said).toContain('one of its own ("in/dir/\ufffd.ts")');
		expect(said).toContain(
			'has an entry of this index below its name ("in/dir")',
		);
		expect(asked(calls, "read-tree")).toEqual([]);
	});

	it("brings nothing up where the branch changed a name that isn't text", async () => {
		const { exec, calls } = fakeExec([
			...oneBehind("/trees/one", [], ["in/caf\ufffd.txt"]),
			{ when: ["read-tree"] },
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			"1 file the branch changed has a name that isn't text (\"in/caf\ufffd.txt\"), so what stands there can't be looked at.",
		);
		expect(said).toContain(
			"Cut a fresh tree at the branch and make your edits again there.",
		);
		expect(said).not.toContain("Then record again");
		expect(asked(calls, "read-tree")).toEqual([]);
	});

	// Git lists a file only meant to be added as one it holds, and
	// holds nothing of it: a diff against the branch reads it as no
	// entry, whatever stands at it and whatever git was told of it.
	it("refuses a file only meant to be added that stands where the branch has one", async () => {
		made = mkdtempSync(join(tmpdir(), "at-risk-"));
		mkdirSync(join(made, "in"));
		writeFileSync(join(made, "in", "a.ts"), "mine\n");
		const { exec, calls } = fakeExec([
			{ when: ["--diff-filter=D"], stdout: "in/a.ts\0" },
			...oneBehind(made, ["in/a.ts"], []),
			{ when: ["read-tree"] },
		]);

		const said = refusal(await indexBehind(exec, made));

		expect(said).toContain(
			'1 file of the branch\'s is only meant to be added in this index ("in/a.ts")',
		);
		expect(asked(calls, "--diff-filter=D")).toEqual([
			[
				"-C",
				made,
				"diff",
				"--cached",
				"--name-only",
				"--no-renames",
				"--no-relative",
				"--ignore-submodules=dirty",
				"--ita-invisible-in-index",
				"--diff-filter=D",
				"-z",
				"HEAD",
			],
		]);
		expect(asked(calls, "read-tree")).toEqual([]);
	});

	it("throws where git can't say which files are only meant to be added", async () => {
		const { exec } = fakeExec([
			{ when: ["--diff-filter=D"], code: 128, stderr: "fatal: bad index" },
			...oneBehind("/trees/one", [], []),
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			"Couldn't read which files are only meant to be added of /trees/one (git exit 128: fatal: bad index)",
		);
	});

	it("throws where git can't say what the branch has where a submodule is", async () => {
		const { exec } = fakeExec([
			{ when: ["ls-tree", "-z"], code: 128, stderr: "fatal: bad tree" },
			{
				when: ["ls-files"],
				stdout: `${entry("S", "out/theirs.ts")}H 160000 ${"1".repeat(40)} 0\tin/mod\0`,
			},
			...oneBehind("/trees/one", ["in/mod"], []),
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			"Couldn't read what the branch has where a submodule is of /trees/one (git exit 128: fatal: bad tree)",
		);
	});

	it("throws where git can't say what the branch has of the files that are gone", async () => {
		const { exec } = fakeExec([
			...oneBehind("/trees/one", ["in/a.ts"], []).slice(0, -1),
			{ when: ["ls-tree"], code: 128, stderr: "fatal: bad object HEAD" },
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			"Couldn't read what the branch has of /trees/one (git exit 128: fatal: bad object HEAD)",
		);
	});

	it("refuses where git won't bring it up, naming the way that keeps the edit and the branch's lines", async () => {
		const { exec } = fakeExec([
			...twoBehind,
			{
				when: ["read-tree"],
				code: 128,
				stderr: "error: Entry 'in/a.txt' not uptodate. Cannot merge.\n",
			},
		]);

		const said = refusal(await indexBehind(exec, "/trees/one"));

		expect(said).toContain(
			'changes 1 file this sparse tree doesn\'t hold ("out/theirs.ts")',
		);
		expect(said).toContain(
			"It stands 2 commits behind its branch, at aaaaaaaaaaaa,",
		);
		expect(said).toContain(
			"Git wouldn't bring it up as it stands (error: Entry 'in/a.txt' not uptodate. Cannot merge.)",
		);
		expect(said).toContain("Nothing was changed, staged or committed.");
		expect(said).toContain(
			"Run them from the tree's top. Mend what the last marks, then record again.",
		);
		expect(commandsIn(said)).toEqual([
			"git diff-files -p --binary > PATCH",
			"git apply -R PATCH",
			"git update-index -q --refresh",
			`git read-tree -m -u --no-recurse-submodules ${object("a")} HEAD`,
			"git apply --3way PATCH",
		]);
	});

	// Git looks at everything before it writes anything, and says which
	// file stopped it. One that ends badly with other words, or none,
	// may have ended while it wrote.
	it.each([
		{
			how: "git died writing a file",
			code: 128,
			stderr: "fatal: unable to write file in/a.txt: No space left on device\n",
			said: "fatal: unable to write file in/a.txt: No space left on device",
		},
		{ how: "git was killed", code: 137, stderr: "", said: "git exit 137" },
		{
			how: "a file's name holds git's words for a refusal",
			code: 128,
			stderr:
				"fatal: cannot create 'in/error: Updating 'x' would lose untracked files in it\n",
			said: "fatal: cannot create 'in/error: Updating 'x' would lose untracked files in it",
		},
		{
			how: "git refused and then died",
			code: 128,
			stderr:
				"error: Entry 'in/a.txt' not uptodate. Cannot merge.\nfatal: unable to write new index file\n",
			said: "error: Entry 'in/a.txt' not uptodate. Cannot merge. / fatal: unable to write new index file",
		},
		{
			how: "a line goes on past git's words for a refusal",
			code: 128,
			stderr:
				"error: Updating 'in/deep' would lose untracked files in it: Input/output error\n",
			said: "error: Updating 'in/deep' would lose untracked files in it: Input/output error",
		},
		{
			how: "another line of git's holds the word a warning opens with",
			code: 128,
			stderr:
				"error: Entry 'in/a.txt' not uptodate. Cannot merge.\nfatal: unable to write 'in/warning: no'\n",
			said: "error: Entry 'in/a.txt' not uptodate. Cannot merge. / fatal: unable to write 'in/warning: no'",
		},
	])(
		"says it may stand part way where $how, and names no way out",
		async ({ code, stderr, said: gitSaid }) => {
			const { exec } = fakeExec([
				...twoBehind,
				{ when: ["read-tree"], code, stderr },
			]);

			const said = refusal(await indexBehind(exec, "/trees/one"));

			expect(said).toContain(
				`Git ended while bringing it up (${gitSaid}), so the tree may stand part way between the two`,
			);
			// Our own council: a tree whose index stands behind never
			// shows the seat's edits alone, so no way on is named by it.
			expect(said).toContain(
				"Read `git status` there before anything else. Nothing was staged",
			);
			expect(said).toContain("Nothing was staged or committed by this record.");
			expect(said).not.toContain("Nothing was changed");
			expect(commandsIn(said)).toEqual(["git status"]);
		},
	);

	it.each([
		"error: Entry 'in/a.txt' would be overwritten by merge. Cannot merge.",
		"error: Untracked working tree file 'in/new.txt' would be overwritten by merge.",
		"error: Updating 'in/deep' would lose untracked files in it",
		"error: Entry 'in/a.txt' not uptodate. Cannot update sparse checkout.",
		"error: Working tree file 'in/a.txt' would be removed by sparse checkout update.",
		// A warning or a hint of git's beside its refusal is no other end.
		"warning: unable to rmdir 'in/old': Directory not empty\nhint: a hint\nerror: Entry 'in/a.txt' not uptodate. Cannot merge.",
	])("reads %s as git changing nothing", async (stderr) => {
		const { exec } = fakeExec([
			...twoBehind,
			{ when: ["read-tree"], code: 128, stderr: `${stderr}\n` },
		]);

		expect(refusal(await indexBehind(exec, "/trees/one"))).toContain(
			"Nothing was changed, staged or committed.",
		);
	});

	it("refuses, bringing nothing up, where the index can't be written as a tree", async () => {
		const { exec, calls } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
			{ when: ["write-tree"], code: 128, stderr: "in/a.txt: unmerged" },
			{ when: ["read-tree"] },
		]);

		expect(refusal(await indexBehind(exec, "/trees/one"))).toContain(
			"It is the tree of none of the last 5000 commits",
		);
		expect(asked(calls, "read-tree")).toEqual([]);
	});

	it("throws where the branch's commits can't be read", async () => {
		const { exec } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
			written(object("1")),
			{ when: ["log", "--first-parent"], code: 128, stderr: "bad object" },
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/bad object.*nothing was staged or committed/s,
		);
	});

	it("throws where the bringing up was stopped, saying it may stand part way", async () => {
		const { exec } = fakeExec([
			...twoBehind,
			{ when: ["read-tree"], code: EXIT_ABORTED },
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/Stopped while bringing the index of .* up to its branch, so it may stand part way/,
		);
	});
});
