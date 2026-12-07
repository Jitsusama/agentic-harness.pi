/**
 * A commit whose index changes files the sparse tree doesn't hold is
 * one no edit there made: the index stands behind the branch.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_ABORTED } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { fakeExec } from "../../support/fake-exec.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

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

/** Nothing is under way: no merge, pick, revert or rebase. */
const idle = { when: ["rev-parse", "--verify"], code: 1 };

describe("an index that would commit files the tree doesn't hold", () => {
	it("names up to five of them, counts the rest, and says the way out", async () => {
		const skipped = ["a", "b", "c", "d", "e", "f", "g"].map(
			(name) => `out/${name}.ts`,
		);
		const { exec } = fakeExec([
			staged("in/mine.ts", ...skipped),
			listed(
				["H", "in/mine.ts"],
				...skipped.map((path): [string, string] => ["S", path]),
			),
			idle,
		]);

		const said = await indexBehind(exec, "/trees/one");

		expect(said).toContain("changes 7 files this sparse tree doesn't hold");
		expect(said).toContain(
			"(out/a.ts, out/b.ts, out/c.ts, out/d.ts, out/e.ts and 2 more)",
		);
		expect(said).not.toContain("in/mine.ts");
		expect(said).toContain("Nothing was committed");
		expect(said).toContain("git reset --hard HEAD");
	});

	it("names five as five, with no count after", async () => {
		const skipped = ["a", "b", "c", "d", "e"].map((name) => `out/${name}.ts`);
		const { exec } = fakeExec([
			staged(...skipped),
			listed(...skipped.map((path): [string, string] => ["S", path])),
			idle,
		]);

		expect(await indexBehind(exec, "/trees/one")).toContain(
			"(out/a.ts, out/b.ts, out/c.ts, out/d.ts, out/e.ts)",
		);
	});

	it("throws where git was stopped, rather than letting the commit by", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: EXIT_ABORTED },
			idle,
		]);

		await expect(indexBehind(exec, "/trees/one")).rejects.toThrow(
			/Stopped while reading what .* would commit; nothing was committed/,
		);
	});

	it("says nothing where the tree holds every file staged", async () => {
		const { exec } = fakeExec([
			staged("in/mine.ts", "in/other.ts"),
			listed(["H", "in/mine.ts"], ["H", "in/other.ts"]),
			idle,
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

	it.each(["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD"])(
		"says nothing while %s stands, whose commit brings in files of its own",
		async (ref) => {
			const { exec } = fakeExec([
				staged("out/theirs.ts"),
				listed(["S", "out/theirs.ts"]),
				{ when: ["rev-parse", ref], stdout: "abc\n" },
				idle,
			]);

			expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
		},
	);

	it("says nothing where git can't hold the index against HEAD, as before a first commit", async () => {
		const { exec } = fakeExec([
			{ when: ["diff", "--cached"], code: 128, stderr: "bad revision" },
			idle,
		]);

		expect(await indexBehind(exec, "/trees/one")).toBeUndefined();
	});

	it("reads names with spaces and quotes as they are", async () => {
		const odd = 'out/a "b" c.ts';
		const { exec, calls } = fakeExec([staged(odd), listed(["S", odd]), idle]);

		expect(await indexBehind(exec, "/trees/one")).toContain(`(${odd})`);
		expect(
			calls.find((call) => call.args.includes("ls-files"))?.args.slice(2),
		).toEqual(["--literal-pathspecs", "ls-files", "-t", "-z", "--", odd]);
	});
});

/** Real exec, since the point is what git's own index holds. */
const real = async (command: string, args: readonly string[]) => {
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

describe("a sparse tree whose branch moved under its index", () => {
	let repo: string | undefined;
	afterEach(() => {
		disposeRepo(repo);
		repo = undefined;
	});

	/**
	 * A repo sparse on `in/`, on a branch cut at the older of two
	 * commits, where the newer changed `out/b.txt`. With `moved`, the
	 * branch then stands at the newer and the index at the older, which
	 * is what `git checkout -b NEW START` leaves when a fetch moves START
	 * between its two reads of it (a seat's commit on 7 December undid
	 * 151 files of main so).
	 */
	async function sparse(moved: boolean): Promise<string> {
		const dir = await freshRepo("stale-index");
		repo = dir;
		mkdirSync(join(dir, "in"));
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "a.txt"), "one\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		await git(dir, "commit", "-q", "-am", "newer");
		const newer = await git(dir, "rev-parse", "HEAD");
		await git(dir, "sparse-checkout", "set", "--cone", "in");
		await git(dir, "checkout", "-q", "-b", "topic", moved ? older : newer);
		if (moved) await git(dir, "update-ref", "refs/heads/topic", newer);
		writeFileSync(join(dir, "in", "a.txt"), "mine\n");
		await git(dir, "add", "-A");
		return dir;
	}

	it("names the file the commit would undo, which the tree doesn't hold", async () => {
		const dir = await sparse(true);

		const said = await indexBehind(real, dir);

		expect(said).toContain("changes 1 file this sparse tree doesn't hold");
		expect(said).toContain("(out/b.txt)");
	});

	it("says nothing where the index is as the branch has it", async () => {
		const dir = await sparse(false);

		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	it("is clean again by the way out it names, the file still not held", async () => {
		const dir = await sparse(true);

		await git(dir, "reset", "-q", "--hard", "HEAD");

		expect(await git(dir, "diff", "--cached", "--name-only", "HEAD")).toBe("");
		expect(await git(dir, "status", "--porcelain")).toBe("");
		expect(
			existsSync(join(dir, "out", "b.txt")),
			"the file outside the cone was checked out",
		).toBe(false);
		writeFileSync(join(dir, "in", "a.txt"), "mine\n");
		await git(dir, "add", "-A");
		expect(await indexBehind(real, dir)).toBeUndefined();
	});
});
