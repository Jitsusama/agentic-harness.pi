/**
 * A hosted conversation's carried note: written as its host closes it
 * for a carry, read by every window viewing it while the close can still
 * be landing, and gone after a close that failed or once it is stale, so
 * no later view joins a carry that never was or was long done.
 */
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stateDir } from "../../../../lib/internal/paths.ts";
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

	// A Mac always has a runtime folder, its cache folder, so it never
	// reaches the fallback.
	it.skipIf(process.platform === "darwin")(
		"sits in this account's own state folder where no runtime folder is named, never a shared one",
		() => {
			expect(carriedNotePath("01a1", {})).toBe(
				join(stateDir("carried-notes"), "pi-carried", "01a1.json"),
			);
		},
	);

	it("names nothing, and never waits, where a pipe is in the note's place", () => {
		mkdirSync(join(folder, "pi-carried"), { mode: 0o700 });
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		execFileSync("mkfifo", [path]);

		expect(carriedNoteTo(path)).toBeUndefined();
	});

	it("reads nothing in a folder another account may write in", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		noteCarried(path, "kestrel");
		chmodSync(join(folder, "pi-carried"), 0o777);

		expect(carriedNoteTo(path)).toBeUndefined();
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
		mkdirSync(join(folder, "pi-carried"), { mode: 0o700 });
		writeFileSync(path, '{"to": "kes');
		expect(carriedNoteTo(path)).toBeUndefined();
		expect(existsSync(path), "a cut note is taken too").toBe(false);

		writeFileSync(path, `{"to": "", "at": "${new Date().toISOString()}"}`);
		expect(carriedNoteTo(path)).toBeUndefined();

		writeFileSync(path, '{"to": "kestrel"}');
		expect(carriedNoteTo(path)).toBeUndefined();
	});

	it("replaces a link planted in the note's own place rather than writing through it", () => {
		const target = join(folder, "target");
		writeFileSync(target, "theirs");
		mkdirSync(join(folder, "pi-carried"), { mode: 0o700 });
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		symlinkSync(target, path);

		noteCarried(path, "kestrel");

		expect(readFileSync(target, "utf8"), "the link's target is untouched").toBe(
			"theirs",
		);
		expect(
			lstatSync(path).isSymbolicLink(),
			"the note is a file of its own now",
		).toBe(false);
		expect(carriedNoteTo(path)).toBe("kestrel");
	});

	it("names nothing where the note is a link", () => {
		const target = join(folder, "target");
		writeFileSync(
			target,
			JSON.stringify({ to: "kestrel", at: new Date().toISOString() }),
		);
		mkdirSync(join(folder, "pi-carried"), { mode: 0o700 });
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		symlinkSync(target, path);

		expect(carriedNoteTo(path)).toBeUndefined();
	});

	it("reads and takes nothing in a folder that is a link", () => {
		const elsewhere = join(folder, "elsewhere");
		mkdirSync(elsewhere);
		const theirs = join(elsewhere, "01a1.json");
		writeFileSync(
			theirs,
			JSON.stringify({ to: "kestrel", at: new Date().toISOString() }),
		);
		symlinkSync(elsewhere, join(folder, "pi-carried"));
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });

		expect(carriedNoteTo(path), "a note through a link names nothing").toBe(
			undefined,
		);
		unnoteCarried(path);
		expect(existsSync(theirs), "nothing is taken where the link points").toBe(
			true,
		);
	});

	it("names only what can name a machine", () => {
		const path = carriedNotePath("01a1", { XDG_RUNTIME_DIR: folder });
		expect(() => noteCarried(path, "-oProxyCommand=x")).toThrow(
			/can't name a machine/,
		);
		expect(existsSync(path), "no note for a name that isn't one").toBe(false);
		expect(() => noteCarried(path, "k".repeat(254))).toThrow(
			/can't name a machine/,
		);
		noteCarried(path, "k".repeat(253));
		expect(carriedNoteTo(path), "a name as long as a hostname may be").toBe(
			"k".repeat(253),
		);

		mkdirSync(join(folder, "pi-carried"), { recursive: true });
		writeFileSync(
			path,
			JSON.stringify({ to: "a b", at: new Date().toISOString() }),
		);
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
