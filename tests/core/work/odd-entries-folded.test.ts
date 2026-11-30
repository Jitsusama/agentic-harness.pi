/**
 * Judging a worktree entry on a file system that folds names, as
 * macOS's does, where git asking for `HEAD` opens a file the entry
 * spells `head`, so an entry's listing can't say a judged name is
 * missing.
 *
 * Linux's file systems here don't fold, so looking at and opening a
 * name are made to find any spelling of it in its folder, as a folding
 * one would, while listings give each name as it was made.
 */

import {
	mkdirSync,
	mkdtempSync,
	type PathLike,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { type LateWriter, lateWriter } from "../../support/late-writer.ts";

type Entries = typeof import("../../../lib/core/work/odd-entries.ts");

/**
 * The module judged, loaded afresh once the mock stands: the setup files
 * reach the library, so a static import would find it already loaded
 * against the real file system.
 */
let entries: Entries;

beforeAll(async () => {
	vi.resetModules();
	entries = await import("../../../lib/core/work/odd-entries.ts");
});

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	// A name as Unicode's case folding leaves it, near enough: through
	// capitals first, so a long s or a Kelvin sign folds to its letter.
	const fold = (name: string) => name.toUpperCase().toLowerCase();
	// The name in `path`'s folder that a folding file system would take
	// for its last part, compared folded, or `path` itself.
	const folded = (path: PathLike): PathLike => {
		if (typeof path !== "string") return path;
		const name = basename(path);
		try {
			const names = real.readdirSync(dirname(path));
			if (names.includes(name)) return path;
			const match = names.find((listed) => fold(listed) === fold(name));
			return match === undefined ? path : join(dirname(path), match);
		} catch {
			// A folder that won't list folds nothing.
			return path;
		}
	};
	const lstatSync = ((...args: Parameters<typeof real.lstatSync>) => {
		args[0] = folded(args[0]);
		return real.lstatSync(...args);
	}) as typeof real.lstatSync;
	const openSync = ((...args: Parameters<typeof real.openSync>) => {
		args[0] = folded(args[0]);
		return real.openSync(...args);
	}) as typeof real.openSync;
	const mocked = { ...real, lstatSync, openSync };
	return { ...mocked, default: mocked };
});

const COMMIT = `${"c".repeat(40)}\n`;
const writers: LateWriter[] = [];
let repo = "";
let own = "";

beforeEach(() => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "odd-folded-")));
	repo = join(root, "src", ".git");
	own = join(repo, "worktrees", "fix");
	mkdirSync(join(repo, "refs", "heads"), { recursive: true });
	mkdirSync(own, { recursive: true });
	writeFileSync(join(repo, "refs", "heads", "fix"), COMMIT);
	writeFileSync(join(own, "commondir"), "../..\n");
	writeFileSync(join(own, "gitdir"), `${join(root, "fix", ".git")}\n`);
});

afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(join(repo, "..", ".."), { recursive: true, force: true });
});

describe("an entry on a file system that folds names", () => {
	it("passes an entry as git writes it", () => {
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/fix\n");

		expect(entries.oddLockIn(repo), "a sound entry").toBeUndefined();
	});

	it.each([
		["head", "HEAD"],
		["Gitdir", "gitdir"],
		["LOCKED", "locked"],
		["bisect_start", "BISECT_START"],
		["loc\u212Aed, with a Kelvin sign", "locked"],
		// Only the rule on names that aren't ASCII catches this one, as a
		// long s keeps its case in small letters.
		["BI\u017FECT_START, with a long s", "BISECT_START"],
	])("refuses a fifo spelled %s, which git opens as %s", (spelling, judged) => {
		const name = spelling.split(",")[0] ?? spelling;
		if (judged !== "HEAD") {
			writeFileSync(join(own, "HEAD"), "ref: refs/heads/fix\n");
		}
		if (judged === "gitdir") rmSync(join(own, "gitdir"));
		writers.push(lateWriter(join(own, name), COMMIT));

		expect(entries.oddLockIn(repo)?.found, "what git would wait on").toBe(
			judged,
		);
	});

	it("refuses a link spelled Rebase-Merge, which git opens as rebase-merge", () => {
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/fix\n");
		const outside = join(repo, "..", "..", "outside");
		mkdirSync(outside);
		writers.push(lateWriter(join(outside, "head-name"), "refs/heads/fix\n"));
		symlinkSync(outside, join(own, "Rebase-Merge"));

		expect(entries.oddLockIn(repo)?.found, "the linked folder").toBe(
			"rebase-merge",
		);
	});
});
