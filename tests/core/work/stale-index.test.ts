/**
 * A commit whose index changes files the sparse tree doesn't hold is
 * one no edit there made: the index stands behind the branch.
 */

import { execFile } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_ABORTED, type Exec } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { fakeExec } from "../../support/fake-exec.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

/** What git leaves standing while a commit of its own making is under way. */
const UNDER_WAY = [
	"MERGE_HEAD",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"REBASE_HEAD",
	"SQUASH_MSG",
];

/** The index differs from HEAD at `paths`. */
const staged = (...paths: string[]) => ({
	when: ["diff", "--cached"],
	stdout: paths.map((path) => `${path}\0`).join(""),
});

/** The tree holds (`H`) or skips (`S`) each path. */
const listed = (...marks: [string, string][]) => ({
	when: ["ls-files"],
	stdout: marks.map(([mark, path]) => `${mark} ${path}\0`).join(""),
});

/** The tree's top is `top`, and its git folder is `gitDir`. */
const stands = (top: string, gitDir = join(top, ".git")) => ({
	when: ["rev-parse", "--show-toplevel"],
	stdout: `${[top, ...UNDER_WAY.map((name) => join(gitDir, name))].join("\n")}\n`,
});

/** A tree at /trees/one with nothing under way. */
const idle = stands("/trees/one");

/** The arguments of each `ls-files` among `calls`. */
const listings = (calls: { args: string[] }[]) =>
	calls.filter((call) => call.args.includes("ls-files")).map((c) => c.args);

describe("an index that would commit files the tree doesn't hold", () => {
	let made: string | undefined;
	afterEach(() => {
		if (made !== undefined) rmSync(made, { recursive: true, force: true });
		made = undefined;
	});

	it("names up to five of them in quotes, counts the rest, and says the way out", async () => {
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
		]);

		const said = await indexBehind(exec, "/trees/one");

		expect(said).toContain("changes 7 files this sparse tree doesn't hold");
		expect(said).toContain(
			'("out/a.ts", "out/b.ts", "out/c.ts", "out/d.ts", "out/e.ts" and 2 more)',
		);
		expect(said).not.toContain("in/mine.ts");
		expect(said).toContain("Nothing of this record was staged or committed");
		expect(said).toContain("Unless you staged them yourself");
		expect(said).toContain("git diff --binary >");
		expect(said).toContain("git reset --hard HEAD");
		expect(said).toContain("git apply --3way");
	});

	it("names five as five, with no count after", async () => {
		const skipped = ["a", "b", "c", "d", "e"].map((name) => `out/${name}.ts`);
		const { exec } = fakeExec([
			staged(...skipped),
			idle,
			listed(...skipped.map((path): [string, string] => ["S", path])),
		]);

		expect(await indexBehind(exec, "/trees/one")).toContain(
			'("out/a.ts", "out/b.ts", "out/c.ts", "out/d.ts", "out/e.ts")',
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

		const said = await indexBehind(exec, "/trees/one");

		expect(said).toContain(
			`(${JSON.stringify(odd)}, "out/${"x".repeat(116)}...")`,
		);
		expect(listings(calls)).toEqual([
			[
				"-C",
				"/trees/one",
				"--literal-pathspecs",
				"ls-files",
				"-t",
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
			{ when: ["rev-parse", "--verify", "HEAD^{commit}"], stdout: "abc\n" },
			idle,
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/index file corrupt.*nothing was staged or committed/s,
		);
	});

	it("says nothing before a first commit, where there is no HEAD to hold it against", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: 128, stderr: "bad revision" },
			{ when: ["rev-parse", "--verify", "HEAD^{commit}"], code: 1 },
			idle,
		]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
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

	it.each(UNDER_WAY)(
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
			expect(listings(calls)).toEqual([]);
		},
	);

	it("asks git where each of those files would stand, for this tree", async () => {
		const { exec, calls } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
		]);

		await indexBehind(exec, "/trees/one");

		expect(
			calls.find((call) => call.args.includes("--show-toplevel"))?.args,
		).toEqual([
			"-C",
			"/trees/one",
			"rev-parse",
			"--show-toplevel",
			...UNDER_WAY.flatMap((name) => ["--git-path", name]),
		]);
	});

	it("asks from the tree's top, where git names what is staged from", async () => {
		const { exec, calls } = fakeExec([
			staged("out/theirs.ts"),
			idle,
			listed(["S", "out/theirs.ts"]),
		]);

		expect(await indexBehind(exec, "/trees/one/in")).toContain(
			'("out/theirs.ts")',
		);
		expect(listings(calls).map((args) => args.slice(0, 2))).toEqual([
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
				stdout: `S out/f${first}.ts\0H out/f${first + 1}.ts\0`,
			})),
		]);

		expect(await indexBehind(exec, "/trees/one")).toContain(
			'changes 3 files this sparse tree doesn\'t hold ("out/f0.ts", "out/f200.ts", "out/f400.ts")',
		);
		expect(
			listings(calls).map((args) => args.length - args.indexOf("--") - 1),
		).toEqual([200, 200, 50]);
	});
});

const execFileAsync = promisify(execFile);

/** Real exec, since the point is what git's own index holds. */
const real: Exec = async (command, args) => {
	try {
		const { stdout, stderr } = await execFileAsync(command, [...args]);
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = typeof error === "object" && error !== null ? error : {};
		const read = (key: string): unknown => Reflect.get(failed, key);
		const text = (key: string) => {
			const value = read(key);
			return typeof value === "string" ? value : "";
		};
		const code = read("code");
		return {
			code: typeof code === "number" ? code : 1,
			stdout: text("stdout"),
			stderr: text("stderr"),
		};
	}
};

describe("a sparse tree whose branch moved under its index", () => {
	let repo: string | undefined;
	afterEach(() => {
		disposeRepo(repo);
		repo = undefined;
	});

	/**
	 * A repo sparse on `in/`, on a branch `topic` cut at the older of
	 * two commits, where the newer changed `out/b.txt` and the last
	 * line of `in/a.txt`, and the tree then changed that file's first
	 * line. With `moved`, the branch stands at the newer and the index
	 * at the older, which is what `git checkout -b NEW START` leaves
	 * when a fetch moves START between its two reads of it (a seat's
	 * commit on 7 December undid 151 files of main so).
	 */
	async function sparse(moved: boolean): Promise<string> {
		const dir = await freshRepo("stale-index");
		repo = dir;
		mkdirSync(join(dir, "in"));
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nthree\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nTHREE\n");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		await git(dir, "commit", "-q", "-am", "newer");
		const newer = await git(dir, "rev-parse", "HEAD");
		await git(dir, "sparse-checkout", "set", "--cone", "in");
		await git(dir, "checkout", "-q", "-b", "topic", moved ? older : newer);
		if (moved) await git(dir, "update-ref", "refs/heads/topic", newer);
		writeFileSync(
			join(dir, "in", "a.txt"),
			moved ? "mine\ntwo\nthree\n" : "mine\ntwo\nTHREE\n",
		);
		return dir;
	}

	it("names the file the commit would undo, which the tree doesn't hold", async () => {
		const dir = await sparse(true);

		const said = await indexBehind(real, dir);

		expect(said).toContain("changes 1 file this sparse tree doesn't hold");
		expect(said).toContain('("out/b.txt")');
	});

	it("says the same asked from a folder below the tree's top", async () => {
		const dir = await sparse(true);

		expect(await indexBehind(real, join(dir, "in"))).toContain('("out/b.txt")');
	});

	it("says nothing where the index is as the branch has it", async () => {
		const dir = await sparse(false);

		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	// The way out first named, a hard reset and the tree's own files put
	// back, undid the branch's lines in any file both had changed.
	it("keeps the tree's edit and the branch's lines by the way out it names", async () => {
		const dir = await sparse(true);
		const patch = join(dir, "..", "mine.patch");
		const said = await indexBehind(real, dir);
		for (const step of [
			"`git diff --binary > PATCH`",
			"`git reset --hard HEAD`",
			"`git apply --3way PATCH`",
		]) {
			expect(said).toContain(step);
		}

		writeFileSync(
			patch,
			await real("git", ["-C", dir, "diff", "--binary"]).then(
				(it) => it.stdout,
			),
		);
		await git(dir, "reset", "-q", "--hard", "HEAD");
		await git(dir, "apply", "--3way", patch);

		expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
			"mine\ntwo\nTHREE\n",
		);
		expect(await indexBehind(real, dir)).toBeUndefined();
		expect(await git(dir, "diff", "--cached", "--name-only", "HEAD")).toBe(
			"in/a.txt",
		);
	});

	it("is not turned off by a tag named as what a merge leaves standing", async () => {
		const dir = await sparse(true);
		await git(dir, "tag", "MERGE_HEAD");

		expect(await indexBehind(real, dir)).toContain('("out/b.txt")');
	});

	/**
	 * A repo sparse on `in/`, on `topic`, with a branch `other` beside
	 * it that changed `out/b.txt` and, with `clashing`, the line of
	 * `in/a.txt` that `topic` changed too.
	 */
	async function beside(clashing: boolean): Promise<string> {
		const dir = await freshRepo("stale-index");
		repo = dir;
		mkdirSync(join(dir, "in"));
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "a.txt"), "one\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		await git(dir, "commit", "-q", "-m", "base");
		await git(dir, "checkout", "-q", "-b", "other");
		if (clashing) writeFileSync(join(dir, "in", "a.txt"), "theirs\n");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		await git(dir, "commit", "-q", "-am", "theirs");
		await git(dir, "checkout", "-q", "-b", "topic", "HEAD~1");
		writeFileSync(join(dir, "in", "a.txt"), "mine\n");
		await git(dir, "commit", "-q", "-am", "mine");
		await git(dir, "sparse-checkout", "set", "--cone", "in");
		return dir;
	}

	it("lets by a merge stopped at a conflict, which brings in a file the tree doesn't hold", async () => {
		const dir = await beside(true);
		await real("git", ["-C", dir, "merge", "other"]);

		expect(
			await git(dir, "diff", "--cached", "--name-only", "HEAD"),
			"the merge staged the file outside the cone",
		).toContain("out/b.txt");
		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	it("lets by a squash merge, which stages such a file and leaves no merge standing", async () => {
		const dir = await beside(false);
		await git(dir, "merge", "-q", "--squash", "other");

		expect(
			await git(dir, "diff", "--cached", "--name-only", "HEAD"),
			"the squash staged the file outside the cone",
		).toContain("out/b.txt");
		expect(await indexBehind(real, dir)).toBeUndefined();
	});
});
