/**
 * A hosted conversation's carried note: written as its host closes it
 * for a carry, taken once by the window viewing it, and gone after a
 * close that failed, so no later view joins a carry that never was.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carriedNotePath,
	noteCarried,
	takeCarriedNote,
	unnoteCarried,
} from "../../../../lib/internal/session/carried-note.ts";

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "carried-note-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("a carried note", () => {
	it("sits in the runtime folder, one file a session", () => {
		expect(carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder })).toBe(
			join(folder, "pi-carried", "01a1.json"),
		);
		expect(
			carriedNotePath("../01a1", { XDG_RUNTIME_DIR: folder }),
			"an id never names a file outside it",
		).toBe(join(folder, "pi-carried", "..%2F01a1.json"));
	});

	it("names the machine it went to once, to the first view that takes it", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel");

		expect(takeCarriedNote(path)).toBe("kestrel");
		expect(takeCarriedNote(path), "taken, a later view finds none").toBe(
			undefined,
		);
	});

	it("is gone after a close that failed", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel");
		unnoteCarried(path);

		expect(existsSync(path)).toBe(false);
		expect(takeCarriedNote(path)).toBeUndefined();
	});

	it("names no machine where it was cut short or names none", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		mkdirSync(join(folder, "pi-carried"));
		writeFileSync(path, '{"to": "kes');
		expect(takeCarriedNote(path)).toBeUndefined();
		expect(existsSync(path), "a cut note is taken too").toBe(false);

		writeFileSync(path, '{"to": ""}');
		expect(takeCarriedNote(path)).toBeUndefined();
	});
});
