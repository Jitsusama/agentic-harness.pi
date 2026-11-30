/**
 * A file git reads that can't be opened now, as a full descriptor table
 * leaves it, says to ask again rather than to mend what may be sound.
 *
 * Too many open files says nothing of what stands there, so an entry or
 * a checkout whose file fails that way is neither passed, which would let
 * git wait on it, nor called unlike git's, which would send the person to
 * mend a sound file. Opening, looking at or listing is made to fail for
 * one file at a time.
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

type Entries = typeof import("../../../lib/core/work/odd-entries.ts");
type Checkout = typeof import("../../../lib/core/work/odd-checkout.ts");

/**
 * The modules judged, loaded afresh once the mock stands: the setup files
 * reach the library, so a static import would find the reader already
 * loaded against the real `openSync`.
 */
let entries: Entries;
let checkout: Checkout;

beforeAll(async () => {
	vi.resetModules();
	entries = await import("../../../lib/core/work/odd-entries.ts");
	checkout = await import("../../../lib/core/work/odd-checkout.ts");
});

/** The file whose opening, looking at or listing fails, and how. */
const disk = vi.hoisted(() => ({
	faulty: undefined as string | undefined,
	call: "open" as "open" | "lstat" | "opendir" | "read",
	code: "EMFILE",
}));

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const fails = (call: typeof disk.call, path: unknown) => {
		if (disk.call === call && String(path) === disk.faulty)
			throw Object.assign(new Error("too many open files"), {
				code: disk.code,
			});
	};
	const openSync = ((...args: Parameters<typeof real.openSync>) => {
		fails("open", args[0]);
		return real.openSync(...args);
	}) as typeof real.openSync;
	const lstatSync = ((...args: Parameters<typeof real.lstatSync>) => {
		fails("lstat", args[0]);
		return real.lstatSync(...args);
	}) as typeof real.lstatSync;
	const opendirSync = ((...args: Parameters<typeof real.opendirSync>) => {
		fails("opendir", args[0]);
		const folder = real.opendirSync(...args);
		if (disk.call !== "read" || String(args[0]) !== disk.faulty) return folder;
		// The listing gives its first name, then fails before the rest.
		let given = 0;
		return {
			readSync: () => {
				given += 1;
				if (given > 1) fails("read", args[0]);
				return folder.readSync();
			},
			closeSync: () => folder.closeSync(),
		};
	}) as typeof real.opendirSync;
	const mocked = { ...real, openSync, lstatSync, opendirSync };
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
	disk.call = "open";
	disk.code = "EMFILE";
	rmSync(join(git, "..", ".."), { recursive: true, force: true });
});

/** What is found in the checkout's entries, or else in the checkout. */
function judged() {
	return entries.oddLockIn(git) ?? checkout.oddCheckoutIn(git);
}

describe("a file git reads that can't be opened now", () => {
	it("passes the same layout when every file opens", () => {
		expect(judged()).toBeUndefined();
	});

	it.each([
		["an entry's HEAD", "EMFILE", "worktrees/fix/HEAD", "open"],
		["an entry's commondir", "ENFILE", "worktrees/fix/commondir", "open"],
		["the branch an entry is on", "EMFILE", "refs/heads/fix", "open"],
		["the checkout's HEAD", "ENFILE", "HEAD", "open"],
		["the checkout's refs looked at", "EMFILE", "refs", "lstat"],
		["the checkout's refs listed", "ENFILE", "refs/heads", "opendir"],
		["the checkout's refs read partway", "EMFILE", "refs/heads", "read"],
	] as const)("says to ask again of %s failing %s", (_, code, file, call) => {
		disk.faulty = join(git, file);
		disk.call = call;
		disk.code = code;

		const odd = judged();

		expect(odd, "found").toBeDefined();
		const words = odd === undefined ? "" : entries.oddLockWords(odd);
		expect(words).toContain("couldn't be read just now");
		expect(words).toContain("ask again in a moment");
		expect(words).not.toContain("by hand");
	});

	it("refuses a folder whose listing fails otherwise partway, as what is left in it can't be told", () => {
		disk.faulty = join(git, "refs", "heads");
		disk.call = "read";
		disk.code = "EIO";

		const odd = judged();

		expect(odd?.at).toBe("refs/heads");
		const words = odd === undefined ? "" : entries.oddLockWords(odd);
		expect(words).toContain(
			"as a folder that can't be listed or looked in here",
		);
	});

	it("leaves a HEAD that fails otherwise to git, whose own read fails too", () => {
		// A failing disk fails git's open as it fails this one, at once.
		disk.faulty = join(git, "worktrees", "fix", "HEAD");
		disk.code = "EIO";

		expect(judged()).toBeUndefined();
	});
});
