/**
 * What a park says on the bus of its session's window: that the desktop
 * put it out of sight, where niri placed every window it shows in and
 * none was focused or on a workspace in sight. The mesh reads it into
 * the presence the park leaves, which is all a node knows of a sleeper.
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
	isParking,
	NAMED_PARK_AFTER_MS,
	PARK_NOW_ASK,
	PARKED_EXIT,
	PARKING,
	type Parking,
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

let folder: string;
let events: EventBus;
let clock: number;
let exits: number[];
let parkings: Parking[];

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "park-sight-"));
	events = createEventBus();
	clock = 0;
	exits = [];
	parkings = [];
	events.on(PARKING, (data) => {
		if (isParking(data)) parkings.push(data);
	});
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
 * workspace in sight and 3 is not; `fails` has niri answer nothing.
 */
function desktop(
	workspace: number,
	given: { focused?: boolean; class?: string; fails?: boolean } = {},
): { calls: string[]; desk: Desk } {
	const calls: string[] = [];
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
			]);
		}
		if (call === "niri msg --json workspaces") {
			return JSON.stringify([
				{ id: 1, is_active: true, is_focused: true, output: "eDP-1" },
				{ id: 3, is_active: false, is_focused: false, output: "eDP-1" },
			]);
		}
		if (call === "niri msg --json focused-window") return "null";
		if (program === "qs") return "kept";
		if (call.startsWith(`kitten @ --to ${SOCKET} ls --match id:`)) {
			return JSON.stringify([
				{ wm_class: WINDOW.app_id, tabs: [{ windows: [{ id: 33 }] }] },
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
function parkedByRule(desk: Desk, env?: NodeJS.ProcessEnv): Parking {
	const watched = watching(desk, env);
	clock = NAMED_PARK_AFTER_MS;
	expect(watched.look(), "nothing holds the park").toBeUndefined();
	return said();
}

/** Park now, as its person asks from outside the window. */
function parkedByHand(desk: Desk): Parking {
	watching(desk);
	events.emit(PARK_NOW_ASK, { session: SESSION });
	return said();
}

function said(): Parking {
	expect(exits, "it parked").toEqual([PARKED_EXIT]);
	expect(parkings, "and said so once").toHaveLength(1);
	return parkings[0] as Parking;
}

describe("a park under niri", () => {
	it("says the desktop put its window out of sight, where it is on a workspace not shown", () => {
		expect(parkedByRule(desktop(3).desk)).toMatchObject({ outOfSight: true });
	});

	it("says so for a park its person asked for too, the window out of sight all the same", () => {
		expect(parkedByHand(desktop(3).desk)).toMatchObject({ outOfSight: true });
	});

	it.each([
		["focused", desktop.bind(undefined, 3, { focused: true })],
		["on a workspace in sight", desktop.bind(undefined, 1, {})],
	])(
		"says nothing of sight for a park its person asked for with its window %s",
		(_, shown) => {
			// Their asking is the moment, so the window stays in front of them.
			expect(parkedByHand(shown().desk)).not.toHaveProperty("outOfSight");
		},
	);

	it.each([
		["niri can't be read", () => desktop(3, { fails: true })],
		[
			"niri shows no window of its class",
			() => desktop(3, { class: "another.app" }),
		],
	])("says nothing of sight where %s", (_, shown) => {
		expect(parkedByRule(shown().desk)).not.toHaveProperty("outOfSight");
	});

	it.each([
		["no windows", []],
		["nothing of windows", undefined],
	])("says nothing of sight where its holder names %s", (_, windows) => {
		holds(windows);

		expect(parkedByRule(desktop(3).desk)).not.toHaveProperty("outOfSight");
	});
});

describe("a park the desktop is asked nothing of", () => {
	it("says nothing of sight off niri", () => {
		const { calls, desk } = desktop(3);

		expect(parkedByRule(desk, holder())).not.toHaveProperty("outOfSight");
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

		expect(parkings, "it said it parks").toHaveLength(1);
		expect(parkings[0]).not.toHaveProperty("outOfSight");
		expect(calls, "nothing is asked of the desktop").toEqual([]);
	});
});
