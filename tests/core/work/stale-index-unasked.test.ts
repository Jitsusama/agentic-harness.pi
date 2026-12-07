/**
 * What the look before a bringing up can't learn by asking git for a
 * path by its name, each against git itself: a file only meant to be
 * added, a name that isn't text, a submodule a setting hides, and
 * the entries the branch never changed.
 */

import { execFile } from "node:child_process";
import {
	appendFileSync,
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
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { refusal } from "../../support/index-found.ts";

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

/** `in/caf` and a byte that is no text, as Latin-1 writes an e acute. */
const oddName = (dir: string) =>
	Buffer.concat([
		Buffer.from(join(dir, "in", "caf")),
		Buffer.from([0xe9]),
		Buffer.from(".txt"),
	]);

describe("what the look before a bringing up can't ask git for by name", () => {
	let repo: string | undefined;
	const asides: string[] = [];
	afterEach(() => {
		disposeRepo(repo);
		repo = undefined;
		for (const aside of asides.splice(0)) {
			rmSync(aside, { recursive: true, force: true });
		}
	});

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
	 * `in/kept/z.txt` as it was. With `odd`, it added a file whose
	 * name isn't text as well; with `module`, the older has a
	 * submodule at `in/mod`, not filled, which the newer moved on.
	 */
	async function behind(
		holds: { odd?: boolean; module?: boolean } = {},
	): Promise<string> {
		const dir = await freshRepo("stale-index-unasked");
		repo = dir;
		mkdirSync(join(dir, "in", "kept"), { recursive: true });
		mkdirSync(join(dir, "in", "nest", "deep"), { recursive: true });
		mkdirSync(join(dir, "out"));
		writeFileSync(join(dir, "in", "kept", "z.txt"), "kept\n");
		writeFileSync(join(dir, "in", "nest", "deep", "n.txt"), "nested\n");
		writeFileSync(join(dir, "out", "b.txt"), "one\n");
		await git(dir, "add", "-A");
		const entry = (commit: string) =>
			git(
				dir,
				"update-index",
				"--add",
				"--cacheinfo",
				`160000,${commit.repeat(40)},in/mod`,
			);
		if (holds.module) await entry("1");
		await git(dir, "commit", "-q", "-m", "older");
		const older = await git(dir, "rev-parse", "HEAD");
		writeFileSync(join(dir, "out", "b.txt"), "two\n");
		writeFileSync(join(dir, "in", "new.txt"), "the branch's\n");
		writeFileSync(join(dir, "in", "blank.txt"), "");
		rmSync(join(dir, "in", "nest"), { recursive: true });
		writeFileSync(join(dir, "in", "nest"), "a file now\n");
		if (holds.odd) writeFileSync(oddName(dir), "the branch's\n");
		await git(dir, "add", "-A");
		if (holds.module) await entry("2");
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

		expect(said).toContain('one of its own ("in/blank.txt")');
		expect(readFileSync(join(dir, "in", "blank.txt"), "utf8")).toBe("mine\n");
	});

	// Tried against git 2.56: it says the path is "already present;
	// will not overwrite with sparse update", exits 0, and the seat's
	// file holds the branch's words. Asked for under the name as text
	// reads it, nothing stands there.
	it.skipIf(process.platform !== "linux")(
		"writes over no file whose name isn't text, which the branch adds",
		async () => {
			const dir = await behind({ odd: true });
			writeFileSync(oddName(dir), "mine\n");

			const said = await refusedUntouched(dir);

			expect(said).toContain(
				"1 file the branch changed has a name that isn't text",
			);
			expect(said).toContain("Cut a fresh tree at the branch");
			expect(readFileSync(oddName(dir), "utf8")).toBe("mine\n");
		},
	);

	// Tried against git 2.56: under `diff.ignoreSubmodules=all` a
	// diff leaves out a submodule the branch moved on, and git takes
	// a file standing at it away for a folder, exit 0, no word.
	it("takes away no file standing at a submodule the branch moved on, where a setting hides those from a diff", async () => {
		const dir = await behind({ module: true });
		await git(dir, "config", "diff.ignoreSubmodules", "all");
		rmdirSync(join(dir, "in", "mod"));
		writeFileSync(join(dir, "in", "mod"), "mine\n");

		const said = await refusedUntouched(dir);

		expect(said).toContain('one of its own ("in/mod")');
		expect(readFileSync(join(dir, "in", "mod"), "utf8")).toBe("mine\n");
	});

	// The look asks only about what the branch changed. Tried against
	// git 2.56: a skip bit set by hand on a file the branch left alone
	// is cleared and a link above it kept, at exit 0: git wrote nothing
	// there, and said so in one try and said nothing in another.
	it("leaves to git a link above a file the branch left alone whose skip bit was set by hand, which git keeps", async () => {
		const dir = await behind();
		const aside = elsewhere();
		await git(dir, "update-index", "--skip-worktree", "in/kept/z.txt");
		rmSync(join(dir, "in", "kept"), { recursive: true });
		symlinkSync(aside, join(dir, "in", "kept"));

		const found = await indexBehind(real, dir);

		expect(JSON.stringify(found)).toMatch(/brought up to (?:the|its) branch/);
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
