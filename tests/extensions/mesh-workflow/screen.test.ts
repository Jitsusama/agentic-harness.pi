/**
 * What a session says of its window in its presence: whether it has its
 * person's focus and since when, heard from its terminal's focus
 * reports, and what a park leaves there for a node to read of a
 * sleeper.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARKING } from "../../../lib/internal/session/park.ts";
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

/** A session drawn to a terminal, and the way to say what that terminal sends. */
async function inTerminal() {
	let heard: ((data: string) => unknown) | undefined;
	const ui = new Proxy(
		{},
		{
			get: (_, name) =>
				name === "onTerminalInput"
					? (handler: (data: string) => unknown) => {
							heard = handler;
							return () => {};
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
	};
}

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

			// Two windows on one conversation report in either order, and a
			// key reaches only the one focused.
			sends(data);

			expect(screenSaid(from)).toEqual({ focused: true });
		},
	);

	it("takes a key as focus after a reload, its terminal known to report by what it said before", async () => {
		const from = Date.now();
		const { sends, restart } = await inTerminal();
		sends(FOCUS_OUT);

		// Focus that came back while nothing listened is never reported.
		await restart();
		sends(KEY);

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
	it("says its window lost focus, since the park, where the desktop put it out of sight", async () => {
		const from = Date.now();
		const { emit } = await startSession();

		emit(PARKING, { session, addresses: [], outOfSight: true });

		expect(presence()?.state).toBe("parked");
		expect(screenSaid(from)).toEqual({ focused: false });
	});

	it("keeps the time it lost focus where that was heard before the park", async () => {
		const { sends, emit } = await inTerminal();
		sends(FOCUS_OUT);
		const since = presence()?.screen?.since;
		// A real pause: a park in the same millisecond would hide a move.
		await new Promise((resolve) => setTimeout(resolve, 5));

		emit(PARKING, { session, addresses: [], outOfSight: true });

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

		emit(PARKING, {
			session: "another-session",
			addresses: [],
			outOfSight: true,
		});

		expect(presence(), "it is on the mesh").toBeDefined();
		expect(presence()).not.toHaveProperty("screen");
	});
});
