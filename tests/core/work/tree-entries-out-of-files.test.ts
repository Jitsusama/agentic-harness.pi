/**
 * A file git reads that can't be opened now, as a full descriptor table
 * leaves it, says to ask again rather than to mend what may be sound.
 *
 * Too many open files says nothing of what stands there, so an entry or
 * a checkout whose file fails that way is neither passed, which would let
 * git wait on it, nor called unlike git's, which would send the person to
 * mend a sound file. Opening is made to fail for one file at a time.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

type Entries = typeof import("../../../lib/core/work/tree-entries.ts");

/**
 * The module judged, loaded afresh once the mock stands: the setup files
 * reach the library, so a static import would find the reader already
 * loaded against the real `openSync`.
 */
let entries: Entries;

beforeAll(async () => {
	vi.resetModules();
	entries = await import("../../../lib/core/work/tree-entries.ts");
});

/** The file whose opening fails, and how. */
const disk = vi.hoisted(() => ({
	faulty: undefined as string | undefined,
	code: "EMFILE",
}));

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const openSync = ((...args: Parameters<typeof real.openSync>) => {
		if (String(args[0]) === disk.faulty)
			throw Object.assign(new Error("too many open files"), {
				code: disk.code,
			});
		return real.openSync(...args);
	}) as typeof real.openSync;
	const mocked = { ...real, openSync };
	return { ...mocked, default: mocked };
});

const COMMIT = `${"c".repeat(40)}\n`;
let git = "";

beforeEach(() => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "out-of-files-")));
	git = join(root, "checkout", ".git");
	const entry = join(git, "worktrees", "fix");
	mkdirSync(join(git, "refs", "heads"), { recursive: true });
	mkdirSync(entry, { recursive: true });
	writeFileSync(join(git, "HEAD"), "ref: refs/heads/main\n");
	writeFileSync(join(git, "refs", "heads", "main"), COMMIT);
	writeFileSync(join(git, "refs", "heads", "fix"), COMMIT);
	writeFileSync(join(entry, "HEAD"), "ref: refs/heads/fix\n");
	writeFileSync(join(entry, "commondir"), "../..\n");
	writeFileSync(join(entry, "gitdir"), `${join(root, "fix", ".git")}\n`);
});

afterEach(() => {
	disk.faulty = undefined;
	disk.code = "EMFILE";
	rmSync(join(git, "..", ".."), { recursive: true, force: true });
});

describe("a file git reads that can't be opened now", () => {
	it("passes the same layout when every file opens", () => {
		expect(entries.oddLockIn(git)).toBeUndefined();
	});

	it.each([
		["an entry's HEAD", "EMFILE", "worktrees/fix/HEAD"],
		["an entry's commondir", "ENFILE", "worktrees/fix/commondir"],
		["the branch an entry is on", "EMFILE", "refs/heads/fix"],
		["the checkout's HEAD", "ENFILE", "HEAD"],
		["the checkout's branch", "EMFILE", "refs/heads/main"],
	])("says to ask again of %s failing %s", (_, code, file) => {
		disk.faulty = join(git, file);
		disk.code = code;

		const odd = entries.oddLockIn(git);

		expect(odd, "found").toBeDefined();
		const words = odd === undefined ? "" : entries.oddLockWords(odd);
		expect(words).toContain("couldn't be read just now");
		expect(words).toContain("ask again in a moment");
		expect(words).not.toContain("by hand");
	});

	it("leaves a HEAD that fails otherwise to git, whose own read fails too", () => {
		// A failing disk fails git's open as it fails this one, at once.
		disk.faulty = join(git, "worktrees", "fix", "HEAD");
		disk.code = "EIO";

		expect(entries.oddLockIn(git)).toBeUndefined();
	});
});
