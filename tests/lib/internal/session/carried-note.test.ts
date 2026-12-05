/**
 * A hosted conversation's carried note: written as its host closes it
 * for a carry, read by every window viewing it while the close can still
 * be landing, and gone after a close that failed or once it is stale, so
 * no later view joins a carry that never was or was long done.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	CARRIED_NOTE_FRESH_MS,
	carriedNotePath,
	carriedNoteTo,
	noteCarried,
	unnoteCarried,
} from "../../../../lib/internal/session/carried-note.ts";

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "carried-note-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** A clock reading `at` milliseconds past the epoch. */
const at = (ms: number) => () => ms;

describe("a carried note", () => {
	it("sits in the runtime folder the node's socket does, one file a session", () => {
		expect(carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder })).toBe(
			join(folder, "pi-carried", "01a1.json"),
		);
		expect(
			carriedNotePath("01a1", {
				AGENTS_RUNTIME_DIR: join(folder, "agents"),
				XDG_RUNTIME_DIR: folder,
				TMPDIR: join(folder, "quest"),
			}),
			"a Mac's host names its runtime folder outright; a quest's TMPDIR never moves it",
		).toBe(join(folder, "agents", "pi-carried", "01a1.json"));
		expect(
			carriedNotePath("../01a1", { XDG_RUNTIME_DIR: folder }),
			"an id never names a file outside it",
		).toBe(join(folder, "pi-carried", "..%2F01a1.json"));
	});

	it("names the machine it went to to every view that reads it while a close may still land", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel", at(1_000));

		expect(carriedNoteTo(path, at(2_000)), "the first view").toBe("kestrel");
		expect(
			carriedNoteTo(path, at(1_000 + CARRIED_NOTE_FRESH_MS)),
			"a second view of the same conversation",
		).toBe("kestrel");
	});

	it("names none once it is older than a close, and is taken away", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel", at(1_000));

		expect(carriedNoteTo(path, at(1_001 + CARRIED_NOTE_FRESH_MS))).toBe(
			undefined,
		);
		expect(existsSync(path), "a stale note is taken away").toBe(false);
	});

	it("is gone after a close that failed", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel");
		unnoteCarried(path);

		expect(existsSync(path), "the note is gone").toBe(false);
		expect(carriedNoteTo(path)).toBeUndefined();
	});

	it("names no machine where it was cut short, names none or says no time", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		mkdirSync(join(folder, "pi-carried"));
		writeFileSync(path, '{"to": "kes');
		expect(carriedNoteTo(path)).toBeUndefined();
		expect(existsSync(path), "a cut note is taken too").toBe(false);

		writeFileSync(path, `{"to": "", "at": "${new Date().toISOString()}"}`);
		expect(carriedNoteTo(path)).toBeUndefined();

		writeFileSync(path, '{"to": "kestrel"}');
		expect(carriedNoteTo(path)).toBeUndefined();
	});

	it("is never written through a link planted in its folder's place", () => {
		const elsewhere = join(folder, "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, join(folder, "pi-carried"));
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });

		expect(() => noteCarried(path, "kestrel")).toThrow(
			/isn't a folder of this account's own/,
		);
		expect(
			existsSync(join(elsewhere, "01a1.json")),
			"nothing written where the link points",
		).toBe(false);
	});
});
