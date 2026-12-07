/**
 * A sparse tree whose branch moved under its index, against git
 * itself: what is brought up, what is refused, and what is let by.
 *
 * Long because every case stands on one fixture, a repository of two
 * commits built to hold each shape the look meets, and each claim
 * about what git keeps or takes away is pinned here against git.
 */

import { execFile, execFileSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	symlinkSync,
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
	 * line of `in/a.txt`, added `in/new.txt` and `in/deep/x.txt`,
	 * took `in/dropped.txt` away, made the file `in/turned` a
	 * folder, made the link `in/alias` a folder too, made the folder
	 * `in/nest` a file, and moved `in/was.txt` to `in/now.txt`, its
	 * words as they were. With `moved`, the
	 * branch stands at the newer and the index at the older, which is
	 * what `git checkout -b NEW START` leaves when a fetch moves START
	 * between its two reads of it (a seat's commit on 7 December undid
	 * 151 files of main so). The tree then holds one edit, unstaged:
	 * `apart` from what the newer changed, in `in/mine.txt`; `meeting`
	 * it in another line of `in/a.txt`; or `clashing` in the same line.
	 * With `submodule`, the older commit has one there, not filled:
	 * at `in/sub`, which the newer made a folder, or at `in/nest/sub`.
	 */
	async function sparse(
		moved: boolean,
		edit: "apart" | "meeting" | "clashing" = "apart",
		submodule?: "in/sub" | "in/nest/sub",
	): Promise<string> {
		const dir = await freshRepo("stale-index");
		repo = dir;
		mkdirSync(join(dir, "in"));
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nthree\n");
		writeFileSync(join(dir, "in", "mine.txt"), "mine\n");
		writeFileSync(join(dir, "in", "dropped.txt"), "dropped\n");
		writeFileSync(join(dir, "in", "turned"), "a file\n");
		writeFileSync(join(dir, "in", "was.txt"), "moved as it was\n");
		// A link to a folder, with a file in it of the name the branch
		// has under the folder it made of the link.
		mkdirSync(join(dir, "in", "kept"));
		writeFileSync(join(dir, "in", "kept", "z.txt"), "kept\n");
		symlinkSync("kept", join(dir, "in", "alias"));
		mkdirSync(join(dir, "in", "gen"));
		writeFileSync(join(dir, "in", "gen", "f.txt"), "one\n");
		mkdirSync(join(dir, "in", "nest", "deep"), { recursive: true });
		writeFileSync(join(dir, "in", "nest", "deep", "n.txt"), "nested\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		if (submodule !== undefined) {
			mkdirSync(join(dir, submodule));
			await git(
				dir,
				"update-index",
				"--add",
				"--cacheinfo",
				`160000,${"1".repeat(40)},${submodule}`,
			);
		}
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "in", "a.txt"), "one\ntwo\nTHREE\n");
		writeFileSync(join(dir, "in", "new.txt"), "new\n");
		mkdirSync(join(dir, "in", "deep"));
		writeFileSync(join(dir, "in", "deep", "x.txt"), "deep\n");
		rmSync(join(dir, "in", "dropped.txt"));
		rmSync(join(dir, "in", "turned"));
		mkdirSync(join(dir, "in", "turned"));
		writeFileSync(join(dir, "in", "turned", "y.txt"), "a folder\n");
		renameSync(join(dir, "in", "was.txt"), join(dir, "in", "now.txt"));
		rmSync(join(dir, "in", "alias"));
		mkdirSync(join(dir, "in", "alias"));
		writeFileSync(join(dir, "in", "alias", "z.txt"), "under it\n");
		if (submodule !== undefined) {
			await git(dir, "rm", "-q", "--cached", submodule);
		}
		if (submodule === "in/sub") {
			writeFileSync(join(dir, "in", "sub", "a.c"), "the branch's\n");
		}
		rmSync(join(dir, "in", "nest"), { recursive: true });
		writeFileSync(join(dir, "in", "nest"), "a file now\n");
		writeFileSync(join(dir, "in", "gen", "f.txt"), "two\n");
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
		expect(
			readFileSync(join(dir, "in", "turned", "y.txt"), "utf8"),
			"a file the tree holds, which the branch made a folder, is in nobody's way",
		).toBe("a folder\n");
		expect(readFileSync(join(dir, "in", "mine.txt"), "utf8")).toBe(
			"mine, edited\n",
		);
		expect(readFileSync(join(dir, "in", "now.txt"), "utf8")).toBe(
			"moved as it was\n",
		);
		expect(existsSync(join(dir, "in", "was.txt"))).toEqual(false);
		expect(
			readFileSync(join(dir, "in", "alias", "z.txt"), "utf8"),
			"a link the tree holds, which the branch made a folder, is git's to change",
		).toBe("under it\n");
		expect(
			readFileSync(join(dir, "in", "kept", "z.txt"), "utf8"),
			"what the link pointed at is as it was",
		).toBe("kept\n");
		expect(
			readFileSync(join(dir, "in", "nest"), "utf8"),
			"a folder of files the tree holds, which the branch made a file, is git's to change",
		).toBe("a file now\n");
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

	// Our own council, 7 December: git's read-tree takes a file that is
	// gone for one up to date and writes the branch's over it, and writes
	// over an untracked file where the branch adds one, exiting 0 each
	// time. Tried against git 2.56: the deletion was undone and the
	// untracked file's words were gone, under "every edit was kept".
	describe("where bringing it up would write over what stands here, or put back what is gone", () => {
		/** Refused with nothing changed: what was said. */
		async function refusedUntouched(dir: string): Promise<string> {
			const before = await git(dir, "status", "--porcelain");
			const said = refusal(await indexBehind(real, dir));
			expect(said).toContain("It stands 1 commit behind its branch");
			expect(said).toContain("It wasn't brought up");
			expect(said).toContain("Nothing was changed, staged or committed.");
			expect(await git(dir, "status", "--porcelain")).toBe(before);
			return said;
		}

		it("puts no file back that the tree took away and the branch changed, and its way out brings it up", async () => {
			const dir = await sparse(true);
			rmSync(join(dir, "in", "a.txt"));

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'1 file the branch changed is gone from this tree ("in/a.txt") and would have come back',
			);
			expect(existsSync(join(dir, "in", "a.txt"))).toEqual(false);
			const [putBack, ...others] = commandsIn(said);
			expect(putBack).toBe("git checkout-index -- FILE");
			expect(others).toEqual([]);
			await git(dir, "checkout-index", "--", "in/a.txt");
			broughtUp(await indexBehind(real, dir));
			expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
				"one\ntwo\nTHREE\n",
			);
		});

		it.each([
			{ how: "untracked", ignored: false },
			{ how: "ignored", ignored: true },
		])(
			"writes over no $how file that stands where the branch adds one",
			async ({ ignored }) => {
				const dir = await sparse(true);
				if (ignored) {
					appendFileSync(join(dir, ".git", "info", "exclude"), "in/new.txt\n");
				}
				writeFileSync(join(dir, "in", "new.txt"), "mine\n");

				const said = await refusedUntouched(dir);

				expect(said).toContain(
					'1 file stands here where the branch has one of its own ("in/new.txt") and would have been written over',
				);
				expect(readFileSync(join(dir, "in", "new.txt"), "utf8")).toBe("mine\n");
				expect(commandsIn(said)).toEqual([]);
			},
		);

		it("writes over no folder that stands where the branch adds a file", async () => {
			const dir = await sparse(true);
			mkdirSync(join(dir, "in", "new.txt"));
			writeFileSync(join(dir, "in", "new.txt", "mine.txt"), "mine\n");

			expect(await refusedUntouched(dir)).toContain('("in/new.txt")');
			expect(readFileSync(join(dir, "in", "new.txt", "mine.txt"), "utf8")).toBe(
				"mine\n",
			);
		});

		it("puts no file back where a folder now stands in the place of one the branch changed", async () => {
			const dir = await sparse(true);
			rmSync(join(dir, "in", "a.txt"));
			mkdirSync(join(dir, "in", "a.txt"));

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'1 file the branch changed has a folder standing in its place ("in/a.txt"), which git brings nothing up over.',
			);
			expect(said).not.toContain("gone from this tree");
			expect(commandsIn(said)).toEqual(["git checkout-index -- FILE"]);
			expect(said).toContain(
				"once a folder standing in its place is moved out of the tree",
			);
			rmSync(join(dir, "in", "a.txt"), { recursive: true });
			await git(dir, "checkout-index", "--", "in/a.txt");
			broughtUp(await indexBehind(real, dir));
			expect(readFileSync(join(dir, "in", "a.txt"), "utf8")).toBe(
				"one\ntwo\nTHREE\n",
			);
		});

		// Tried against git 2.56: it won't take the folder away ("would
		// lose untracked files in it"), and names no way to go on.
		it("says the same of a folder in the place of a file the branch took away", async () => {
			const dir = await sparse(true);
			rmSync(join(dir, "in", "dropped.txt"));
			mkdirSync(join(dir, "in", "dropped.txt"));
			writeFileSync(join(dir, "in", "dropped.txt", "note"), "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'has a folder standing in its place ("in/dropped.txt")',
			);
			rmSync(join(dir, "in", "dropped.txt"), { recursive: true });
			broughtUp(await indexBehind(real, dir));
			expect(existsSync(join(dir, "in", "dropped.txt"))).toEqual(false);
		});

		// Git names one side of a file it reads as moved, the index's,
		// unless told to read no moves: the name the branch moved it to
		// is the one it writes. Our own council found the look blind to
		// it; tried against git 2.56, the file there was written over.
		it("writes over no file that stands at the name the branch moved one to", async () => {
			const dir = await sparse(true);
			writeFileSync(join(dir, "in", "now.txt"), "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'1 file stands here where the branch has one of its own ("in/now.txt") and would have been written over',
			);
			expect(readFileSync(join(dir, "in", "now.txt"), "utf8")).toBe("mine\n");
			expect(readFileSync(join(dir, "in", "was.txt"), "utf8")).toBe(
				"moved as it was\n",
			);
		});

		/** A folder outside every tree, for a link to lead to. */
		function elsewhere(): string {
			return mkdtempSync(join(tmpdir(), "stale-index-elsewhere-"));
		}

		// A look at a path follows a link above it, and git doesn't: it
		// takes the link away to make the folder. Tried against git
		// 2.56, which exits 0 from both.
		// Tried against git 2.56 under a sparse checkout: it says the
		// folder "would lose untracked files in it", exits 0 and takes
		// the folder away, the file with it. One git ignores goes with
		// no word at all.
		it.each(["mine.txt", "mine.log"])(
			"takes away no folder the branch made a file while %s of the seat's stands in it",
			async (name) => {
				const dir = await sparse(true);
				writeFileSync(join(dir, ".git", "info", "exclude"), "*.log\n");
				const mine = join(dir, "in", "nest", "deep", name);
				writeFileSync(mine, "mine\n");

				const said = await refusedUntouched(dir);

				expect(said).toContain('one of its own ("in/nest")');
				expect(readFileSync(mine, "utf8")).toBe("mine\n");
			},
		);

		// Our own council, each tried against git 2.56: git lists a file
		// only meant to be added as one it holds, then keeps the folder
		// and leaves the branch's file out of the index, exit 0, so a
		// commit would take the branch's file away.
		it("brings up no folder the branch made a file while a file only meant to be added stands in it", async () => {
			const dir = await sparse(true);
			const mine = join(dir, "in", "nest", "deep", "mine.txt");
			writeFileSync(mine, "mine\n");
			await git(dir, "add", "-N", "in/nest/deep/mine.txt");

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'has an entry of this index below its name ("in/nest")',
			);
			expect(readFileSync(mine, "utf8")).toBe("mine\n");
		});

		// Git holds no submodule's entry against what stands at it: it
		// warns that it can't take the folder away, exits 0 and takes
		// the folder the entry is in away, the seat's file with it.
		it("takes away no folder the branch made a file while a file stands in it where the tree holds a submodule", async () => {
			const dir = await sparse(true, "apart", "in/nest/sub");
			const mine = join(dir, "in", "nest", "sub");
			rmdirSync(mine);
			writeFileSync(mine, "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain('one of its own ("in/nest/sub")');
			expect(said).toContain(
				'has an entry of this index below its name ("in/nest")',
			);
			// Taking a submodule's entry out leaves an index no commit has.
			expect(said).toContain("cut a fresh tree at the branch");
			expect(readFileSync(mine, "utf8")).toBe("mine\n");
		});

		// And it takes a link there away for the branch's folder, exit 0.
		it("takes away no link standing where the tree holds a submodule, which the branch made a folder", async () => {
			const dir = await sparse(true, "apart", "in/sub");
			const aside = elsewhere();
			try {
				rmdirSync(join(dir, "in", "sub"));
				symlinkSync(aside, join(dir, "in", "sub"));

				// Git's status refuses to read a link there, so none is read.
				const said = refusal(await indexBehind(real, dir));

				expect(said).toContain(
					'1 link stands here on the way to a file the branch changed ("in/sub")',
				);
				expect(said).toContain("Nothing was changed, staged or committed.");
				expect(
					lstatSync(join(dir, "in", "sub")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		it("writes over no file standing where the tree holds a submodule, which the branch made a folder", async () => {
			const dir = await sparse(true, "apart", "in/sub");
			const mine = join(dir, "in", "sub");
			rmdirSync(mine);
			writeFileSync(mine, "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain('one of its own ("in/sub", "in/sub/a.c")');
			expect(readFileSync(mine, "utf8")).toBe("mine\n");
		});

		// Git's to judge, and it refuses: an edit to a file the tree
		// holds is the one thing a folder of held files can still lose.
		it("leaves to git a folder the branch made a file whose held file was edited, which git refuses", async () => {
			const dir = await sparse(true);
			const edited = join(dir, "in", "nest", "deep", "n.txt");
			appendFileSync(edited, "my edit\n");

			const said = refusal(await indexBehind(real, dir));

			expect(said).toContain(
				"Entry 'in/nest/deep/n.txt' not uptodate. Cannot merge.",
			);
			expect(said).toContain("Nothing was changed, staged or committed.");
			expect(readFileSync(edited, "utf8")).toBe("nested\nmy edit\n");
		});

		it("leaves to git a link the tree holds that was pointed elsewhere, which git refuses", async () => {
			const dir = await sparse(true);
			const aside = elsewhere();
			try {
				writeFileSync(join(aside, "z.txt"), "mine\n");
				rmSync(join(dir, "in", "alias"));
				symlinkSync(aside, join(dir, "in", "alias"));

				const said = refusal(await indexBehind(real, dir));

				expect(said).toContain("Entry 'in/alias' not uptodate. Cannot merge.");
				expect(said).toContain("Nothing was changed, staged or committed.");
				expect(
					lstatSync(join(dir, "in", "alias")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
				expect(readFileSync(join(aside, "z.txt"), "utf8")).toBe("mine\n");
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		it.skipIf(process.getuid?.() === 0)(
			"takes away no folder the branch made a file that it can't list the files of",
			async () => {
				const dir = await sparse(true);
				const shut = join(dir, "in", "nest", "deep");
				// Passed through and not listed: the file it holds is seen.
				chmodSync(shut, 0o111);
				try {
					const said = refusal(await indexBehind(real, dir));

					expect(said).toContain('one of its own ("in/nest")');
				} finally {
					chmodSync(shut, 0o755);
				}
			},
		);

		// Tried against git 2.56: a skip bit set by hand on a file the
		// patterns take in is cleared as the index is brought up, and
		// git then takes a link above the file away to write it, exit 0.
		it("takes away no link above a file whose skip bit was set by hand", async () => {
			const dir = await sparse(true);
			const aside = elsewhere();
			try {
				await git(dir, "update-index", "--skip-worktree", "in/gen/f.txt");
				rmSync(join(dir, "in", "gen"), { recursive: true });
				symlinkSync(aside, join(dir, "in", "gen"));

				const said = refusal(await indexBehind(real, dir));

				expect(said).toContain(
					'1 link stands here on the way to a file the branch changed ("in/gen")',
				);
				expect(
					lstatSync(join(dir, "in", "gen")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
				expect(readdirSync(aside)).toEqual([]);
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		// Git's to judge, and it refuses: the link is no file of the
		// index's, so nothing below it is written.
		it("leaves to git a link standing where the tree holds a file, which git refuses", async () => {
			const dir = await sparse(true);
			const aside = elsewhere();
			try {
				writeFileSync(join(aside, "y.txt"), "mine\n");
				rmSync(join(dir, "in", "turned"));
				symlinkSync(aside, join(dir, "in", "turned"));

				const said = refusal(await indexBehind(real, dir));

				expect(said).toContain("Entry 'in/turned' not uptodate. Cannot merge.");
				expect(said).toContain("Nothing was changed, staged or committed.");
				expect(
					lstatSync(join(dir, "in", "turned")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
				expect(readFileSync(join(aside, "y.txt"), "utf8")).toBe("mine\n");
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		it("takes away no link that stands where the branch adds a folder", async () => {
			const dir = await sparse(true);
			const aside = elsewhere();
			try {
				symlinkSync(aside, join(dir, "in", "deep"));

				const said = await refusedUntouched(dir);

				expect(said).toContain(
					'1 link stands here on the way to a file the branch changed ("in/deep") and would have been taken away for a folder of the branch\'s.',
				);
				expect(said).toContain("Move what stands in the way out of the tree");
				expect(
					lstatSync(join(dir, "in", "deep")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
				expect(readdirSync(aside)).toEqual([]);
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		it("takes away no link that stands in the place of a folder the tree holds", async () => {
			const dir = await sparse(true);
			const aside = elsewhere();
			try {
				renameSync(join(dir, "in"), aside);
				symlinkSync(aside, join(dir, "in"));

				const said = await refusedUntouched(dir);

				expect(said).toContain(
					'1 link stands here on the way to a file the branch changed ("in")',
				);
				expect(said).not.toContain("gone from this tree");
				expect(
					lstatSync(join(dir, "in")).isSymbolicLink(),
					"the link still stands",
				).toBe(true);
				expect(readFileSync(join(aside, "a.txt"), "utf8")).toBe(
					"one\ntwo\nthree\n",
				);
			} finally {
				rmSync(aside, { recursive: true, force: true });
			}
		});

		it("writes over no file that stands where the branch adds a folder", async () => {
			const dir = await sparse(true);
			writeFileSync(join(dir, "in", "deep"), "mine\n");

			expect(await refusedUntouched(dir)).toContain('("in/deep/x.txt")');
			expect(readFileSync(join(dir, "in", "deep"), "utf8")).toBe("mine\n");
		});

		it("names both kinds where both stand in the way", async () => {
			const dir = await sparse(true);
			rmSync(join(dir, "in", "a.txt"));
			writeFileSync(join(dir, "in", "new.txt"), "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain('gone from this tree ("in/a.txt")');
			expect(said).toContain('one of its own ("in/new.txt")');
		});
	});

	it("leaves a file the tree took away gone where the branch didn't change it", async () => {
		const dir = await sparse(true);
		rmSync(join(dir, "in", "mine.txt"));

		broughtUp(await indexBehind(real, dir));

		expect(existsSync(join(dir, "in", "mine.txt"))).toEqual(false);
		expect(await git(dir, "status", "--porcelain")).toBe("D in/mine.txt");
	});

	it("brings it up where a file the branch took away is gone from the tree as well", async () => {
		const dir = await sparse(true);
		rmSync(join(dir, "in", "dropped.txt"));

		broughtUp(await indexBehind(real, dir));

		expect(existsSync(join(dir, "in", "dropped.txt"))).toEqual(false);
		expect(await git(dir, "status", "--porcelain")).toBe("M in/mine.txt");
	});

	it("says that a file taken away here, which the branch moved, stands again under its new name", async () => {
		const dir = await sparse(true);
		rmSync(join(dir, "in", "was.txt"));

		expect(broughtUp(await indexBehind(real, dir))).toContain(
			'1 file gone from this tree is gone from the branch as well ("in/was.txt"); where the branch moved one, it stands here again under its new name.',
		);

		expect(readFileSync(join(dir, "in", "now.txt"), "utf8")).toBe(
			"moved as it was\n",
		);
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
