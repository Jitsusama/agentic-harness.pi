/**
 * Pasted pictures are kept a day, by their age alone: a picture, a
 * crossing's pieces and an emptied folder each leave once a day old,
 * and nothing else under the folder is touched.
 */

import {
	chmodSync,
	existsSync,
	lutimesSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	KEPT_MS,
	leavePasted,
	pastedRoot,
} from "../../../../lib/internal/clipboard/pasted.ts";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const OLD = NOW - KEPT_MS - 60_000;
const YOUNG = NOW - KEPT_MS + 60_000;

let scratch: string;
let root: string;

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), "pasted-"));
	root = join(scratch, "pi-pasted");
	mkdirSync(root, { mode: 0o700 });
});
afterEach(() => {
	vi.restoreAllMocks();
	chmodSync(root, 0o700);
	rmSync(scratch, { recursive: true, force: true });
});

/** Sets when `path` was last written. */
function aged(path: string, at: number): string {
	utimesSync(path, at / 1000, at / 1000);
	return path;
}

/** A session's folder under the root, last written `at`. */
function session(name: string, at = YOUNG): string {
	const folder = join(root, name);
	mkdirSync(folder, { mode: 0o700 });
	return aged(folder, at);
}

/** A file named `name` in `folder`, last written `at`. */
function file(folder: string, name: string, at: number): string {
	const path = join(folder, name);
	writeFileSync(path, "x");
	return aged(path, at);
}

describe("where pasted pictures lie", () => {
	it("is /tmp/pi-pasted, or the folder the variable names", () => {
		expect(pastedRoot({})).toBe("/tmp/pi-pasted");
		expect(pastedRoot({ PI_PASTED_DIR: "" })).toBe("/tmp/pi-pasted");
		expect(pastedRoot({ PI_PASTED_DIR: "/elsewhere" })).toBe("/elsewhere");
	});
});

describe("a pasted picture's day", () => {
	it("is a day", () => {
		expect(KEPT_MS).toBe(24 * 60 * 60 * 1000);
	});

	it("takes a picture a day old, and leaves a younger one", () => {
		const folder = session("s1");
		const old = file(folder, "pi-clipboard-aaaa.png", OLD);
		const young = file(folder, "pi-clipboard-bbbb.png", YOUNG);
		aged(folder, YOUNG);

		expect(leavePasted(root, NOW)).toEqual({ files: 1, folders: 0 });

		expect(existsSync(old), "the old picture").toBe(false);
		expect(existsSync(young), "the young picture").toBe(true);
	});

	it("takes them whichever session's they are, held or ended", () => {
		const one = file(session("s1"), "pi-clipboard-aaaa.png", OLD);
		const two = file(session("s2"), "pi-clipboard-bbbb.jpg", OLD);

		expect(leavePasted(root, NOW).files).toBe(2);

		expect(existsSync(one) || existsSync(two), "either left").toBe(false);
	});

	it("takes only files named as a paste names one", () => {
		const folder = session("s1");
		const kept = [
			file(folder, "notes.txt", OLD),
			file(folder, ".held", OLD),
			file(folder, "pi-clipboard-", OLD),
			file(folder, "pi-clipboard-a b.png", OLD),
			file(folder, "xpi-clipboard-aaaa.png", OLD),
		];

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(
			kept.filter((path) => !existsSync(path)),
			"taken",
		).toEqual([]);
	});

	it("takes no folder or link that is named as a paste", () => {
		const folder = session("s1");
		const outside = file(scratch, "outside.png", OLD);
		const link = join(folder, "pi-clipboard-link.png");
		symlinkSync(outside, link);
		lutimesSync(link, OLD / 1000, OLD / 1000);
		const within = join(folder, "pi-clipboard-folder");
		mkdirSync(within);
		const inner = file(within, "pi-clipboard-inner.png", OLD);
		aged(within, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(outside), "what the link leads to").toBe(true);
		expect(readdirSync(folder).sort(), "the folder").toEqual([
			"pi-clipboard-folder",
			"pi-clipboard-link.png",
		]);
		expect(existsSync(inner), "a file in a folder so named").toBe(true);
	});

	it("takes the pieces of a crossing that never ended, a day on", () => {
		const folder = session("s1");
		const old = join(folder, ".parts-0b0e6a52-aaaa");
		mkdirSync(old);
		file(old, "0", OLD);
		file(old, "1", OLD);
		aged(old, OLD);
		const young = join(folder, ".parts-0b0e6a52-bbbb");
		mkdirSync(young);
		const piece = file(young, "0", OLD);
		aged(young, YOUNG);
		aged(folder, YOUNG);

		expect(leavePasted(root, NOW)).toEqual({ files: 2, folders: 1 });

		expect(existsSync(old), "the old pieces").toBe(false);
		expect(existsSync(piece), "a crossing still young").toBe(true);
	});

	it("leaves a pieces folder that holds anything but pieces", () => {
		const folder = session("s1");
		const parts = join(folder, ".parts-0b0e6a52-aaaa");
		mkdirSync(parts);
		file(parts, "0", OLD);
		const other = file(parts, "notes.txt", OLD);
		aged(parts, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 1, folders: 0 });

		expect(existsSync(other), "what is no piece").toBe(true);
	});

	it("takes a session's folder once it is empty and a day old", () => {
		const empty = session("s1", OLD);
		const youngEmpty = session("s2", YOUNG);
		const full = session("s3");
		file(full, "notes.txt", OLD);
		aged(full, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 1 });

		expect(existsSync(empty), "empty and old").toBe(false);
		expect(existsSync(youngEmpty), "empty and young").toBe(true);
		expect(existsSync(full), "old and not empty").toBe(true);
	});

	it("takes a folder in the pass that empties it, where nothing was written in it for a day", () => {
		const folder = session("s1");
		file(folder, "pi-clipboard-aaaa.png", OLD);
		aged(folder, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 1, folders: 1 });

		expect(existsSync(folder), "the folder").toBe(false);
	});

	it("never takes the root, however old and empty", () => {
		aged(root, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(root), "the root").toBe(true);
	});
});

describe("where it takes nothing at all", () => {
	it("is a root that isn't there", () => {
		expect(leavePasted(join(scratch, "absent"), NOW)).toEqual({
			files: 0,
			folders: 0,
		});
	});

	it("is a root that is a link, though it leads to a folder", () => {
		const real = join(scratch, "real");
		mkdirSync(real);
		const folder = join(real, "s1");
		mkdirSync(folder);
		const picture = file(folder, "pi-clipboard-aaaa.png", OLD);
		const link = join(scratch, "link");
		symlinkSync(real, link);

		expect(leavePasted(link, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(picture), "the picture").toBe(true);
	});

	it("is a session's folder that is a link", () => {
		const real = join(scratch, "real");
		mkdirSync(real);
		const picture = file(real, "pi-clipboard-aaaa.png", OLD);
		symlinkSync(real, join(root, "s1"));

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(picture), "the picture").toBe(true);
	});

	it("is a file where a session's folder would be", () => {
		const stray = file(root, "pi-clipboard-aaaa.png", OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(stray), "the stray file").toBe(true);
	});

	// The writer makes each folder its owner's alone and refuses a root
	// others may write: what others may write, others may have filled.
	it("is a root others may write", () => {
		const picture = file(session("s1"), "pi-clipboard-aaaa.png", OLD);
		chmodSync(root, 0o777);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(picture), "the picture").toBe(true);
	});

	it("is a session's folder its group may write, which stops nothing after it", () => {
		const shared = session("a-shared");
		const picture = file(shared, "pi-clipboard-aaaa.png", OLD);
		chmodSync(shared, 0o770);
		const open = file(session("b-open"), "pi-clipboard-bbbb.png", OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 1, folders: 0 });

		expect(existsSync(picture), "the shared folder's picture").toBe(true);
		expect(existsSync(open), "the one after it").toBe(false);
	});

	it("is a pieces folder others may write", () => {
		const parts = join(session("s1"), ".parts-0b0e6a52-aaaa");
		mkdirSync(parts, { mode: 0o700 });
		const piece = file(parts, "0", OLD);
		chmodSync(parts, 0o707);
		aged(parts, OLD);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(piece), "the piece").toBe(true);
	});

	it("is a pieces folder that is a link", () => {
		const real = join(scratch, "real");
		mkdirSync(real, { mode: 0o700 });
		const piece = file(real, "0", OLD);
		aged(real, OLD);
		const link = join(session("s1"), ".parts-0b0e6a52-aaaa");
		symlinkSync(real, link);
		lutimesSync(link, OLD / 1000, OLD / 1000);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(piece), "what the link leads to").toBe(true);
	});

	it("is a folder of another account", () => {
		const picture = file(session("s1"), "pi-clipboard-aaaa.png", OLD);
		const own = process.getuid?.() ?? 0;
		vi.spyOn(process, "getuid").mockReturnValue(own + 1);

		expect(leavePasted(root, NOW)).toEqual({ files: 0, folders: 0 });

		expect(existsSync(picture), "the picture").toBe(true);
	});

	it("is a picture that can't be taken, which stops nothing after it", () => {
		const closed = session("a-closed");
		const held = file(closed, "pi-clipboard-aaaa.png", OLD);
		chmodSync(closed, 0o500);
		const open = file(session("b-open"), "pi-clipboard-bbbb.png", OLD);
		try {
			// Root takes from any folder, so there a closed one is no case.
			const expected = process.getuid?.() === 0 ? 2 : 1;
			expect(leavePasted(root, NOW).files).toBe(expected);
			expect(existsSync(held), "the one it couldn't take").toBe(expected === 1);
			expect(existsSync(open), "the one after it").toBe(false);
		} finally {
			chmodSync(closed, 0o700);
		}
	});

	it("is a folder that can't be read, which stops nothing after it", () => {
		const closed = session("a-closed");
		file(closed, "pi-clipboard-aaaa.png", OLD);
		chmodSync(closed, 0o000);
		const open = file(session("b-open"), "pi-clipboard-bbbb.png", OLD);
		try {
			// Root reads any folder, so there a closed one is no case.
			const expected = process.getuid?.() === 0 ? 2 : 1;
			expect(leavePasted(root, NOW).files).toBe(expected);
			expect(existsSync(open), "the one after it").toBe(false);
		} finally {
			chmodSync(closed, 0o700);
		}
	});
});
