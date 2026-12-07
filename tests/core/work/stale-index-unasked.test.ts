/**
 * What the look before a bringing up can't learn by asking git for a
 * path by its name, each against git itself: a file only meant to be
 * added, a name that isn't text, a submodule a setting hides, and
 * the entries the branch never changed.
 */

import { execFile } from "node:child_process";
import {
	appendFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { errnoOf } from "../../../lib/internal/files/errno.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { broughtUp, refusal } from "../../support/index-found.ts";

const execFileAsync = promisify(execFile);

/** Real exec, since the point is what git itself does. */
const real: Exec = async (command, args) => {
	try {
		const { stdout, stderr } = await execFileAsync(command, [...args]);
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = typeof error === "object" && error !== null ? error : {};
		const text = (key: string) => {
			const value: unknown = Reflect.get(failed, key);
			return typeof value === "string" ? value : "";
		};
		const code: unknown = Reflect.get(failed, "code");
		return {
			code: typeof code === "number" ? code : 1,
			stdout: text("stdout"),
			stderr: text("stderr"),
		};
	}
};

/** `caf` and a byte that is no text, as Latin-1 writes an e acute. */
const oddName = (dir: string, folder = "in") =>
	Buffer.concat([
		Buffer.from(join(dir, folder, "caf")),
		Buffer.from([0xe9]),
		Buffer.from(".txt"),
	]);

describe("what the look before a bringing up can't ask git for by name", () => {
	let repo: string | undefined;
	const asides: string[] = [];
	afterEach(() => {
		vi.unstubAllEnvs();
		disposeRepo(repo);
		repo = undefined;
		for (const aside of asides.splice(0)) {
			rmSync(aside, { recursive: true, force: true });
		}
	});

	/** Write the file whose name isn't text, or skip where none can be. */
	function writeOdd(
		dir: string,
		words: string,
		skip: (note: string) => void,
		folder = "in",
	): void {
		try {
			writeFileSync(oddName(dir, folder), words);
		} catch (error) {
			if (errnoOf(error) !== "EILSEQ") throw error;
			skip("this file system takes no name that isn't text");
		}
	}

	/** A folder outside every tree, for a link to lead to. */
	function elsewhere(): string {
		const aside = mkdtempSync(join(tmpdir(), "stale-index-unasked-"));
		asides.push(aside);
		return aside;
	}

	/**
	 * A repo sparse on `in/` whose index stands one commit behind its
	 * branch `topic`. The newer commit changed `out/b.txt`, added
	 * `in/new.txt` and an empty `in/blank.txt`, and made the folder
	 * `in/nest` a file; it left
	 * `in/kept/z.txt` as it was. With `odd`, the test's own skip, it
	 * added a file whose name isn't text as well, or the test is
	 * skipped where no file system takes one; with `module`, the older has a
	 * submodule at that path, not filled, which the newer moved on, or
	 * made a file where it `became` one; with `oddOut`, a skip as
	 * `odd`, the older has a file whose name isn't text outside the
	 * sparse tree, which the newer changed.
	 */
	async function behind(
		holds: {
			odd?: (note: string) => void;
			module?: string;
			became?: "file";
			oddOut?: (note: string) => void;
		} = {},
	): Promise<string> {
		const dir = await freshRepo("stale-index-unasked");
		repo = dir;
		mkdirSync(join(dir, "in", "kept"), { recursive: true });
		mkdirSync(join(dir, "in", "nest", "deep"), { recursive: true });
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "kept", "z.txt"), "kept\n");
		writeFileSync(join(dir, "in", "nest", "deep", "n.txt"), "nested\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		if (holds.oddOut) writeOdd(dir, "one\n", holds.oddOut, "out");
		await git(dir, "add", "-A");
		const entry = (commit: string) =>
			git(
				dir,
				"update-index",
				"--add",
				"--cacheinfo",
				`160000,${commit.repeat(40)},${holds.module}`,
			);
		if (holds.module) await entry("1");
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		writeFileSync(join(dir, "in", "new.txt"), "the branch's\n");
		writeFileSync(join(dir, "in", "blank.txt"), "");
		rmSync(join(dir, "in", "nest"), { recursive: true });
		writeFileSync(join(dir, "in", "nest"), "a file now\n");
		if (holds.odd) writeOdd(dir, "the branch's\n", holds.odd);
		if (holds.oddOut) writeOdd(dir, "two\n", holds.oddOut, "out");
		if (holds.module && holds.became) {
			writeFileSync(join(dir, holds.module), "a file now\n");
		}
		await git(dir, "add", "-A");
		if (holds.module && !holds.became) await entry("2");
		await git(dir, "commit", "-q", "-m", "newer");
		const newer = await git(dir, "rev-parse", "HEAD");
		await git(dir, "sparse-checkout", "set", "--cone", "in");
		await git(dir, "checkout", "-q", "-b", "topic", older);
		await git(dir, "update-ref", "refs/heads/topic", newer);
		return dir;
	}

	/** Refused before anything was changed: what was said. */
	async function refusedUntouched(dir: string): Promise<string> {
		const before = await git(dir, "status", "--porcelain");
		const said = refusal(await indexBehind(real, dir));
		expect(said).toContain("It wasn't brought up");
		expect(said).toContain("Nothing was changed, staged or committed.");
		expect(await git(dir, "status", "--porcelain")).toBe(before);
		return said;
	}

	// Our own council, tried against git 2.56: git lists a file only
	// meant to be added as one it holds, and where the branch has an
	// empty file of that name it leaves the index as it was at exit
	// 0, with no word, so the next commit would take the branch's
	// file away. One with words in it git refuses to write over.
	it("brings nothing up past a file only meant to be added where the branch has one of that name", async () => {
		const dir = await behind();
		writeFileSync(join(dir, "in", "blank.txt"), "mine\n");
		await git(dir, "add", "-N", "in/blank.txt");

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s is only meant to be added in this index ("in/blank.txt")',
		);
		expect(said).toContain("`git rm --cached --sparse -- FILE`");
		expect(readFileSync(join(dir, "in", "blank.txt"), "utf8")).toBe("mine\n");
	});

	// Our own council, tried against git 2.56: with the skip bit on
	// such an entry git lists it as one the tree doesn't hold, and
	// leaves the index as it was all the same, its file standing or
	// gone. `git rm --cached` refuses such an entry until told
	// `--sparse`.
	it.each([
		["standing", true],
		["gone", false],
	] as const)(
		"brings nothing up past a file only meant to be added that the tree was told to skip, its file %s",
		async (_what, stands) => {
			const dir = await behind();
			const mine = join(dir, "in", "blank.txt");
			writeFileSync(mine, "mine\n");
			await git(dir, "add", "-N", "in/blank.txt");
			await git(dir, "update-index", "--skip-worktree", "in/blank.txt");
			if (!stands) rmSync(mine);

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				'1 file of the branch\'s is only meant to be added in this index ("in/blank.txt")',
			);
			expect(said).toContain("`git rm --cached --sparse -- FILE`");
			expect(existsSync(mine), "the seat's file is as it was left").toBe(
				stands,
			);
			// The way it names, taken: a file still standing is in the
			// way of the branch's own, so it is moved out too.
			expect(said).toContain("move it out of the tree too");
			await git(dir, "rm", "--cached", "--sparse", "--", "in/blank.txt");
			if (stands) rmSync(mine);
			expect(broughtUp(await indexBehind(real, dir))).toContain(
				"brought up to the branch",
			);
			expect(await git(dir, "diff", "--cached", "--name-only", "HEAD")).toBe(
				"",
			);
		},
	);

	// Tried against git 2.56: with its file gone git leaves the
	// index as it was too. The refusal names the one way that ends
	// it, and no putting back of a file the seat took away.
	it("names one way on past a file only meant to be added, since deleted, where the branch has one of that name", async () => {
		const dir = await behind();
		writeFileSync(join(dir, "in", "blank.txt"), "mine\n");
		await git(dir, "add", "-N", "in/blank.txt");
		rmSync(join(dir, "in", "blank.txt"));

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s is only meant to be added in this index ("in/blank.txt")',
		);
		expect(said).not.toContain("git checkout-index");
	});

	// Tried against git 2.56: it says the path is "already present;
	// will not overwrite with sparse update", exits 0, and the seat's
	// file holds the branch's words. Asked for under the name as text
	// reads it, nothing stands there.
	it("writes over no file whose name isn't text, which the branch adds", async ({
		skip,
	}) => {
		const dir = await behind({ odd: skip });
		writeFileSync(oddName(dir), "mine\n");

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			"1 file the branch changed has a name that isn't text",
		);
		expect(said).toContain("Cut a fresh tree at the branch");
		expect(readFileSync(oddName(dir), "utf8")).toBe("mine\n");
	});

	// Our own council: a record whose commit failed after its staging
	// is asked again with the name staged, and its index is behind
	// nothing. Asked for by a pattern, git lists the name as held.
	it("lets by a staged file whose name isn't text in a tree whose index isn't behind", async ({
		skip,
	}) => {
		const dir = await behind();
		await git(dir, "reset", "-q", "--hard");
		writeOdd(dir, "mine\n", skip);
		await git(dir, "add", "-A");

		expect(await indexBehind(real, dir)).toBeUndefined();
	});

	// Asked for by its name as text reads it, git lists nothing for
	// a name that isn't text; asked for by a pattern, it lists the
	// file the sparse tree skips, which is then counted.
	it("counts a file whose name isn't text that the sparse tree skips", async ({
		skip,
	}) => {
		const dir = await behind({ oddOut: skip });

		const said = await refusedUntouched(dir);

		expect(said).toContain("changes 2 files this sparse tree doesn't hold");
	});

	// Tried against git 2.56: told by the environment to read every
	// path as a name, git lists nothing for a pattern, at exit 0.
	it("counts it where the environment has git read every path as a name", async ({
		skip,
	}) => {
		const dir = await behind({ oddOut: skip });
		vi.stubEnv("GIT_LITERAL_PATHSPECS", "1");

		const said = await refusedUntouched(dir);

		expect(said).toContain("changes 2 files this sparse tree doesn't hold");
	});

	// A setting names what differs from the folder git is asked in,
	// and nothing above it, so nothing the sparse tree skips.
	it("reads what differs from the tree's top where a setting names it from the folder asked in", async () => {
		const dir = await behind();
		await git(dir, "config", "diff.relative", "true");

		const found = await indexBehind(real, join(dir, "in"));

		expect(broughtUp(found)).toContain("brought up to the branch");
	});

	// Tried against git 2.56: told to assume the entry unchanged,
	// `git diff-files` names it no more, and git still leaves the
	// index as it was at exit 0. A diff against the branch reads
	// such an entry as none, whatever stands at it.
	it("brings nothing up past a file only meant to be added that git was told to assume unchanged", async () => {
		const dir = await behind();
		writeFileSync(join(dir, "in", "blank.txt"), "mine\n");
		await git(dir, "add", "-N", "in/blank.txt");
		await git(dir, "update-index", "--assume-unchanged", "in/blank.txt");

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s is only meant to be added in this index ("in/blank.txt")',
		);
		expect(readFileSync(join(dir, "in", "blank.txt"), "utf8")).toBe("mine\n");
	});

	// Tried against git 2.56: with the entry's file gone a walk of
	// the folder meets nothing of it, and git takes the folder away,
	// leaves the branch's file out of the index and says nothing, at
	// exit 0, so the next commit would take the branch's file away.
	it("takes away no folder the branch made a file while a file only meant to be added, since deleted, is listed below it", async () => {
		const dir = await behind();
		const mine = join(dir, "in", "nest", "deep", "own.txt");
		writeFileSync(mine, "mine\n");
		await git(dir, "add", "-N", "in/nest/deep/own.txt");
		rmSync(mine);

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s has an entry of this index below its name ("in/nest")',
		);
		expect(said).toContain("`git rm --cached --sparse -- FILE`");
		expect(said).toContain("One only meant to be added there");
		expect(readFileSync(join(dir, "in", "nest", "deep", "n.txt"), "utf8")).toBe(
			"nested\n",
		);
		// The way it names, taken.
		await git(dir, "rm", "--cached", "--sparse", "--", "in/nest/deep/own.txt");
		expect(broughtUp(await indexBehind(real, dir))).toContain(
			"brought up to the branch",
		);
		expect(readFileSync(join(dir, "in", "nest"), "utf8")).toBe("a file now\n");
	});

	// Our own council, tried against git 2.56: what git does with
	// such an entry doesn't turn on what stands. With the folder
	// moved out, as the refusal above once told a seat to, it still
	// leaves the branch's file out of the index at exit 0.
	it("leaves out no file the branch made of a folder, since gone, while a file only meant to be added is listed below it", async () => {
		const dir = await behind();
		writeFileSync(join(dir, "in", "nest", "deep", "own.txt"), "mine\n");
		await git(dir, "add", "-N", "in/nest/deep/own.txt");
		rmSync(join(dir, "in", "nest"), { recursive: true });

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s has an entry of this index below its name ("in/nest")',
		);
	});

	// Tried against git 2.56: with the skip bit on such an entry git
	// lists it as one the tree doesn't hold, and does the same.
	it("takes away no folder the branch made a file while a file only meant to be added that the tree was told to skip is listed below it", async () => {
		const dir = await behind();
		const mine = join(dir, "in", "nest", "deep", "own.txt");
		writeFileSync(mine, "mine\n");
		await git(dir, "add", "-N", "in/nest/deep/own.txt");
		await git(dir, "update-index", "--skip-worktree", "in/nest/deep/own.txt");
		rmSync(mine);

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 file of the branch\'s has an entry of this index below its name ("in/nest")',
		);
		expect(readFileSync(join(dir, "in", "nest", "deep", "n.txt"), "utf8")).toBe(
			"nested\n",
		);
	});

	// Tried against git 2.56: at a submodule's entry git looks at
	// nothing. It keeps a folder standing there with all in it, and
	// makes an empty one where none stands.
	it("leaves to git a submodule the branch moved on whose folder stands, which git keeps with all in it", async () => {
		const dir = await behind({ module: "in/mod" });
		const mine = join(dir, "in", "mod", "w.txt");
		writeFileSync(mine, "mine\n");

		const found = await indexBehind(real, dir);

		expect(broughtUp(found)).toContain("brought up to the branch");
		expect(readFileSync(mine, "utf8")).toBe("mine\n");
		expect(await git(dir, "ls-files", "-s", "--", "in/mod")).toContain(
			"2".repeat(40),
		);
	});

	// Our own council, tried against git 2.56: where the branch made
	// the submodule a file or a link, git takes a folder standing at
	// it away with all in it, exit 0, no word.
	it("takes away no folder standing at a submodule the branch made a file", async () => {
		const dir = await behind({ module: "in/mod", became: "file" });
		const mine = join(dir, "in", "mod", "w.txt");
		mkdirSync(join(dir, "in", "mod"), { recursive: true });
		writeFileSync(mine, "mine\n");

		const said = await refusedUntouched(dir);

		expect(said).toContain('has a folder standing in its place ("in/mod")');
		expect(readFileSync(mine, "utf8")).toBe("mine\n");
	});

	// Tried against git 2.56: git brings nothing up inside a
	// submodule checked out here, and the record's own staging then
	// puts its entry back to the commit it stands at, which undoes
	// what the branch did.
	it("brings nothing up past a submodule checked out here, which a record would stage back", async () => {
		const dir = await behind({ module: "in/mod" });
		await git(join(dir, "in", "mod"), "init", "-q");

		const said = await refusedUntouched(dir);

		expect(said).toContain(
			'1 submodule the branch moved on is checked out here ("in/mod")',
		);
	});

	it("leaves to git a submodule the branch moved on whose folder is gone, where git makes an empty one", async () => {
		const dir = await behind({ module: "in/mod" });
		rmdirSync(join(dir, "in", "mod"));

		const found = await indexBehind(real, dir);

		expect(broughtUp(found)).toContain("brought up to the branch");
		expect(readdirSync(join(dir, "in", "mod"))).toEqual([]);
	});

	// Tried against git 2.56: it says the entry is "not uptodate.
	// Cannot merge." and changes nothing.
	it("leaves to git a file standing where the folder above a submodule was, which git refuses", async () => {
		const dir = await behind({ module: "in/sub/mod" });
		const mine = join(dir, "in", "sub");
		rmSync(mine, { recursive: true });
		writeFileSync(mine, "mine\n");
		const before = await git(dir, "status", "--porcelain");

		const said = refusal(await indexBehind(real, dir));

		expect(said).toContain(
			"Git wouldn't bring it up as it stands (error: Entry 'in/sub/mod' not uptodate. Cannot merge.)",
		);
		expect(readFileSync(mine, "utf8")).toBe("mine\n");
		expect(await git(dir, "status", "--porcelain")).toBe(before);
	});

	// Tried against git 2.56: it takes a link standing at a
	// submodule's entry away for a folder, exit 0, no word. A
	// `git status` won't run past such a link, so the index is
	// read for what was left as it was.
	it("takes away no link standing at a submodule the branch moved on", async () => {
		const dir = await behind({ module: "in/mod" });
		const mine = join(dir, "in", "mod");
		rmdirSync(mine);
		symlinkSync(elsewhere(), mine);

		const said = refusal(await indexBehind(real, dir));

		expect(said).toContain("It wasn't brought up");
		expect(said).toContain('one of its own ("in/mod")');
		expect(await git(dir, "ls-files", "-s", "--", "in/mod")).toContain(
			"1".repeat(40),
		);
		expect(lstatSync(mine).isSymbolicLink(), "the link still stands").toEqual(
			true,
		);
	});

	// A submodule's own `ignore = all` hides it from a diff as the
	// setting does (tried against git 2.56).
	it("takes away no file standing at a submodule the branch moved on, where its own setting hides it from a diff", async () => {
		const dir = await behind({ module: "in/mod" });
		writeFileSync(
			join(dir, ".gitmodules"),
			'[submodule "m"]\n\tpath = in/mod\n\turl = ./nowhere\n\tignore = all\n',
		);
		rmdirSync(join(dir, "in", "mod"));
		writeFileSync(join(dir, "in", "mod"), "mine\n");

		const said = await refusedUntouched(dir);

		expect(said).toContain('one of its own ("in/mod")');
		expect(readFileSync(join(dir, "in", "mod"), "utf8")).toBe("mine\n");
	});

	// Tried against git 2.56: under `diff.ignoreSubmodules=all` a
	// diff leaves out a submodule the branch moved on, and git takes
	// a file standing at it away for a folder, exit 0, no word.
	it("takes away no file standing at a submodule the branch moved on, where a setting hides those from a diff", async () => {
		const dir = await behind({ module: "in/mod" });
		await git(dir, "config", "diff.ignoreSubmodules", "all");
		rmdirSync(join(dir, "in", "mod"));
		writeFileSync(join(dir, "in", "mod"), "mine\n");

		const said = await refusedUntouched(dir);

		expect(said).toContain('one of its own ("in/mod")');
		expect(readFileSync(join(dir, "in", "mod"), "utf8")).toBe("mine\n");
	});

	// The look asks only about what the branch changed. Tried against
	// git 2.56: a skip bit set by hand on a file the branch left alone
	// is cleared and a link above it kept, at exit 0, and git writes
	// nothing there. Where the branch adds no empty file it says the
	// path is "already present; will not overwrite with sparse
	// update", and the record stops to say so; where it adds one, as
	// here, it says nothing (five tries of each, each alike).
	it("leaves to git a link above a file the branch left alone whose skip bit was set by hand, which git keeps", async () => {
		const dir = await behind();
		const aside = elsewhere();
		await git(dir, "update-index", "--skip-worktree", "in/kept/z.txt");
		rmSync(join(dir, "in", "kept"), { recursive: true });
		symlinkSync(aside, join(dir, "in", "kept"));

		const found = await indexBehind(real, dir);

		expect(broughtUp(found)).toContain("brought up to the branch");
		expect(
			lstatSync(join(dir, "in", "kept")).isSymbolicLink(),
			"the link still stands",
		).toEqual(true);
		expect(readdirSync(aside)).toEqual([]);
	});

	// Git lists a file it was told to assume unchanged as any it
	// holds, and looks at it all the same before it takes it away.
	it("leaves to git an edit to a file it was told to assume unchanged, which git refuses", async () => {
		const dir = await behind();
		const edited = join(dir, "in", "nest", "deep", "n.txt");
		await git(dir, "update-index", "--assume-unchanged", "in/nest/deep/n.txt");
		appendFileSync(edited, "mine\n");

		const said = refusal(await indexBehind(real, dir));

		expect(said).toContain(
			"Git wouldn't bring it up as it stands (error: Entry 'in/nest/deep/n.txt' not uptodate. Cannot merge.)",
		);
		expect(readFileSync(edited, "utf8")).toBe("nested\nmine\n");
	});

	// A walk that followed the link would find an empty folder, and
	// git takes the folder the link is in away with it.
	it("takes away no folder the branch made a file while a link of the seat's stands in it", async () => {
		const dir = await behind();
		const mine = join(dir, "in", "nest", "deep", "mine");
		symlinkSync(elsewhere(), mine);

		const said = await refusedUntouched(dir);

		expect(said).toContain('one of its own ("in/nest")');
		expect(lstatSync(mine).isSymbolicLink(), "the link still stands").toEqual(
			true,
		);
	});
});
