/**
 * A seat on a room parking as its person asks, through its node: no
 * holder named a wake file for it, so the node names what a wake starts
 * and marks its hold parked, and only then does it say it parks and
 * exit. The idle clock parks no seat there.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	mayPark,
	noteNeverParks,
	OWES_PARK,
	type Parkable,
	ROOM_PARKS_ASKED,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import { installHost } from "../../../lib/core/session/index.ts";
import {
	isParking,
	PARK_NOW_ASK,
	PARK_UNDONE,
	PARKED_EXIT,
	PARKING,
	type ParkNowAsk,
	parkSwitch,
	readParked,
} from "../../../lib/internal/session/park.ts";
import type { keepOwnHold } from "../../../lib/mesh/own-hold.ts";
import { until } from "../../support/until.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" };
/** What its node answers stands once the hold is named and marked. */
const STANDS = "its hold here is marked parked and named";

let folder: string;
let events: EventBus;
let exits: number[];
let said: string[];
let typed: string;
let idle: boolean;
/** Each ask of the node to end the hold, and why it answers it won't. */
let ended: NodeJS.ProcessEnv[];
let endWhy: string | undefined;
/** What the node is asked, in order, with what stood as it was. */
let kept: { command: readonly string[]; cwd: string; marked: boolean }[];
/** What the node answers: what stands, or why it refuses. */
let node: () => Promise<string | undefined>;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "room-park-"));
	events = createEventBus();
	exits = [];
	said = [];
	typed = "";
	idle = true;
	ended = [];
	endWhy = undefined;
	kept = [];
	node = async () => STANDS;
	writeFileSync(join(folder, "session.jsonl"), "");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const session = (): Parkable => ({
	hasUI: true,
	cwd: "/src/agentic-harness.pi",
	isIdle: () => idle,
	hasPendingMessages: () => false,
	shutdown: () => {},
	ui: { getEditorText: () => typed },
	sessionManager: {
		getSessionId: () => SESSION,
		getSessionFile: () => join(folder, "session.jsonl"),
	} as unknown as Parkable["sessionManager"],
});

const keepOwn: typeof keepOwnHold = async ({ command, cwd }) => {
	kept.push({
		command,
		cwd,
		marked: readParked(SESSION, folder) !== undefined || exits.length > 0,
	});
	return node();
};

const watching = (
	env: NodeJS.ProcessEnv = ROOM,
	args: readonly string[] = [],
) =>
	watch(session(), events, {
		env,
		args,
		switchPath: parkSwitch(folder),
		folder,
		now: () => 1_000,
		exitWith: (code) => exits.push(code),
		clock: false,
		say: (line) => said.push(line),
		keepOwn,
		endOwn: async (env) => {
			ended.push(env);
			return endWhy;
		},
	});

/** Whether a session may park, in words a failure can say. */
const may = (...of: Parameters<typeof mayPark>) =>
	mayPark(...of) ? "may park" : "may not";

/** Ask on the bus, as the mesh's pausing does, answering what came back. */
const ask = (check = false): ParkNowAsk => {
	const asked: ParkNowAsk = { session: SESSION, ...(check ? { check } : {}) };
	events.emit(PARK_NOW_ASK, asked);
	return asked;
};

describe("a room's seat parking as its person asks", () => {
	it("has its node name this session and mark its hold, then says it parks and exits", async () => {
		const parking: unknown[] = [];
		events.on(PARKING, (data) => parking.push(data));
		watching(ROOM, ["--model", "a/b", "-e", "./x.ts"]);

		expect(ask()).toEqual({ session: SESSION, parked: true });
		await until("it to exit as parked", () => exits.length > 0);

		expect(kept).toEqual([
			{
				command: ["pi", "--session", SESSION, "--model", "a/b"],
				cwd: "/src/agentic-harness.pi",
				marked: false,
			},
		]);
		expect(exits).toEqual([PARKED_EXIT]);
		expect(readParked(SESSION, folder)).toMatchObject({
			session: SESSION,
			afterMs: 0,
		});
		expect(parking.every(isParking), "it said it parks").toBe(true);
		expect(parking).toHaveLength(1);
	});

	it("names no wake file, in its marker or to the mesh: its node wakes its hold itself", async () => {
		const parking: unknown[] = [];
		events.on(PARKING, (data) => parking.push(data));
		watching();

		ask();
		await until("it to exit as parked", () => exits.length > 0);

		expect(readParked(SESSION, folder)?.wake).toBe("");
		expect(parking).toEqual([{ session: SESSION, addresses: [] }]);
	});

	it("goes on where its node refuses, saying why in its window, and may be asked again", async () => {
		node = async () => {
			throw new Error(
				"its hold here couldn't be marked parked: mycelium said (exit 1): this process runs in no hold here",
			);
		};
		const undone: unknown[] = [];
		events.on(PARK_UNDONE, (data) => undone.push(data));
		const watched = watching();

		expect(ask()).toEqual({ session: SESSION, parked: true });
		await until("it to say why it goes on", () => said.length > 0);

		// It said nothing as parked, so there is nothing to take back.
		expect(undone).toEqual([]);

		expect(said).toEqual([
			"It wasn't parked, and goes on here: its hold here couldn't be marked parked: mycelium said (exit 1): this process runs in no hold here.",
		]);
		expect(exits).toEqual([]);
		expect(readParked(SESSION, folder)).toBeUndefined();

		node = async () => STANDS;
		expect(watched.parkNow(), "asked again").toBeUndefined();
		await until("it to exit as parked", () => exits.length > 0);
	});

	it("answers a second Park, while its node is asked, that it is parking already", async () => {
		let answer: (stands: string) => void = () => {};
		node = () =>
			new Promise((resolve) => {
				answer = resolve;
			});
		watching();

		expect(ask()).toEqual({ session: SESSION, parked: true });
		expect(ask().why).toBe("parking already");
		answer(STANDS);
		await until("it to exit as parked", () => exits.length > 0);

		expect(kept).toHaveLength(1);
	});

	it("says what stands where its node marked the hold and its marker then can't be written", async () => {
		const undone: unknown[] = [];
		events.on(PARK_UNDONE, (data) => undone.push(data));
		watching();
		node = async () => {
			// A file where the marker's folder would be made.
			writeFileSync(join(folder, "parked"), "");
			return STANDS;
		};

		ask();
		await until("it to say why it goes on", () => said.length > 0);

		// What it said as it parked is taken back, so the mesh reads it awake.
		expect(undone).toEqual([{ session: SESSION }]);
		expect(said).toHaveLength(1);
		expect(said[0]).toMatch(new RegExp(`^Not parked yet: .*; ${STANDS}\\.$`));
		expect(exits).toEqual([]);
	});

	it("parks once the turn that began while its node was asked has ended, saying nothing as parked before", async () => {
		const parking: unknown[] = [];
		events.on(PARKING, (data) => parking.push(data));
		const watched = watching();
		node = async () => {
			idle = false;
			return STANDS;
		};

		ask();
		await until("it to say it isn't parked yet", () => said.length > 0);

		expect(said).toEqual([`Not parked yet: a run is under way; ${OWES_PARK}.`]);
		expect(watched.look()).toBe(`a run is under way; ${OWES_PARK}`);
		expect(ask(true)).toEqual({ session: SESSION, check: true, ready: true });
		expect(parking).toEqual([]);
		expect(exits).toEqual([]);
		expect(readParked(SESSION, folder)).toBeUndefined();

		idle = true;
		expect(watched.look()).toBeUndefined();

		expect(exits).toEqual([PARKED_EXIT]);
		expect(parking).toHaveLength(1);
		expect(readParked(SESSION, folder)?.session).toBe(SESSION);
		// Its node marked the hold once, and is not asked again.
		expect(kept).toHaveLength(1);
	});

	it("has its node end the hold where it quits with a park still owed, so that exit is an end", async () => {
		const watched = watching();
		node = async () => {
			idle = false;
			return STANDS;
		};
		ask();
		await until("it to say it isn't parked yet", () => said.length > 0);

		await watched.quitting();
		await watched.quitting();

		expect(ended).toEqual([ROOM]);
		expect(said).toHaveLength(1);
	});

	it("says that its exit parks it where its node won't end a hold it marked", async () => {
		const watched = watching();
		endWhy = "its node didn't answer in 10 s";
		node = async () => {
			idle = false;
			return STANDS;
		};
		ask();
		await until("it to say it isn't parked yet", () => said.length > 0);

		await watched.quitting();

		expect(said[1]).toBe(
			"Its hold is marked parked and its node wouldn't end it (its node didn't answer in 10 s), so this exit parks it and a wake starts this session again.",
		);
	});

	it("asks its node to end nothing at a quit with no park owed", async () => {
		const watched = watching();

		await watched.quitting();

		expect(ended).toEqual([]);
	});

	it("keeps to its holder where one named it a wake file, asking its node nothing", () => {
		watching({ ...ROOM, MYCELIUM_WAKE: join(folder, "wake") });

		ask();

		expect(kept).toEqual([]);
	});

	it("checks without asking its node, and refuses what holds any park", () => {
		watching();

		expect(ask(true)).toEqual({ session: SESSION, check: true, ready: true });
		typed = "half a thought";
		expect(ask().why).toBe("text is typed and unsent");
		expect(kept).toEqual([]);
		expect(exits).toEqual([]);
	});

	it("refuses a seat whose log isn't written, which a wake would start as another conversation", () => {
		rmSync(join(folder, "session.jsonl"));
		watching();

		expect(ask().why).toBe("its log isn't written yet");
		expect(kept).toEqual([]);
	});

	it.each([
		{ how: "its switch says off", env: ROOM, line: "off\n" },
		{ how: "PI_PARK says off", env: { ...ROOM, PI_PARK: "off" }, line: "" },
	])("refuses where $how", ({ env, line }) => {
		writeFileSync(parkSwitch(folder), line);
		watching(env);

		expect(ask().why).toBe("parking is off");
		expect(kept).toEqual([]);
	});

	it("is never parked by the idle clock, whatever the switch says", () => {
		writeFileSync(parkSwitch(folder), `on\n${SESSION}\n`);
		let at = 1_000;
		const watched = watch(session(), events, {
			env: ROOM,
			args: [],
			switchPath: parkSwitch(folder),
			folder,
			now: () => at,
			exitWith: (code) => exits.push(code),
			clock: false,
			keepOwn,
		});

		// A day idle, far past every rule's wait.
		at += 86_400_000;
		expect(watched.look()).toBe(ROOM_PARKS_ASKED);
		expect(kept).toEqual([]);
		expect(exits).toEqual([]);
	});
});

describe("whether a session may ever park", () => {
	it("may on a room with no wake file named, its node keeping its hold", () => {
		expect(may({ hasUI: true }, ROOM)).toBe("may park");
	});

	it("says no awake note that it never parks, on a room", () => {
		expect(noteNeverParks(session(), ROOM, folder), "said so").toBe(false);
	});

	it("may not with neither a wake file nor a worker socket", () => {
		expect(may({ hasUI: true }, {})).toBe("may not");
	});

	it("may not as a subagent on a room", () => {
		expect(may({ hasUI: true }, { ...ROOM, SUBAGENT_RUN_ID: "run" })).toBe(
			"may not",
		);
		expect(may({ hasUI: false }, ROOM)).toBe("may not");
	});

	it("may not in a host that parks none of its conversations alone, on a room or off", () => {
		const uninstall = installHost({
			kind: "pi-durable",
			key: "room-park-host",
			owner: { pid: 101, startedAt: 1000, bootId: "boot", startTicks: 10 },
			holds: () => "idle",
			env: () => {
				throw new Error("no park reads a host's environment");
			},
			hints: () => ({}),
			close: () => {},
			stamp: () => {},
		});

		try {
			expect(may({ hasUI: true }, ROOM)).toBe("may not");
		} finally {
			uninstall();
		}
	});

	it("may not in a host that parks one alone and named it no wake file: the hold is the host's", () => {
		const uninstall = installHost({
			kind: "pi-durable",
			key: "room-park-parking-host",
			owner: { pid: 101, startedAt: 1000, bootId: "boot", startTicks: 10 },
			holds: () => "idle",
			env: () => {
				throw new Error("no park reads a host's environment");
			},
			hints: () => ({}),
			close: () => {},
			stamp: () => {},
			park: () => {},
		});

		try {
			expect(may({ hasUI: true }, ROOM)).toBe("may not");
		} finally {
			uninstall();
		}
	});
});
