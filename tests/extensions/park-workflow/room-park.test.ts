/**
 * A seat on a room parking as its person asks, through its node: no
 * holder named a wake file for it, so the node names what a wake starts
 * and marks its hold parked, and only then does it say it parks and
 * exit. The idle clock parks no seat there.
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
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	mayPark,
	noteNeverParks,
	OWES_PARK,
	type Parkable,
	ROOM_KEEPS_NONE,
	ROOM_PARKS_ASKED,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import { installHost } from "../../../lib/core/session/index.ts";
import { START_MISSES } from "../../../lib/internal/reload/laid.ts";
import {
	type HolderSteers,
	isParking,
	NAMED_PARK_AFTER_MS,
	PARK_ASK,
	PARK_NOW_ASK,
	PARK_UNDONE,
	PARKED_EXIT,
	PARKING,
	type ParkAsk,
	type ParkNowAsk,
	parkSwitch,
	RESTART_ASK,
	type RestartAsk,
	readParked,
} from "../../../lib/internal/session/park.ts";
import { CALL_VARIABLE } from "../../../lib/internal/shell/reap.ts";
import type { keepOwnHold } from "../../../lib/mesh/own-hold.ts";
import { quietFor, until } from "../../support/until.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
/** A room whose launcher keeps a seat's conversation across a start. */
const ROOM = {
	MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock",
	PI_ROOM_KEEPS_SESSIONS: "1",
};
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
/** The folder the seat's log lies in: the one a start reads, or beneath it. */
let lies: string;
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
	lies = folder;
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
		getSessionFile: () => join(lies, "session.jsonl"),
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
		startReads: folder,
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

	it("waits, with a park owed, on what another extension refuses a park for", async () => {
		let carrying = false;
		events.on(PARK_ASK, (data) => {
			if (carrying)
				(data as ParkAsk).refusals.push("its work is being carried");
		});
		const watched = watching();
		node = async () => {
			carrying = true;
			return STANDS;
		};

		ask();
		await until(
			"it to park or say why not yet",
			() => said.length > 0 || exits.length > 0,
		);

		expect(said).toEqual([
			`Not parked yet: its work is being carried; ${OWES_PARK}.`,
		]);
		expect(exits).toEqual([]);

		carrying = false;
		expect(watched.look()).toBeUndefined();
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("parks at its person's next Park where its marker couldn't be written, not half an hour on", async () => {
		const watched = watching();
		node = async () => {
			// A file where the marker's folder would be made.
			writeFileSync(join(folder, "parked"), "");
			return STANDS;
		};
		ask();
		await until("it to say why it goes on", () => said.length > 0);
		rmSync(join(folder, "parked"));

		// The clock's look still waits out the failure; the park stays owed.
		expect(watched.look()).toMatch(/^its last park failed/);
		expect(exits).toEqual([]);

		expect(ask()).toEqual({ session: SESSION, parked: true });
		expect(exits).toEqual([PARKED_EXIT]);
		// Its node marked the hold once, and is not asked again.
		expect(kept).toHaveLength(1);
	});

	it("does nothing more where its watch was stopped while its node was asked", async () => {
		let answer: (stands: string) => void = () => {};
		node = () =>
			new Promise((resolve) => {
				answer = resolve;
			});
		const watched = watching();
		ask();

		watched.stop();
		answer(STANDS);
		await quietFor(5, 4);

		expect(exits).toEqual([]);
		expect(said).toEqual([]);
		expect(readParked(SESSION, folder)).toBeUndefined();
	});

	it("says nothing of a refusal that comes once its watch was stopped", async () => {
		let refuse: (why: Error) => void = () => {};
		node = () =>
			new Promise((_, reject) => {
				refuse = reject;
			});
		const watched = watching();
		ask();

		watched.stop();
		refuse(new Error("its hold here couldn't be marked parked: no hold"));
		await quietFor(5, 4);

		expect(said).toEqual([]);
	});

	it("keeps why its node refused in what it says of itself, until its person asks again", async () => {
		node = async () => {
			throw new Error("its hold here couldn't be marked parked: no hold");
		};
		const watched = watching();
		ask();
		await until("it to say why it goes on", () => said.length > 0);

		expect(watched.look()).toBe(
			`${ROOM_PARKS_ASKED}; its last wasn't made: its hold here couldn't be marked parked: no hold`,
		);

		node = async () => STANDS;
		ask();
		await until("it to exit as parked", () => exits.length > 0);
	});

	it("has its node end the hold where it quits while its node is still asked, whatever it then answers", async () => {
		let answer: (stands: string) => void = () => {};
		node = () =>
			new Promise((resolve) => {
				answer = resolve;
			});
		const watched = watching();
		ask();

		await watched.quitting();
		watched.stop();
		answer(STANDS);
		await quietFor(5, 4);

		expect(ended).toEqual([ROOM]);
		expect(exits).toEqual([]);
	});

	it("leaves a quit alone where its node was asked to start it again at once, which that exit does", async () => {
		const watched = watching();
		node = async () => {
			idle = false;
			return STANDS;
		};
		ask();
		await until("it to say it isn't parked yet", () => said.length > 0);
		const restart: RestartAsk = {
			session: SESSION,
			sessionFile: join(folder, "session.jsonl"),
			restarting: true,
		};
		events.emit(RESTART_ASK, restart);

		await watched.quitting();
		expect(ended).toEqual([]);

		// It stayed up after all, as its follower says: a quit is a quit.
		restart.restarting = false;
		await watched.quitting();
		expect(ended).toEqual([ROOM]);
	});

	it("asks no end as a park that was made exits", async () => {
		const watched = watching();
		ask();
		await until("it to exit as parked", () => exits.length > 0);

		await watched.quitting();

		expect(ended).toEqual([]);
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

	it("keeps to its holder where its record names this very pi, asking its node nothing", async () => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({ pid: process.pid }),
		);
		watching({
			...ROOM,
			PI_PARK: "on",
			MYCELIUM_WAKE: join(folder, "held.wake"),
			MYCELIUM_AGAIN: join(folder, "held.again"),
		});

		expect(ask()).toEqual({ session: SESSION, parked: true });
		await until("it to exit as parked", () => exits.length > 0);

		expect(kept).toEqual([]);
		expect(readParked(SESSION, folder)?.wake, "its holder wakes it").toBe(
			join(folder, "held.wake"),
		);
		expect(existsSync(join(folder, "held.again")), "its holder is told").toBe(
			true,
		);
	});

	it("refuses a restart on a room whose hold names an again file, writing none of the hold's files", () => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({ pid: process.pid + 1 }),
		);
		writeFileSync(join(folder, "fresh.jsonl"), "");
		const restarts: string[] = [];
		const watched = watch(session(), events, {
			env: {
				...ROOM,
				PI_PARK: "on",
				MYCELIUM_WAKE: join(folder, "held.wake"),
				MYCELIUM_AGAIN: join(folder, "held.again"),
			},
			args: [],
			switchPath: parkSwitch(folder),
			folder,
			now: () => 1_000,
			exitWith: (code) => exits.push(code),
			restartWith: (file) => restarts.push(file),
			setExitCode: (code) => exits.push(code),
			clock: false,
			say: (line) => said.push(line),
			keepOwn,
		});

		expect(watched.restartInto(join(folder, "fresh.jsonl"), true)).toBe(
			"its holder would start it on the log it left",
		);
		expect(
			["held.again", "held.wake"].filter((file) =>
				existsSync(join(folder, file)),
			),
			"the hold's files",
		).toEqual([]);
		expect(restarts, "no restart was made").toEqual([]);
		expect(exits).toEqual([]);
	});

	// The hold's steers file lies in the node's own folder of holds, which
	// a room's seat can't write; its node wakes the hold for a steer itself.
	it.each([
		["writes", false],
		["rewrites", true],
	])(
		"%s no steers file its hold names, parking through its node",
		async (_what, stood) => {
			const steers = join(folder, "held.steers");
			if (stood) writeFileSync(steers, "{}");
			events.on(PARKING, (data) => {
				(data as { steers?: HolderSteers }).steers = {
					inboxes: ["/state/steer/85PKB2"],
					wakes: { acts: ["close"], talk: true, resumeWithWords: true },
				};
			});
			watching({ ...ROOM, MYCELIUM_STEERS: steers });

			ask();
			await until("it to exit as parked", () => exits.length > 0);

			expect(existsSync(steers), "the file as it stood").toBe(stood);
			expect(stood ? readFileSync(steers, "utf8") : "", "what it held").toBe(
				stood ? "{}" : "",
			);
		},
	);

	it("asks its node once where the clock's park of a seat the switch names is refused, not at every look", async () => {
		writeFileSync(parkSwitch(folder), `${SESSION}\n`);
		node = async () => {
			throw new Error("its node wouldn't name what a wake starts it with");
		};
		let at = 1_000;
		const watched = watch(session(), events, {
			env: ROOM,
			args: [],
			switchPath: parkSwitch(folder),
			folder,
			now: () => at,
			exitWith: (code) => exits.push(code),
			clock: false,
			say: (line) => said.push(line),
			keepOwn,
		});
		at += NAMED_PARK_AFTER_MS;
		watched.look();
		await until("it to say why it goes on", () => said.length > 0);

		at += 60_000;
		const why = watched.look();
		await quietFor(5, 4);

		expect(why).toContain(
			"its last park failed, so it tries again half an hour on: its node wouldn't name what a wake starts it with",
		);
		expect(kept, "its node was asked once").toHaveLength(1);
		expect(said, "its window was told once").toHaveLength(1);
		expect(exits).toEqual([]);
	});

	// Room C, 7 December: its hold named a wake file and ran the seat
	// through the room's fence program, pid 2 in a pid space of its own,
	// so the holder's record never named it and no seat there parked.
	it("parks through its node where a holder named it a wake file but runs it through another program", async () => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({ pid: process.pid + 1 }),
		);
		watching({
			...ROOM,
			MYCELIUM_WAKE: join(folder, "held.wake"),
			MYCELIUM_AGAIN: join(folder, "held.again"),
			MYCELIUM_PARKED: join(folder, "held.parked"),
		});

		expect(ask()).toEqual({ session: SESSION, parked: true });
		await until("it to exit as parked", () => exits.length > 0);

		expect(kept, "its node was asked once").toHaveLength(1);
		expect(exits).toEqual([PARKED_EXIT]);
		expect(readParked(SESSION, folder)?.wake, "its node wakes it").toBe("");
		expect(
			[".wake", ".again", ".parked"].filter((file) =>
				existsSync(join(folder, `held${file}`)),
			),
			"its holder's own files, which it may not even reach",
		).toEqual([]);
	});

	it("parks through its node where the wake file's record can't be read at all", async () => {
		watching({ ...ROOM, MYCELIUM_WAKE: join(folder, "held.wake") });

		expect(ask()).toEqual({ session: SESSION, parked: true });
		await until("it to exit as parked", () => exits.length > 0);

		expect(kept, "its node was asked once").toHaveLength(1);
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

	it("refuses a seat a carry brought, whose wake wouldn't find its conversation", () => {
		lies = join(folder, "--world-trees-a-tree--");
		mkdirSync(lies);
		writeFileSync(join(lies, "session.jsonl"), "");
		watching();

		expect(ask().why).toBe(START_MISSES);
		expect(ask(true)).toEqual({
			session: SESSION,
			check: true,
			why: START_MISSES,
		});
		expect(kept).toEqual([]);
		expect(exits).toEqual([]);
	});

	it("parks that seat off a room, where its host wakes it from its log", () => {
		lies = join(folder, "--world-trees-a-tree--");
		mkdirSync(lies);
		writeFileSync(join(lies, "session.jsonl"), "");
		watching({});

		expect(ask().why).not.toBe(START_MISSES);
	});

	it("refuses on a room that keeps no conversation across a start, which a wake would open empty", () => {
		watching({ MYCELIUM_WORKER_SOCKET: ROOM.MYCELIUM_WORKER_SOCKET });

		expect(ask().why).toBe(ROOM_KEEPS_NONE);
		expect(ask(true)).toEqual({
			session: SESSION,
			check: true,
			why: ROOM_KEEPS_NONE,
		});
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

	it("is parked by the idle clock where the switch names it, which proves a wake on one seat", async () => {
		writeFileSync(parkSwitch(folder), `${SESSION}\n`);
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

		at += NAMED_PARK_AFTER_MS - 1;
		watched.look();
		expect(kept, "short of a named session's wait").toEqual([]);

		at += 1;
		expect(watched.look(), "once it is due").toBeUndefined();
		await until("it to exit as parked", () => exits.length > 0);
		expect(kept, "its node was asked once").toHaveLength(1);
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("is never parked by the idle clock where the switch only says on", () => {
		writeFileSync(parkSwitch(folder), "on\n");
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

	it("may not as a pi a seat's command started, whose park would mark the seat's hold", () => {
		expect(may({ hasUI: true }, { ...ROOM, [CALL_VARIABLE]: "call" })).toBe(
			"may not",
		);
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
