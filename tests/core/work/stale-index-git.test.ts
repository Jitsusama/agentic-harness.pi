/**
 * A sparse tree whose branch moved under its index, against git
 * itself: what is brought up, what is refused, and what is let by.
 */

import { execFile, execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { broughtUp, commandsIn, refusal } from "../../support/index-found.ts";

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

/** Whether this git can move a repository's refs into a reftable (2.46 on). */
const MIGRATES = (() => {
	const [major = 0, minor = 0] = (
		/(\d+)\.(\d+)/.exec(
			execFileSync("git", ["version"], { encoding: "utf8" }),
		) ?? []
	)
		.slice(1)
		.map(Number);
	return major > 2 || (major === 2 && minor >= 46);
})();

/** How a repository keeps its refs: as files, or in a reftable where this git has one. */
const REF_STORES = MIGRATES ? ["files", "reftable"] : ["files"];

describe("a sparse tree whose branch moved under its index", () => {
	let repo: string | undefined;
	afterEach(() => {
		disposeRepo(repo);
		repo = undefined;
	});

	/**
	 * A repo sparse on `in/`, on a branch `topic` cut at the older of
	 * two commits, where the newer changed `out/b.txt` and the last
	 * line of `in/a.txt` and added `in/new.txt`. With `moved`, the
	 * branch stands at the newer and the index at the older, which is
	 * what `git checkout -b NEW START` leaves when a fetch moves START
	 * between its two reads of it (a seat's commit on 7 December undid
	 * 151 files of main so). The tree then holds one edit, unstaged:
	 * `apart` from what the newer changed, in `in/mine.txt`; `meeting`
	 * it in another line of `in/a.txt`; or `clashing` in the same line.
	 */
	async function sparse(
		moved: boolean,
		edit: "apart" | "meeting" | "clashing" = "apart",
	): Promise<string> {
		const dir = await freshRepo("stale-index");
		repo = dir;
		mkdirSync(join(dir, "in"));
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nthree\n");
		writeFileSync(join(dir, "in", "mine.txt"), "mine\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nTHREE\n");
		writeFileSync(join(dir, "in", "new.txt"), "new\n");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		await git(dir, "add", "-A");
		await git(dir, "commit", "-q", "-m", "newer");
		const newer = await git(dir, "rev-parse", "HEAD");
		await git(dir, "sparse-checkout", "set", "--cone", "in");
		await git(dir, "checkout", "-q", "-b", "topic", moved ? older : newer);
		if (moved) await git(dir, "update-ref", "refs/heads/topic", newer);
		const last = moved ? "three" : "THREE";
		if (edit === "apart") {
			writeFileSync(join(dir, "in", "mine.txt"), "mine, edited\n");
		} else if (edit === "meeting") {
			writeFileSync(join(dir, "in", "a.txt"), `mine\ntwo\n${last}\n`);
		} else {
			writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nMINE\n");
		}
		return dir;
	}

	/** A day long past, for a file written at another time than its index entry. */
	const LONG_AGO = new Date("2020-01-01T00:00:00Z");

	/**
	 * Walks the way out a refusal names, and answers how its last step
	 * ended. The file the edit was taken out of is given another time
	 * than the index has for it, as it has whenever the walk isn't
	 * made within the second the tree was checked out in.
	 */
	async function walk(dir: string, said: string) {
		const patch = join(dir, "..", `${Date.now()}-mine.patch`);
		const [save, takeOut, lookAgain, bringUp, putBack] = commandsIn(said).map(
			(command) => command.replace("PATCH", patch).split(" ").slice(1),
		);
		if (!(save && takeOut && lookAgain && bringUp && putBack)) {
			throw new Error(`five commands were looked for in: ${said}`);
		}
		const saved = await real("git", ["-C", dir, ...save.slice(0, -2)]);
		writeFileSync(patch, saved.stdout);
		await git(dir, ...takeOut);
		utimesSync(join(dir, "in", "a.txt"), LONG_AGO, LONG_AGO);
		await git(dir, ...lookAgain);
		await git(dir, ...bringUp);
		const put = await real("git", ["-C", dir, ...putBack]);
		rmSync(patch, { force: true });
		return put;
	}

	it("brings the index up to the branch, keeping the tree's edit and writing no file the tree doesn't hold", async () => {
		const dir = await sparse(true);

		const said = broughtUp(await indexBehind(real, dir));

		expect(said).toContain("stood 1 commit behind its branch");
		expect(said).toContain(
			'1 file this sparse tree doesn\'t hold ("out/b.txt")',
		);
		expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
			"one\ntwo\nTHREE\n",
		);
		expect(readFileSync(join(dir, "in", "new.txt"), "utf8")).toBe("new\n");
		expect(readFileSync(join(dir, "in", "mine.txt"), "utf8")).toBe(
			"mine, edited\n",
		);
		expect(readdirSync(dir)).not.toContain("out");
		expect(await git(dir, "status", "--porcelain")).toBe("M in/mine.txt");
		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	// A file written again with the words it had, by an editor or a
	// formatter, has another time than the index holds for it, and git
	// takes that for an edit until it is told to look again.
	it("brings it up where a file the branch changed was only touched, its words the same", async () => {
		const dir = await sparse(true);
		utimesSync(join(dir, "in", "a.txt"), LONG_AGO, LONG_AGO);

		broughtUp(await indexBehind(real, dir));

		expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
			"one\ntwo\nTHREE\n",
		);
		expect(await git(dir, "status", "--porcelain")).toBe("M in/mine.txt");
	});

	it("does the same asked from a folder below the tree's top", async () => {
		const dir = await sparse(true);

		expect(broughtUp(await indexBehind(real, join(dir, "in")))).toContain(
			'("out/b.txt")',
		);
		expect(await git(dir, "status", "--porcelain")).toBe("M in/mine.txt");
	});

	it("says nothing where the index is as the branch has it, the tree's edit staged or not", async () => {
		const dir = await sparse(false);

		expect(await indexBehind(real, dir)).toBeUndefined();
		await git(dir, "add", "-A");
		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	// The way out first named, a hard reset and the tree's own files put
	// back, undid the branch's lines in any file both had changed; the
	// second, a patch of what was unstaged and a hard reset, dropped
	// what was staged and is refused by the package's own guard.
	it("changes nothing where the edit is to a file the branch changed too, and its way out keeps both", async () => {
		const dir = await sparse(true, "meeting");
		const before = await git(dir, "status", "--porcelain");

		const said = refusal(await indexBehind(real, dir));

		expect(said).toContain("It stands 1 commit behind its branch");
		expect(said).toContain("Nothing was changed, staged or committed.");
		expect(await git(dir, "status", "--porcelain")).toBe(before);
		expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
			"mine\ntwo\nthree\n",
		);

		expect(await walk(dir, said)).toMatchObject({ code: 0 });

		expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
			"mine\ntwo\nTHREE\n",
		);
		expect(await indexBehind(real, dir)).toBeUndefined();
		expect(await git(dir, "diff", "--cached", "--name-only", "HEAD")).toBe(
			"in/a.txt",
		);
	});

	it("marks the place where the edit and the branch changed the same line, by the way out it names", async () => {
		const dir = await sparse(true, "clashing");

		const put = await walk(dir, refusal(await indexBehind(real, dir)));

		expect(put.code, "the last step says it left a place to mend").not.toBe(0);
		const left = readFileSync(join(dir, "in", "a.txt"), "utf8");
		expect(left).toContain("<<<<<<<");
		expect(left).toContain("MINE");
		expect(left).toContain("THREE");
	});

	it("refuses, changing nothing, where the tree's edit was staged by hand, since no commit's tree is the index then", async () => {
		const dir = await sparse(true);
		await git(dir, "add", "-A");
		const before = await git(dir, "status", "--porcelain");

		const said = refusal(await indexBehind(real, dir));

		expect(said).toContain('("out/b.txt")');
		expect(said).toContain("It is the tree of none of the last 5000 commits");
		expect(await git(dir, "status", "--porcelain")).toBe(before);
	});

	it("is not turned off by a tag named as what a merge or a pick leaves standing", async () => {
		const dir = await sparse(true);
		await git(dir, "tag", "MERGE_HEAD");
		await git(dir, "tag", "CHERRY_PICK_HEAD");

		expect(broughtUp(await indexBehind(real, dir))).toContain('("out/b.txt")');
	});

	it("says nothing before a first commit, by git's own word", async () => {
		const dir = mkdtempSync(join(tmpdir(), "unborn-"));
		repo = dir;
		await git(dir, "init", "-q");
		writeFileSync(join(dir, "a.txt"), "one\n");
		await git(dir, "add", "-A");

		expect(await indexBehind(real, dir)).toBeUndefined();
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

	/** That the commit under way staged a file the tree doesn't hold. */
	async function stagedOutside(dir: string): Promise<void> {
		expect(
			await git(dir, "diff", "--cached", "--name-only", "HEAD"),
			"it staged the file outside the cone",
		).toContain("out/b.txt");
		expect(
			await git(dir, "ls-files", "-t", "--", "out/b.txt"),
			"which the tree doesn't hold",
		).toBe("S out/b.txt");
	}

	it("lets by a merge stopped at a conflict, which brings in a file the tree doesn't hold, asked from below the top too", async () => {
		const dir = await beside(true);
		await real("git", ["-C", dir, "merge", "other"]);

		await stagedOutside(dir);
		expect(await indexBehind(real, dir)).toBeUndefined();
		expect(await indexBehind(real, join(dir, "in"))).toBeUndefined();
	});

	it("lets by a squash merge, which stages such a file and leaves no merge standing", async () => {
		const dir = await beside(false);
		await git(dir, "merge", "-q", "--squash", "other");

		await stagedOutside(dir);
		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	it.each(REF_STORES)(
		"lets by a pick stopped at a conflict, where refs are kept as %s",
		async (store) => {
			const dir = await beside(true);
			if (store === "reftable") {
				await git(dir, "refs", "migrate", "--ref-format=reftable");
			}
			await real("git", ["-C", dir, "cherry-pick", "other"]);

			await stagedOutside(dir);
			expect(await indexBehind(real, dir)).toBeUndefined();
		},
	);

	it.each(REF_STORES)(
		"lets by a revert stopped at a conflict, where refs are kept as %s",
		async (store) => {
			const dir = await beside(false);
			// `topic` takes the other branch's commit, then changes its
			// own line again, so undoing that commit meets the later line.
			await git(dir, "sparse-checkout", "disable");
			await git(dir, "checkout", "-q", "other");
			writeFileSync(join(dir, "in", "a.txt"), "theirs\n");
			writeFileSync(join(dir, "out", "b.txt"), "three\n");
			await git(dir, "commit", "-q", "-am", "theirs again");
			writeFileSync(join(dir, "in", "a.txt"), "later\n");
			await git(dir, "commit", "-q", "-am", "later");
			await git(dir, "sparse-checkout", "set", "--cone", "in");
			if (store === "reftable") {
				await git(dir, "refs", "migrate", "--ref-format=reftable");
			}
			await real("git", ["-C", dir, "revert", "--no-edit", "HEAD~1"]);

			await stagedOutside(dir);
			expect(await indexBehind(real, dir)).toBeUndefined();
		},
	);
});
