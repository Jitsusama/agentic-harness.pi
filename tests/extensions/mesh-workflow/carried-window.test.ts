/**
 * A carried session's window: a pi its holder runs itself names the
 * carried join as what its holder starts next, goes quiet and closes,
 * so the window joins the session where it went; a close that fails
 * takes the telling back and lets the window draw again, and a pi no
 * holder keeps closes as before. One whose holder can't be told says why
 * before it closes.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	closeCarried,
	handingOver,
} from "../../../extensions/mesh-workflow/carried-close.ts";
import {
	carriedHandOverOf,
	carriedNoteOf,
} from "../../../extensions/mesh-workflow/carried-window.ts";
import type { HandOver } from "../../../extensions/mesh-workflow/in-place.ts";
import {
	CARRIED_JOIN_SCRIPT,
	carriedNotePath,
	carriedNoteTo,
} from "../../../lib/internal/session/carried-note.ts";

/** The flag that keeps node's module-type warning out of a window's join. */
const QUIET = "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON";

let folder: string;
let wake: string;
let again: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "carried-window-"));
	wake = join(folder, "0d1e.wake");
	again = join(folder, "0d1e.again");
	writeFileSync(join(folder, "0d1e.json"), JSON.stringify({ pid: 4242 }));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** A window's facts, counting each time it goes quiet and draws again. */
function window(pid = 4242) {
	const counts = { quiet: 0, loud: 0 };
	const facts = {
		env: { MYCELIUM_WAKE: wake, MYCELIUM_AGAIN: again },
		pid,
		session: "01a1",
		quiet: () => {
			counts.quiet += 1;
			return () => {
				counts.loud += 1;
			};
		},
	};
	return { facts, counts };
}

describe("a carried session's window", () => {
	it("names the carried join as what its holder starts next", () => {
		const { facts, counts } = window();
		const over = carriedHandOverOf(facts, "kestrel");

		expect(over?.tell(), "told, with no why").toBeUndefined();
		expect(counts.quiet, "telling alone leaves it drawing").toBe(0);
		expect(JSON.parse(readFileSync(again, "utf8"))).toEqual([
			process.execPath,
			QUIET,
			CARRIED_JOIN_SCRIPT,
			"--session",
			"01a1",
			"--to",
			"kestrel",
		]);
		expect(JSON.parse(readFileSync(wake, "utf8"))).toMatchObject({
			session: "01a1",
			carriedTo: "kestrel",
		});
		expect(existsSync(CARRIED_JOIN_SCRIPT), "the join is there to run").toBe(
			true,
		);
	});

	it("has no window to keep where no holder runs it itself", () => {
		expect(carriedHandOverOf(window(9999).facts, "kestrel")).toBeUndefined();
		expect(
			carriedHandOverOf({ ...window().facts, env: {} }, "kestrel"),
		).toBeUndefined();
	});

	it("says why, leaving nothing named, when its holder can't be told", () => {
		mkdirSync(wake);
		const over = carriedHandOverOf(window().facts, "kestrel");

		expect(over?.tell()).toMatch(/couldn't be told the join: EISDIR.*wake/);
		expect(existsSync(again), "no join left for a later start").toBe(false);
	});

	it("takes back what it told and draws again once untold", () => {
		const { facts, counts } = window();
		const over = carriedHandOverOf(facts, "kestrel");
		over?.tell();
		over?.quiet();
		over?.untell();
		over?.untell();

		expect(existsSync(again), "no join left for a later start").toBe(false);
		expect(existsSync(wake), "no wake into it either").toBe(false);
		expect(counts, "quiet once, and loud once again").toEqual({
			quiet: 1,
			loud: 1,
		});
	});
});

describe("a carried host's conversation", () => {
	it("leaves the windows viewing it a note of where it went", () => {
		const env = { XDG_RUNTIME_DIR: folder };
		const over = carriedNoteOf("01a1", "kestrel", env);

		expect(over.tell(), "noted, with no why").toBeUndefined();
		expect(carriedNoteTo(carriedNotePath("01a1", env))).toBe("kestrel");
	});

	it("takes its note back for a close that failed", () => {
		const env = { XDG_RUNTIME_DIR: folder };
		const over = carriedNoteOf("01a1", "kestrel", env);
		over.tell();
		over.untell();

		expect(existsSync(carriedNotePath("01a1", env)), "the note is gone").toBe(
			false,
		);
	});

	it("says why, leaving no note, where none can be written", () => {
		writeFileSync(join(folder, "pi-carried"), "a file in the folder's place");
		const over = carriedNoteOf("01a1", "kestrel", { XDG_RUNTIME_DIR: folder });

		expect(over.tell()).toMatch(/carried note couldn't be written/);
	});
});

/**
 * A hand-over recording what was done to it, in order; each tell answers
 * the next of `whys`, the last for every tell after.
 */
function recorded(...whys: (string | undefined)[]) {
	const done: string[] = [];
	const over: HandOver = {
		tell: () => {
			done.push("tell");
			return whys.length > 1 ? whys.shift() : whys[0];
		},
		untell: () => done.push("untell"),
		quiet: () => done.push("quiet"),
	};
	return { over, done };
}

describe("closing a carried session with its window kept", () => {
	it("tells its holder, goes quiet, then closes", () => {
		const { over, done } = recorded();
		closeCarried({
			to: "kestrel",
			close: () => done.push("close"),
			unclosed: () => done.push("unclosed"),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		expect(done).toEqual(["tell", "quiet", "close"]);
	});

	it("says why its window closes, before it closes, when its holder can't be told", () => {
		const { over, done } = recorded("its holder couldn't be told the join");
		closeCarried({
			to: "kestrel",
			close: () => done.push("close"),
			unclosed: () => done.push("unclosed"),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		expect(done).toEqual([
			"tell",
			"unhanded: its holder couldn't be told the join",
			"close",
		]);
	});

	it("says why when a close that landed late can't hand its window over again", () => {
		const { over, done } = recorded(
			undefined,
			"its carried note couldn't be written",
		);
		closeCarried({
			to: "kestrel",
			close: (failed, closed) => {
				failed(new Error("the engine is gone"));
				closed();
			},
			unclosed: () => done.push("unclosed"),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		expect(done).toEqual([
			"tell",
			"quiet",
			"untell",
			"unclosed",
			"tell",
			"late",
			"unhanded: its carried note couldn't be written",
		]);
	});

	it("hands its window over again when a close lands late", () => {
		const { over, done } = recorded();
		closeCarried({
			to: "kestrel",
			close: (failed, closed) => {
				failed(new Error("the engine is gone"));
				closed();
			},
			unclosed: () => done.push("unclosed"),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		expect(done).toEqual([
			"tell",
			"quiet",
			"untell",
			"unclosed",
			"tell",
			"late",
			"quiet",
		]);
	});

	it("takes the telling back before saying a close failed", () => {
		const { over, done } = recorded();
		closeCarried({
			to: "kestrel",
			close: (failed) => {
				done.push("close");
				failed(new Error("the engine is gone"));
			},
			unclosed: (why) => done.push(`unclosed: ${why}`),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		expect(done).toEqual([
			"tell",
			"quiet",
			"close",
			"untell",
			"unclosed: the engine is gone",
		]);
	});

	// Said never to have left once its close had failed, the session
	// takes runs here again: a line that it was carried, or its window
	// handed to a join where it never went, would be the newest read.
	it("says nothing, and hands nothing over, where a close that failed lands once the session never left", () => {
		const { over, done } = recorded();
		let lands = () => {};
		const close = closeCarried({
			to: "kestrel",
			close: (failed, closed) => {
				failed(new Error("the engine is gone"));
				lands = closed;
			},
			unclosed: () => done.push("unclosed"),
			closedLate: () => done.push("late"),
			unhanded: (why) => done.push(`unhanded: ${why}`),
			handOver: over,
		});

		close.neverLeft();
		lands();

		expect(done).toEqual(["tell", "quiet", "untell", "unclosed"]);
	});

	it("says no reason for a close that fails past its deadline once the session never left", () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const done: string[] = [];
			let fails = (_error: unknown) => {};
			const closing = () =>
				closeCarried({
					to: "kestrel",
					close: (failed) => {
						fails = failed;
					},
					unclosed: (why) => done.push(`unclosed: ${why}`),
					closedLate: () => done.push("late"),
					unhanded: (why) => done.push(`unhanded: ${why}`),
					closeMs: 1_000,
				});
			const left = closing();
			vi.advanceTimersByTime(1_000);
			fails(new Error("the engine is gone"));
			const stayed = closing();
			vi.advanceTimersByTime(1_000);

			stayed.neverLeft();
			fails(new Error("the engine is gone"));

			expect(left.goneTo(), "one that did leave").toBe("kestrel");
			expect(done).toEqual([
				"unclosed: it hadn't closed after 1 s",
				"unclosed: it failed after its deadline: the engine is gone",
				"unclosed: it hadn't closed after 1 s",
			]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("hands over only where its host has a window to hand", () => {
		const { over } = recorded();
		const asked: string[] = [];

		expect(
			handingOver((to) => {
				asked.push(to);
				return over;
			}, "kestrel"),
		).toEqual({ handOver: over });
		expect(asked).toEqual(["kestrel"]);
		expect(handingOver(() => undefined, "kestrel")).toEqual({});
		expect(handingOver(undefined, "kestrel")).toEqual({});
	});
});
