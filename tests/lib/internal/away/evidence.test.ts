/**
 * Evidence that the person is back, read from the lines they type
 * while the machine's word says they are away.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	AT_DESK_FOR_MS,
	backOn,
	deskAt,
	deskFor,
	deskMark,
	MARK_FRESH_MS,
	noteTyped,
	ONE_SITTING_MS,
	PARTING_MS,
	type Sitting,
} from "../../../../lib/internal/away/evidence.ts";

/** When the leave was last said. */
const SAID = "2026-12-04T06:27:46.000Z";
const AT = new Date("2026-12-04T14:00:00.000Z");
const later = (ms: number) => new Date(AT.getTime() + ms);
const MINUTE = 60_000;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "away-typed-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("the sitting a typed line belongs to", () => {
	it("begins with a session's first line and keeps its latest", () => {
		const first = noteTyped("a", SAID, AT, dir);
		const again = noteTyped("a", SAID, later(MINUTE), dir);

		expect(first).toEqual({ began: AT.toISOString(), sessions: 1 });
		expect(again).toEqual({ began: AT.toISOString(), sessions: 1 });
		expect(JSON.parse(readFileSync(join(dir, "a.json"), "utf8"))).toEqual({
			said: SAID,
			first: AT.toISOString(),
			last: later(MINUTE).toISOString(),
			desk: true,
		});
	});

	it("takes in every session with a line in it, from the earliest of them", () => {
		noteTyped("a", SAID, AT, dir);
		noteTyped("b", SAID, later(1000), dir);

		expect(noteTyped("c", SAID, later(2000), dir)).toEqual({
			began: AT.toISOString(),
			sessions: 3,
		});
		expect(noteTyped("a", SAID, later(3000), dir)?.sessions).toBe(3);
	});

	it("goes on with a line within the hour of the one before, and no later", () => {
		noteTyped("a", SAID, AT, dir);
		noteTyped("b", SAID, later(30 * MINUTE), dir);

		const on = noteTyped("a", SAID, later(ONE_SITTING_MS), dir);
		expect(on, "an hour after a's, half an hour after b's").toEqual({
			began: AT.toISOString(),
			sessions: 2,
		});

		const next = later(2 * ONE_SITTING_MS + 1);
		expect(noteTyped("a", SAID, next, dir), "a sitting of its own").toEqual({
			began: next.toISOString(),
			sessions: 1,
		});
	});

	it("leaves out another session whose latest line is over an hour old", () => {
		noteTyped("b", SAID, AT, dir);

		const within = noteTyped("a", SAID, later(ONE_SITTING_MS), dir);
		const past = noteTyped("c", SAID, later(ONE_SITTING_MS + 1), dir);

		expect(within?.sessions, "b's, an hour old").toBe(2);
		expect(past, "b's, past the hour: a's alone").toEqual({
			began: later(ONE_SITTING_MS).toISOString(),
			sessions: 2,
		});
	});

	it("counts nothing typed before the leave was last said, the session's own among it", () => {
		const again = "2026-12-04T14:20:00.000Z";
		noteTyped("a", SAID, AT, dir);
		noteTyped("b", SAID, AT, dir);

		const at = later(30 * MINUTE);
		expect(noteTyped("a", again, at, dir)).toEqual({
			began: at.toISOString(),
			sessions: 1,
		});
	});

	it("takes a line within ten minutes of the leave as a parting word, and writes none down", () => {
		const said = new Date(SAID).getTime();

		expect(
			noteTyped("a", SAID, new Date(said + PARTING_MS - 1), dir),
		).toBeUndefined();
		expect(existsSync(join(dir, "a.json")), "no record").toBe(false);
		expect(
			noteTyped("a", SAID, new Date(said + PARTING_MS), dir),
			"ten minutes on",
		).toEqual({
			began: new Date(said + PARTING_MS).toISOString(),
			sessions: 1,
		});
	});

	it("reads past a file that is no record, and removes one nothing wrote to in a day", () => {
		writeFileSync(join(dir, "cut.json"), '{"said":"2026-12-0');
		writeFileSync(
			join(dir, "odd.json"),
			JSON.stringify({ said: SAID, first: "no time", last: 3 }),
		);
		const stamp = (name: string, ago: number) => {
			noteTyped(name, "2026-12-01T00:00:00.000Z", AT, dir);
			const then = (AT.getTime() - ago) / 1000;
			utimesSync(join(dir, `${name}.json`), then, then);
		};
		stamp("old", 24 * 60 * MINUTE);
		stamp("recent", 24 * 60 * MINUTE - 1000);
		writeFileSync(join(dir, "notes.txt"), "kept");

		expect(noteTyped("a", SAID, AT, dir)?.sessions).toBe(1);
		expect(existsSync(join(dir, "old.json")), "the day-old record").toBe(false);
		expect(existsSync(join(dir, "recent.json")), "one under a day old").toBe(
			true,
		);
		expect(existsSync(join(dir, "notes.txt")), "no record of ours").toBe(true);
	});

	// A session still running the code from before lines were checked
	// at the desk writes down an answer from bed, and its record says so
	// by what it lacks.
	it("counts no record that doesn't say its lines were typed at the desk", () => {
		const before = later(-30 * MINUTE).toISOString();
		const record = (desk: unknown) =>
			writeFileSync(
				join(dir, "old.json"),
				JSON.stringify({ said: SAID, first: before, last: before, desk }),
			);

		record(undefined);
		expect(noteTyped("a", SAID, AT, dir), "one that says nothing").toEqual({
			began: AT.toISOString(),
			sessions: 1,
		});
		record("yes");
		expect(
			noteTyped("a", SAID, AT, dir)?.sessions,
			"nor one saying it oddly",
		).toBe(1);
		record(true);
		expect(noteTyped("a", SAID, AT, dir), "one that does").toEqual({
			began: before,
			sessions: 2,
		});
	});

	it("takes in a session whose first line came at this very moment", () => {
		noteTyped("b", SAID, AT, dir);

		expect(noteTyped("a", SAID, AT, dir)).toEqual({
			began: AT.toISOString(),
			sessions: 2,
		});
	});

	// After a clock set back the session's own record begins ahead of the
	// line, and carried on it would be written with its first after its last.
	it("begins anew past the session's own record begun ahead of the clock", () => {
		noteTyped("a", SAID, later(20 * MINUTE), dir);
		noteTyped("a", SAID, later(25 * MINUTE), dir);

		expect(noteTyped("a", SAID, AT, dir)).toEqual({
			began: AT.toISOString(),
			sessions: 1,
		});
		expect(JSON.parse(readFileSync(join(dir, "a.json"), "utf8"))).toEqual({
			said: SAID,
			first: AT.toISOString(),
			last: AT.toISOString(),
			desk: true,
		});
	});

	// A time this code didn't write may make no sense, from a clock set
	// back or another hand, and one that doesn't proves nothing.
	it("counts no record whose times make no sense", () => {
		const record = (name: string, first: unknown, last: unknown) =>
			writeFileSync(
				join(dir, `${name}.json`),
				JSON.stringify({ said: SAID, first, last, desk: true }),
			);
		const before = later(-30 * MINUTE).toISOString();
		record("no-first", "no time", AT.toISOString());
		record("no-last", before, 3);
		writeFileSync(
			join(dir, "no-said.json"),
			JSON.stringify({
				said: 3,
				first: before,
				last: AT.toISOString(),
				desk: true,
			}),
		);
		record("begun-ahead", later(1).toISOString(), later(MINUTE).toISOString());
		record("ahead", before, later(ONE_SITTING_MS + 1).toISOString());
		record("backwards", AT.toISOString(), before);
		record(
			"parting",
			new Date(Date.parse(SAID) + PARTING_MS - 1).toISOString(),
			AT.toISOString(),
		);

		expect(noteTyped("a", SAID, AT, dir)).toEqual({
			began: AT.toISOString(),
			sessions: 1,
		});

		record("sound", before, later(ONE_SITTING_MS).toISOString());
		expect(
			noteTyped("a", SAID, AT, dir),
			"one an hour ahead at most, as another session's clock may read",
		).toEqual({ began: before, sessions: 2 });
	});

	it("takes a line for none when the leave's time can't be read", () => {
		expect(noteTyped("a", "no time", AT, dir)).toBeUndefined();
		expect(existsSync(join(dir, "a.json")), "no record").toBe(false);
	});

	it("clears what a writer that died left staged a day ago", () => {
		const writing = join(dir, ".writing");
		mkdirSync(writing);
		const staged = (name: string, ago: number) => {
			writeFileSync(join(writing, name), "{}");
			const then = (AT.getTime() - ago) / 1000;
			utimesSync(join(writing, name), then, then);
		};
		staged("old", 24 * 60 * MINUTE + 1000);
		staged("recent", 24 * 60 * MINUTE - 1000);

		noteTyped("a", SAID, AT, dir);

		expect(existsSync(join(writing, "old")), "the day-old one").toBe(false);
		expect(existsSync(join(writing, "recent")), "one under a day old").toBe(
			true,
		);
	});

	it("names its file by the session's id alone, whatever the id holds", () => {
		noteTyped("../../elsewhere", SAID, AT, dir);

		expect(existsSync(join(dir, ".._.._elsewhere.json")), "in the folder").toBe(
			true,
		);
	});
});

describe("what a sitting proves", () => {
	const sitting = (sessions = 1): Sitting => ({
		began: AT.toISOString(),
		sessions,
	});

	it("is nothing short of ten minutes, at the desk and in however many sessions", () => {
		expect(backOn(sitting(), AT, "someone")).toBeUndefined();
		expect(
			backOn(sitting(3), later(AT_DESK_FOR_MS - 1), "someone"),
		).toBeUndefined();
		expect(
			backOn(sitting(3), later(AT_DESK_FOR_MS - 1), "unmarked"),
		).toBeUndefined();
	});

	it("is the person back at ten minutes with someone at the desk", () => {
		expect(backOn(sitting(), later(AT_DESK_FOR_MS), "someone")).toBe(
			"typed at the desk over ten minutes",
		);
	});

	it("is nothing with nobody at the desk, however long and in however many sessions", () => {
		expect(
			backOn(sitting(3), later(9 * 60 * MINUTE), "nobody"),
		).toBeUndefined();
	});

	it("is the person back on a machine that keeps no mark once two sessions have a line", () => {
		expect(
			backOn(sitting(), later(AT_DESK_FOR_MS), "unmarked"),
			"one session's lines",
		).toBeUndefined();
		expect(backOn(sitting(2), later(AT_DESK_FOR_MS), "unmarked")).toBe(
			"typed in two sessions over ten minutes",
		);
	});
});

describe("the desktop's mark", () => {
	it("is in the runtime folder the process was told of, and nowhere where it was told of none", () => {
		expect(deskMark({ XDG_RUNTIME_DIR: "/run/user/1000" })).toBe(
			"/run/user/1000/someone-at-the-machine",
		);
		expect(deskMark({})).toBeUndefined();
		expect(deskMark({ XDG_RUNTIME_DIR: "" })).toBeUndefined();
		// The fence reads a relative one as unset and empties nothing, so
		// the mark would be a file in the tree the model writes.
		expect(
			deskMark({ XDG_RUNTIME_DIR: "run" }),
			"a relative one names no folder",
		).toBeUndefined();
	});

	// A pi started over ssh or from cron may have no XDG_RUNTIME_DIR, and
	// the desktop's mark is no less there: read as a machine that keeps
	// none, two lines from bed would end the absence.
	it("reads no mark for a pi told of no folder, where the machine makes its login one", () => {
		const login = "/run/user/1000";
		expect(deskFor(AT, {}, login)).toBe("untold");
		expect(deskFor(AT, { XDG_RUNTIME_DIR: "" }, login)).toBe("untold");
		expect(
			deskFor(AT, { XDG_RUNTIME_DIR: "run" }, login),
			"a relative one names no folder",
		).toBe("untold");
	});

	// The fence empties only a runtime folder the process names, so what
	// a pi told of none runs can touch a mark in the login's own folder.
	// Read there, a forged one said someone was at the desk (00985e0c).
	it("reads none for such a pi though a fresh mark stands in the login's folder", () => {
		const forged = join(dir, "someone-at-the-machine");
		writeFileSync(forged, "");
		utimesSync(forged, AT.getTime() / 1000, AT.getTime() / 1000);

		expect(deskFor(AT, {}, dir)).toBe("untold");
		expect(deskFor(AT, { XDG_RUNTIME_DIR: "" }, dir)).toBe("untold");
		expect(deskFor(AT, { XDG_RUNTIME_DIR: "run" }, dir)).toBe("untold");
		expect(
			deskFor(AT, { XDG_RUNTIME_DIR: dir }, dir),
			"told of the folder, the mark there is the desktop's",
		).toBe("someone");
	});

	it("is kept by no machine that makes no login folder, a Mac among them", () => {
		expect(deskFor(AT, {}, null)).toBe("unmarked");
		expect(
			deskFor(AT, { XDG_RUNTIME_DIR: dir }, null),
			"told of a folder, it is looked for there",
		).toBe("nobody");
	});

	// The whole of what keeps a pi over ssh from being taken for a Mac.
	it("reads none for a pi told nothing on a machine that makes a login folder", () => {
		const uid = process.getuid?.();
		expect(deskFor(AT, {})).toBe(
			process.platform === "linux" && uid !== undefined ? "untold" : "unmarked",
		);
	});

	it("says someone is at the desk while it stands, touched within ten minutes", () => {
		const mark = join(dir, "someone-at-the-machine");
		const touched = (ago: number) => {
			const then = (AT.getTime() - ago) / 1000;
			utimesSync(mark, then, then);
		};

		expect(deskAt(AT, mark), "no mark").toBe("nobody");
		expect(
			deskAt(AT, join(dir, "no-login", "someone-at-the-machine")),
			"no folder where the login's would be",
		).toBe("nobody");
		expect(deskAt(AT, undefined), "no folder for one").toBe("unmarked");
		writeFileSync(mark, "");
		touched(MARK_FRESH_MS - 1000);
		expect(deskAt(AT, mark), "the mark").toBe("someone");
		touched(MARK_FRESH_MS + 1000);
		expect(deskAt(AT, mark), "one its keeper left standing").toBe("nobody");
		touched(-MARK_FRESH_MS + 1000);
		expect(
			deskAt(AT, mark),
			"one dated a little ahead, as its keeper's clock may read",
		).toBe("someone");
		touched(-MARK_FRESH_MS - 1000);
		expect(deskAt(AT, mark), "one dated ahead, from a clock set back").toBe(
			"nobody",
		);
	});
});
