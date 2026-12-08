/**
 * What a park says on the bus of its session's window: that it is out
 * of sight, once every window its holder shows it in has closed, each
 * found unfocused as it went. The mesh reads it into the presence the
 * park leaves, which is all a node knows of a sleeper. A window that
 * stays open, whatever kept it, says nothing.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Parkable,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import {
	NAMED_PARK_AFTER_MS,
	PARK_NOW_ASK,
	PARK_OUT_OF_SIGHT,
	PARKED_EXIT,
	PARKING,
	parkSwitch,
} from "../../../lib/internal/session/park.ts";
import type { Desk } from "../../../lib/internal/session/park-desktop.ts";
import { installTestHost } from "../../support/session-host.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
/** The process the holder's record says it runs. */
const HELD_PID = 4242;
const SOCKET = "unix:/run/user/1000/pi-sessions/kitty.sock";
/** The window its holder shows it in. */
const WINDOW = {
	terminal: "kitty",
	id: "33",
	within: SOCKET,
	app_id: "pi-session.1",
};
/** A second window its holder shows the session in. */
const OTHER = { ...WINDOW, id: "34", app_id: "pi-session.2" };

let folder: string;
let events: EventBus;
let clock: number;
let exits: number[];
/** What the park said on the bus, in the order it said it. */
let said: unknown[];
/** How much the desktop had been asked by the time the park said it parks. */
let askedByParking: number | undefined;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "park-sight-"));
	events = createEventBus();
	clock = 0;
	exits = [];
	said = [];
	askedByParking = undefined;
	events.on(PARKING, () => said.push("parks"));
	events.on(PARK_OUT_OF_SIGHT, (data) => said.push(data));
	writeFileSync(parkSwitch(folder), `${SESSION}\n`);
	holds([WINDOW]);
	writeFileSync(join(folder, "session.jsonl"), "");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** Its holder's record, naming the windows it shows the session in. */
function holds(windows: readonly unknown[] | undefined): void {
	writeFileSync(
		join(folder, "held.json"),
		JSON.stringify({ pid: HELD_PID, ...(windows ? { windows } : {}) }),
	);
}

const session = (): Parkable => ({
	hasUI: true,
	cwd: "/src/agentic-harness.pi",
	isIdle: () => true,
	hasPendingMessages: () => false,
	shutdown: () => undefined,
	ui: { getEditorText: () => "" },
	sessionManager: {
		getSessionId: () => SESSION,
		getSessionFile: () => join(folder, "session.jsonl"),
	} as unknown as Parkable["sessionManager"],
});

const holder = (): NodeJS.ProcessEnv => ({
	MYCELIUM_WAKE: join(folder, "held.wake"),
	MYCELIUM_AGAIN: join(folder, "held.again"),
});
const onNiri = (): NodeJS.ProcessEnv => ({
	...holder(),
	NIRI_SOCKET: "/run/niri.sock",
});

/**
 * A desktop showing a window of `class` on `workspace`, where 1 is the
 * workspace in sight and 3 is not; `fails` has niri answer nothing,
 * `clicked` has the window focused by the time it would close,
 * `unkept` has the launcher keep no place for it, and `stuck` has kitty
 * close no window, or only not the one of that id. Each window in
 * `also` is shown beside it, out of sight.
 */
function desktop(
	workspace: number,
	given: {
		focused?: boolean;
		class?: string;
		fails?: boolean;
		clicked?: boolean;
		unkept?: boolean;
		stuck?: boolean | string;
		also?: readonly (typeof WINDOW)[];
	} = {},
): { calls: string[]; desk: Desk } {
	const calls: string[] = [];
	events.on(PARKING, () => {
		askedByParking = calls.length;
	});
	const run = (program: string, args: readonly string[]) => {
		const call = [program, ...args].join(" ");
		calls.push(call);
		if (program === "niri" && given.fails) throw new Error("niri is gone");
		if (call === "niri msg --json windows") {
			return JSON.stringify([
				{
					id: 7,
					app_id: given.class ?? WINDOW.app_id,
					workspace_id: workspace,
					is_focused: given.focused ?? false,
				},
				...(given.also ?? []).map(({ app_id }, at) => ({
					id: 8 + at,
					app_id,
					workspace_id: 3,
					is_focused: false,
				})),
			]);
		}
		if (call === "niri msg --json workspaces") {
			return JSON.stringify([
				{ id: 1, is_active: true, is_focused: true, output: "eDP-1" },
				{ id: 3, is_active: false, is_focused: false, output: "eDP-1" },
			]);
		}
		if (call === "niri msg --json focused-window") {
			return given.clicked ? JSON.stringify({ app_id: WINDOW.app_id }) : "null";
		}
		if (program === "qs") return given.unkept ? "no such session" : "kept";
		const id = args.at(-1)?.replace("id:", "");
		if (
			args.includes("close-window") &&
			(given.stuck === true || given.stuck === id)
		) {
			throw new Error("kitty is gone");
		}
		if (call.startsWith(`kitten @ --to ${SOCKET} ls --match id:`)) {
			const shown = [WINDOW, ...(given.also ?? [])].find(
				(window) => window.id === id,
			);
			return JSON.stringify([
				{
					wm_class: shown?.app_id,
					tabs: [{ windows: [{ id: Number(id) }] }],
				},
			]);
		}
		return "";
	};
	return { calls, desk: { run, memory: join(folder, "screen.json") } };
}

const watching = (desk: Desk, env: NodeJS.ProcessEnv = onNiri()) =>
	watch(session(), events, {
		env,
		args: [],
		pid: HELD_PID,
		switchPath: parkSwitch(folder),
		folder,
		now: () => clock,
		exitWith: (code) => exits.push(code),
		clock: false,
		desk,
	});

/** Park by the idle rule, answering what the park said on the bus. */
function parkedByRule(desk: Desk, env?: NodeJS.ProcessEnv): unknown[] {
	const watched = watching(desk, env);
	clock = NAMED_PARK_AFTER_MS;
	expect(watched.look(), "nothing holds the park").toBeUndefined();
	expect(exits, "it parked").toEqual([PARKED_EXIT]);
	return said;
}

/** Park now, as its person asks from outside the window. */
function parkedByHand(desk: Desk): unknown[] {
	watching(desk);
	events.emit(PARK_NOW_ASK, { session: SESSION });
	expect(exits, "it parked").toEqual([PARKED_EXIT]);
	return said;
}

/** A park that said it parks and then that its window is out of sight. */
const OUT_OF_SIGHT = ["parks", { session: SESSION }];
/** A park that said it parks and nothing of its window. */
const NOTHING_OF_SIGHT = ["parks"];

describe("a park under niri", () => {
	it("says its window is out of sight once it has closed it, after saying it parks", () => {
		expect(parkedByRule(desktop(3).desk)).toEqual(OUT_OF_SIGHT);
	});

	it("says so for a park its person asked for too, the window closed all the same", () => {
		expect(parkedByHand(desktop(3).desk)).toEqual(OUT_OF_SIGHT);
	});

	it("asks the desktop nothing before a park its person asked for says it parks", () => {
		parkedByHand(desktop(3).desk);

		// Their asking is the moment: only leaving the screen reads it.
		expect(askedByParking).toBe(0);
	});

	it.each([
		["focused", desktop.bind(undefined, 3, { focused: true })],
		["on a workspace in sight", desktop.bind(undefined, 1, {})],
	])(
		"says nothing of sight for a park its person asked for with its window %s",
		(_, shown) => {
			// Their asking is the moment, so the window stays in front of them.
			expect(parkedByHand(shown().desk)).toEqual(NOTHING_OF_SIGHT);
		},
	);

	it.each([
		[
			"it was clicked into by the time it would close",
			() => desktop(3, { clicked: true }),
		],
		["the launcher kept no place for it", () => desktop(3, { unkept: true })],
		["kitty didn't close it", () => desktop(3, { stuck: true })],
	])(
		"says nothing of sight for a window that stays open since %s",
		(_, shown) => {
			// What the desktop said as the park began is not what a node reads:
			// a window still open may be in front of its person by now.
			expect(parkedByRule(shown().desk)).toEqual(NOTHING_OF_SIGHT);
		},
	);

	it("says so of two windows once both have closed", () => {
		holds([WINDOW, OTHER]);

		expect(parkedByRule(desktop(3, { also: [OTHER] }).desk)).toEqual(
			OUT_OF_SIGHT,
		);
	});

	it("says nothing of sight where one of two windows closed and the other stayed open", () => {
		holds([WINDOW, OTHER]);
		const shown = desktop(3, { also: [OTHER], stuck: OTHER.id });

		expect(parkedByRule(shown.desk)).toEqual(NOTHING_OF_SIGHT);
		expect(
			shown.calls.filter((call) => call.includes("close-window")),
			"the first closed before the second stuck",
		).toHaveLength(2);
	});

	it.each([
		["niri can't be read", () => desktop(3, { fails: true })],
		[
			"niri shows no window of its class",
			() => desktop(3, { class: "another.app" }),
		],
	])("says nothing of sight where %s", (_, shown) => {
		expect(parkedByRule(shown().desk)).toEqual(NOTHING_OF_SIGHT);
	});

	it.each([
		["no windows", []],
		["nothing of windows", undefined],
	])("says nothing of sight where its holder names %s", (_, windows) => {
		holds(windows);

		expect(parkedByRule(desktop(3).desk)).toEqual(NOTHING_OF_SIGHT);
	});
});

describe("a park the desktop is asked nothing of", () => {
	it("says nothing of sight off niri", () => {
		const { calls, desk } = desktop(3);

		expect(parkedByRule(desk, holder())).toEqual(NOTHING_OF_SIGHT);
		expect(calls, "nothing is asked of the desktop").toEqual([]);
	});

	it("says nothing of sight in a host, which keeps its conversations' windows", () => {
		const { calls, desk } = desktop(3);
		const host = installTestHost();
		host.host.park = () => {};
		try {
			const watched = watching(desk);
			clock = NAMED_PARK_AFTER_MS;
			expect(watched.look(), "nothing holds the park").toBeUndefined();
		} finally {
			host.dispose();
		}

		expect(said, "it said it parks, and nothing of sight").toEqual(
			NOTHING_OF_SIGHT,
		);
		expect(calls, "nothing is asked of the desktop").toEqual([]);
	});
});
