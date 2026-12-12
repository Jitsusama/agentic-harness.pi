/**
 * How a carry's records are looked at on disk
 * (lib/internal/carry/record-reads.ts): what isn't there reads as
 * nothing, and what is there and can't be looked at or listed reads
 * as nothing too, or throws for an asker that is sure.
 */

import {
	lstatSync,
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
	namesIn,
	writtenAt,
} from "../../../../lib/internal/carry/record-reads.ts";

// Made to fail once, as a disk under load may.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return {
		...real,
		lstatSync: vi.fn(real.lstatSync),
		readdirSync: vi.fn(real.readdirSync),
	};
});

/** An error the filesystem gives with `code`. */
const failure = (code: string): Error =>
	Object.assign(new Error(`${code}: made up`), { code });

/** When the file a case writes was written, in epoch milliseconds. */
const AT = Date.parse("2026-12-07T07:00:00.000Z");

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "record-reads-"));
});
afterEach(() => {
	vi.mocked(lstatSync).mockReset();
	vi.mocked(readdirSync).mockReset();
	rmSync(dir, { recursive: true, force: true });
});

/** A plain file in the case's folder, last written at {@link AT}. */
function written(name: string): string {
	const file = join(dir, name);
	writeFileSync(file, "{}");
	utimesSync(file, AT / 1000, AT / 1000);
	return file;
}

describe("when a plain file was written", () => {
	it("is its last writing, sure or not", () => {
		const file = written("one.json");

		expect(writtenAt(file)).toBe(AT);
		expect(writtenAt(file, true)).toBe(AT);
	});

	it("is nothing where no file is there, sure or not", () => {
		const gone = join(dir, "gone.json");

		expect(writtenAt(gone)).toBeUndefined();
		expect(writtenAt(gone, true)).toBeUndefined();
	});

	it("is nothing below what is no folder, sure or not", () => {
		const below = join(written("one.json"), "below.json");

		expect(writtenAt(below)).toBeUndefined();
		expect(writtenAt(below, true)).toBeUndefined();
	});

	it("is nothing for what is no plain file, sure or not", () => {
		mkdirSync(join(dir, "folder"));

		expect(writtenAt(join(dir, "folder"))).toBeUndefined();
		expect(writtenAt(join(dir, "folder"), true)).toBeUndefined();
	});

	it("is nothing for a name longer than a disk takes, sure or not", () => {
		const long = join(dir, `${"n".repeat(300)}.json`);

		expect(writtenAt(long)).toBeUndefined();
		expect(writtenAt(long, true)).toBeUndefined();
	});

	it("is nothing past a link that leads back to itself, sure or not", () => {
		symlinkSync("loop", join(dir, "loop"));
		const past = join(dir, "loop", "one.json");

		expect(writtenAt(past)).toBeUndefined();
		expect(writtenAt(past, true)).toBeUndefined();
	});

	it("is nothing where the look fails", () => {
		const file = written("one.json");
		vi.mocked(lstatSync).mockImplementationOnce(() => {
			throw failure("EIO");
		});

		expect(writtenAt(file)).toBeUndefined();
	});

	it("throws where the look fails, for an asker that is sure", () => {
		const file = written("one.json");
		vi.mocked(lstatSync).mockImplementationOnce(() => {
			throw failure("EIO");
		});

		expect(() => writtenAt(file, true)).toThrow("EIO");
	});
});

describe("the names in a folder", () => {
	it("are its own, in order, sure or not", () => {
		written("two.json");
		written("one.json");

		expect(namesIn(dir)).toEqual(["one.json", "two.json"]);
		expect(namesIn(dir, true)).toEqual(["one.json", "two.json"]);
	});

	it("are none where no folder is there, sure or not", () => {
		const gone = join(dir, "gone");

		expect(namesIn(gone)).toEqual([]);
		expect(namesIn(gone, true)).toEqual([]);
	});

	it("are none where what is there is a file, sure or not", () => {
		const file = written("one.json");

		expect(namesIn(file)).toEqual([]);
		expect(namesIn(file, true)).toEqual([]);
	});

	it("are none in a link that leads back to itself, sure or not", () => {
		symlinkSync("loop", join(dir, "loop"));

		expect(namesIn(join(dir, "loop"))).toEqual([]);
		expect(namesIn(join(dir, "loop"), true)).toEqual([]);
	});

	it("are none where the listing fails", () => {
		written("one.json");
		vi.mocked(readdirSync).mockImplementationOnce(() => {
			throw failure("EMFILE");
		});

		expect(namesIn(dir)).toEqual([]);
	});

	it("throws where the listing fails, for an asker that is sure", () => {
		written("one.json");
		vi.mocked(readdirSync).mockImplementationOnce(() => {
			throw failure("EMFILE");
		});

		expect(() => namesIn(dir, true)).toThrow("EMFILE");
	});
});
