/**
 * What a session says of its window in its presence: whether it has its
 * person's focus and since when, heard from its terminal's focus
 * reports, and what a park leaves there for a node to read of a
 * sleeper.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	PARK_OUT_OF_SIGHT,
	PARK_UNDONE,
	PARKING,
} from "../../../lib/internal/session/park.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { FOCUS_IN, FOCUS_OUT } from "../../../lib/ui/terminal-reports.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** A key, as a terminal sends one. */
const KEY = "a";
/** A mouse button going down, and the pointer passing over with none held. */
const CLICK = "\x1b[<0;10;5M";
const POINTER_OVER = "\x1b[<35;10;5M";
/** The terminal answering pi's question of its cell size. */
const CELL_SIZE = "\x1b[6;20;10t";

/**
 * A session drawn to a terminal, and the way to say what that terminal
 * sends: now, or the moment the session next listens to it.
 */
async function inTerminal() {
	let heard: ((data: string) => unknown) | undefined;
	let asItListens: string | undefined;
	const ui = new Proxy(
		{},
		{
			get: (_, name) =>
				name === "onTerminalInput"
					? (handler: (data: string) => unknown) => {
							heard = handler;
							if (asItListens !== undefined) handler(asItListens);
							asItListens = undefined;
							return () => {
								if (heard === handler) heard = undefined;
							};
						}
					: () => undefined,
		},
	);
	const started = await startSession({}, { hasUI: true, ui });
	return {
		...started,
		sends: (data: string) => {
			expect(heard, "it listens to its terminal").toBeDefined();
			heard?.(data);
		},
		/** The terminal sends `data` as the session starts listening again. */
		sendsAsItListens: (data: string) => {
			asItListens = data;
		},
		/** The session reloads: it ends to start again in its process. */
		reloads: async () => {
			await started.fire("session_shutdown", { reason: "reload" });
			expect(heard, "nothing listens between the two").toBeUndefined();
			await started.restart();
		},
	};
}

/** Another terminal takes over showing the session, as one joining it does. */
const joins = () => process.stdout.emit("resize");

const presence = () =>
	createPresences(join(fixture.paths.mesh, "presence")).of(session);

/** What its presence says of its window, the time held to a span. */
function screenSaid(from: number): { focused: boolean } | undefined {
	const screen = presence()?.screen;
	if (screen === undefined) return undefined;
	const since = Date.parse(screen.since);
	expect(since, "since the report").toBeGreaterThanOrEqual(from);
	expect(since, "and no later than now").toBeLessThanOrEqual(Date.now());
	return { focused: screen.focused };
}

describe("a session drawn to a terminal", () => {
	it("keeps the no focus its terminal reported through the clock's looks, with no host to ask", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		try {
			const { sends } = await inTerminal();
			sends(FOCUS_IN);
			sends(FOCUS_OUT);

			vi.advanceTimersByTime(3 * 60_000);

			expect(presence()).toMatchObject({ screen: { focused: false } });
		} finally {
			vi.useRealTimers();
		}
	});

	it("says nothing of its window until the terminal reports focus, whatever is typed", async () => {
		const { sends } = await inTerminal();

		sends(KEY);
		sends(CLICK);

		// A terminal that reports no focus never says it left, so a key
		// would read as focus kept for good.
		expect(presence(), "it is on the mesh").toBeDefined();
		expect(presence()).not.toHaveProperty("screen");
	});

	it("says it has focus when the terminal reports it, and that it lost it when it leaves", async () => {
		const from = Date.now();
		const { sends } = await inTerminal();

		sends(FOCUS_IN);
		expect(screenSaid(from)).toEqual({ focused: true });

		sends(FOCUS_OUT);
		expect(screenSaid(from)).toEqual({ focused: false });
	});

	it("keeps the time it lost focus while the terminal says so again", async () => {
		const { sends } = await inTerminal();
		sends(FOCUS_OUT);
		const since = presence()?.screen?.since;

		// A real pause: the time is read off the clock as input arrives,
		// and a second report in the same millisecond would hide a move.
		await new Promise((resolve) => setTimeout(resolve, 5));
		sends(FOCUS_OUT);

		expect(since, "said at the first report").toBeDefined();
		expect(presence()?.screen?.since).toBe(since);
	});

	it.each([
		["a key", KEY],
		["a click", CLICK],
	])(
		"takes %s as focus once the terminal has reported any",
		async (_, data) => {
			const from = Date.now();
			const { sends } = await inTerminal();
			sends(FOCUS_OUT);

			// A key reaches only the window focused.
			sends(data);

			expect(screenSaid(from)).toEqual({ focused: true });
		},
	);

	it("keeps what it said through a reload, and takes a key as focus after it", async () => {
		const from = Date.now();
		const { sends, reloads } = await inTerminal();
		sends(FOCUS_OUT);
		const since = presence()?.screen?.since;

		await reloads();
		expect(presence()?.screen, "through the reload").toEqual({
			focused: false,
			since,
		});

		// Its terminal is known to report by what it said before.
		sends(KEY);
		expect(screenSaid(from)).toEqual({ focused: true });
	});

	it("says the focus its terminal reported as it reloaded, before it was on the mesh again", async () => {
		const from = Date.now();
		const { sends, sendsAsItListens, reloads } = await inTerminal();
		sends(FOCUS_OUT);

		// Its person comes back to the window while it reloads: dropped,
		// the reload would carry over that they had left.
		sendsAsItListens(FOCUS_IN);
		await reloads();

		expect(screenSaid(from)).toEqual({ focused: true });
	});

	it("says nothing of a window it had lost focus in once another terminal may show it", async () => {
		const { sends } = await inTerminal();
		sends(FOCUS_OUT);

		// A held session's window closed and another joined: the new one
		// reports no focus until it changes, and may be in front of its person.
		joins();

		expect(presence(), "it is on the mesh").toBeDefined();
		expect(presence()).not.toHaveProperty("screen");

		// Nor does a key count, until the terminal there reports focus.
		sends(KEY);
		expect(presence()).not.toHaveProperty("screen");
	});

	it("hears resizes once, however often it reloads", async () => {
		const before = process.stdout.listenerCount("resize");
		const { fire, restart } = await inTerminal();
		const hearing = () => process.stdout.listenerCount("resize") - before;
		expect(hearing(), "as it runs").toBe(1);

		// What starts next is made afresh, so only its end can stop it.
		await fire("session_shutdown", { reason: "reload" });
		expect(hearing(), "once it has ended").toBe(0);

		await restart();
		expect(hearing(), "started again").toBe(1);
	});

	it("keeps saying it has focus as its window is resized", async () => {
		const from = Date.now();
		const { sends } = await inTerminal();
		sends(FOCUS_IN);

		joins();

		expect(screenSaid(from)).toEqual({ focused: true });
	});

	it.each([
		["the pointer passing over", POINTER_OVER],
		["the terminal answering pi", CELL_SIZE],
	])("takes %s as no focus", async (_, data) => {
		const from = Date.now();
		const { sends } = await inTerminal();
		sends(FOCUS_OUT);

		sends(data);

		expect(screenSaid(from)).toEqual({ focused: false });
	});
});

describe("a session with no terminal", () => {
	it("says nothing of a window", async () => {
		await startSession();

		expect(presence(), "it is on the mesh").toBeDefined();
		expect(presence()).not.toHaveProperty("screen");
	});
});

describe("a session parking", () => {
	it("says its window lost focus, since the park, once the park says it is out of sight", async () => {
		const from = Date.now();
		const { emit } = await startSession();

		emit(PARKING, { session, addresses: [] });
		emit(PARK_OUT_OF_SIGHT, { session });

		expect(presence()?.state).toBe("parked");
		expect(screenSaid(from)).toEqual({ focused: false });
	});

	it("keeps the time it lost focus where that was heard before the park", async () => {
		const { sends, emit } = await inTerminal();
		sends(FOCUS_OUT);
		const since = presence()?.screen?.since;
		// A real pause: a park in the same millisecond would hide a move.
		await new Promise((resolve) => setTimeout(resolve, 5));

		emit(PARKING, { session, addresses: [] });
		emit(PARK_OUT_OF_SIGHT, { session });

		expect(since, "said at the report").toBeDefined();
		expect(presence()).toMatchObject({
			state: "parked",
			screen: { focused: false, since },
		});
	});

	it("says the last focus heard where its window stays, so a node's default never speaks for a window left open", async () => {
		const from = Date.now();
		const { sends, emit } = await inTerminal();
		sends(FOCUS_IN);

		// His own Park, or a desktop that says nothing: the window stays.
		emit(PARKING, { session, addresses: [] });

		expect(presence()?.state).toBe("parked");
		expect(screenSaid(from)).toEqual({ focused: true });
	});

	it("says nothing where neither the desktop nor the terminal said", async () => {
		const { emit } = await startSession();

		emit(PARKING, { session, addresses: [] });

		expect(presence()?.state).toBe("parked");
		expect(presence()).not.toHaveProperty("screen");
	});

	it("says nothing of a window for another session's park", async () => {
		const { emit } = await startSession();

		emit(PARKING, { session: "another-session", addresses: [] });
		emit(PARK_OUT_OF_SIGHT, { session: "another-session" });

		expect(presence(), "it is on the mesh").toBeDefined();
		expect(presence()).not.toHaveProperty("screen");
	});
});

describe("a park taken back", () => {
	it("says nothing of its window again, where it said nothing before the park", async () => {
		const { sends, emit } = await inTerminal();
		emit(PARKING, { session, addresses: [] });
		emit(PARK_OUT_OF_SIGHT, { session });

		emit(PARK_UNDONE, { session });

		expect(presence()?.state, "awake again").not.toBe("parked");
		expect(presence()).not.toHaveProperty("screen");

		// Nor did the park make its terminal one known to report focus.
		sends(KEY);
		expect(presence()).not.toHaveProperty("screen");
	});

	it("says what its terminal last said, with the time it said it", async () => {
		const { sends, emit } = await inTerminal();
		sends(FOCUS_IN);
		const before = presence()?.screen;
		// A real pause: a park in the same millisecond would hide a move.
		await new Promise((resolve) => setTimeout(resolve, 5));
		emit(PARKING, { session, addresses: [] });
		emit(PARK_OUT_OF_SIGHT, { session });

		emit(PARK_UNDONE, { session });

		expect(before, "said at the report").toMatchObject({ focused: true });
		expect(presence()?.state, "awake again").not.toBe("parked");
		expect(presence()?.screen).toEqual(before);
	});
});
