/**
 * Watching a session for the still moment it may park, and parking it.
 *
 * Long because parking, closing its window, starting again on a fresh
 * log and why a session stays awake all drive one watcher through the
 * same fake session and clock, which splitting would copy into each.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	AssistantMessage,
	ToolResultMessage,
} from "@earendil-works/pi-ai";
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	replaceInPlace,
	restartEnvironment,
} from "../../../extensions/park-workflow/restart.ts";
import {
	judgedEntry,
	PERSON_HOLDS_MS,
	PERSON_SPOKE,
	spokeEntry,
} from "../../../extensions/park-workflow/spoke.ts";
import {
	HOST_PARKS,
	heedTurnEnds,
	KEPT_BY_LINE,
	mayPark,
	noteNeverParks,
	type Parkable,
	UNWATCHED_MS,
	type WatchOptions,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import { RUN_UNDER_WAY } from "../../../lib/internal/session/free.ts";
import {
	awakePath,
	BACKGROUND_PARK_AFTER_MS,
	EASE_LASTS_MS,
	EASED_PARK_AFTER_MS,
	easePath,
	flagsLost,
	isParkAsk,
	isParking,
	NAMED_PARK_AFTER_MS,
	OLD_PARK_AFTER_MS,
	OLD_PI_MS,
	opensOnlyItself,
	PARK_AFTER_MS,
	PARK_ASK,
	PARK_SAID_ENV,
	PARKED_EXIT,
	PARKING,
	parkSwitch,
	RESTART_ASK,
	type RestartAsk,
	readParked,
	readWakes,
	SESSION_WOKEN,
	takeBackRestartPark,
	WAKES_KEPT_MS,
	writeAwake,
	writeParked,
} from "../../../lib/internal/session/park.ts";
import { CALLS_WATCHED_MS } from "../../../lib/internal/shell/carried.ts";
import { WRITING } from "../../../lib/internal/write-whole.ts";
import { announceJobHost } from "../../../lib/jobs/index.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { installTestHost } from "../../support/session-host.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";

/** A model's answer, as pi ends its message. */
const ANSWER: AssistantMessage = {
	role: "assistant",
	content: [{ type: "text", text: "done" }],
	api: "anthropic-messages",
	provider: "test",
	model: "test",
	usage: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	},
	stopReason: "stop",
	timestamp: 0,
};

/** A tool's answer, as pi ends its message. */
const TOOL_RESULT: ToolResultMessage = {
	role: "toolResult",
	toolCallId: "call",
	toolName: "bash",
	content: [{ type: "text", text: "ok" }],
	isError: false,
	timestamp: 0,
};
/** The process the holder's record says it runs. */
const HELD_PID = 4242;

let folder: string;
let events: EventBus;
let clock: number;
let shutdowns: number;
let exits: number[];
let typed: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "park-watch-"));
	events = createEventBus();
	clock = 0;
	shutdowns = 0;
	exits = [];
	typed = "";
	writeFileSync(parkSwitch(folder), `${SESSION}\n`);
	writeFileSync(join(folder, "held.json"), JSON.stringify({ pid: HELD_PID }));
	writeFileSync(logOf(), "");
});

/** The session's log, written as pi writes it at its first answer. */
const logOf = () => join(folder, "session.jsonl");
/** The marker an earlier park of this session left, logged at `sessionFile`. */
const parkedBefore = (
	sessionFile = "/logs/session.jsonl",
	parkedAt = "2026-11-06T16:00:00.000Z",
) =>
	writeParked(
		{
			session: SESSION,
			sessionFile,
			cwd: "/src",
			addresses: [],
			parkedAt,
			pid: 1,
			wake: join(folder, "held.wake"),
		},
		folder,
	);

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const session = (over: Partial<Parkable> = {}): Parkable => ({
	hasUI: true,
	cwd: "/src/agentic-harness.pi",
	isIdle: () => true,
	hasPendingMessages: () => false,
	shutdown: () => {
		shutdowns += 1;
	},
	ui: { getEditorText: () => typed },
	sessionManager: {
		getSessionId: () => SESSION,
		getSessionFile: () => logOf(),
	} as unknown as Parkable["sessionManager"],
	...over,
});

const holder = () => ({
	MYCELIUM_WAKE: join(folder, "held.wake"),
	MYCELIUM_AGAIN: join(folder, "held.again"),
});

const watching = (
	ctx: Parkable = session(),
	env: NodeJS.ProcessEnv = holder(),
	args: readonly string[] = [],
	// Linux unless a case says otherwise, so a Mac runner reads every case
	// as CI does: a background host never parks on its own on macOS. Null
	// names none, leaving watch to read the process's, as parking does.
	platform: NodeJS.Platform | null = "linux",
	more: Partial<WatchOptions> = {},
) =>
	watch(ctx, events, {
		...more,
		env,
		args,
		...(platform === null ? {} : { platform }),
		pid: HELD_PID,
		switchPath: parkSwitch(folder),
		folder,
		now: () => clock,
		exitWith: (code) => exits.push(code),
		clock: false,
	});

describe("parking a session", () => {
	it("parks a pi over a day old sooner, so its wake starts a fresh one", () => {
		writeFileSync(parkSwitch(folder), "on\n");
		const aged = (startedAt: number) =>
			watch(session(), events, {
				env: holder(),
				args: [],
				pid: HELD_PID,
				switchPath: parkSwitch(folder),
				folder,
				now: () => clock,
				startedAt,
				exitWith: (code) => exits.push(code),
				clock: false,
			});
		expect(OLD_PARK_AFTER_MS, "sooner than the usual wait").toBeLessThan(
			PARK_AFTER_MS,
		);
		// Both are watched from now, and looked at once idle long enough.
		const young = aged(OLD_PARK_AFTER_MS - OLD_PI_MS + 1);
		const old = aged(OLD_PARK_AFTER_MS - OLD_PI_MS);
		clock = OLD_PARK_AFTER_MS;
		expect(young.look(), "a day short, it waits as usual").toBe(
			"not idle long enough",
		);
		young.stop();
		expect(old.look(), "a day old, it parks").toBeUndefined();
		expect(old.endedItsProcess(), "parked, it ended pi").toBe(true);
	});

	it("parks one idle past its time, with what the mesh says of it, exiting for its holder", () => {
		const wakes: (string | undefined)[] = [];
		events.on(PARKING, (data) => {
			if (!isParking(data)) return;
			wakes.push(data.wake);
			data.addresses = ["85PKB2", "8859FF67"];
			data.quest = "QEST-20261025-85PKB2";
		});
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS - 1;
		expect(watched.look()).toBe("not idle long enough");
		expect(watched.endedItsProcess(), "awake, it ended nothing").toBe(false);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(watched.endedItsProcess(), "parked, it ended pi").toBe(true);
		expect(readParked(SESSION, folder)).toMatchObject({
			session: SESSION,
			sessionFile: logOf(),
			cwd: "/src/agentic-harness.pi",
			addresses: ["85PKB2", "8859FF67"],
			quest: "QEST-20261025-85PKB2",
			wake: join(folder, "held.wake"),
		});
		// The mesh is told the wake too, to say in its presence.
		expect(wakes).toEqual([join(folder, "held.wake")]);
		expect(exits).toEqual([PARKED_EXIT]);
		expect(shutdowns).toBe(1);
		// Asked again before pi has gone, it doesn't park twice.
		expect(watched.look()).toBe("parking already");
		expect(shutdowns).toBe(1);
	});

	// 21 November, P10876: parked, its exit hung on a name lookup and
	// ended by a signal, so its holder, seeing no 75, let the window go.
	it("tells a holder that names a file for it that the run parked, before pi ends", () => {
		const parked = join(folder, "held.parked");
		const saidAtExit: boolean[] = [];
		let refusing = true;
		events.on(PARK_ASK, (data) => {
			if (refusing && isParkAsk(data)) data.refusals.push("a run is on");
		});
		const watched = watch(session(), events, {
			env: { ...holder(), MYCELIUM_PARKED: parked },
			args: [],
			pid: HELD_PID,
			switchPath: parkSwitch(folder),
			folder,
			now: () => clock,
			exitWith: (code) => {
				saidAtExit.push(existsSync(parked));
				exits.push(code);
			},
			clock: false,
		});
		clock = NAMED_PARK_AFTER_MS - 1;
		expect(watched.look()).toBe("not idle long enough");
		expect(existsSync(parked), "awake, it says nothing").toBe(false);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("a run is on");
		expect(existsSync(parked), "refused when due, it says nothing").toBe(false);
		refusing = false;
		expect(watched.look()).toBeUndefined();
		expect(readFileSync(parked, "utf8"), "parked, it says so").toBe("");
		expect(saidAtExit, "said before pi's exit is set").toEqual([true]);
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("names its holder the command that opens its log, to wake with", () => {
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
		).toEqual(["pi", "--session", logOf()]);
	});

	// 10 November: a restart of old idle sessions was refused for most of
	// them, since their holders had started them with --model.
	it("gives its holder the model flags it was started with, to wake with", () => {
		const watched = watching(session(), holder(), [
			"--session",
			SESSION,
			"--model",
			"anthropic/claude-opus-5-5:high",
			"--thinking=high",
			"--",
			"hi",
		]);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
		).toEqual([
			"pi",
			"--session",
			logOf(),
			"--model",
			"anthropic/claude-opus-5-5:high",
			"--thinking=high",
		]);
	});

	// 11 November: started fenced and through the spawner, 85PKB2 came
	// back from its park with neither, since its holder runs the command
	// in its own environment.
	it("gives its holder the fence and the spawner it was started with, to wake with", () => {
		const watched = watching(session(), {
			...holder(),
			PI_SANDBOX: "fence",
			PI_SPAWNER: "on",
		});
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
		).toEqual([
			"env",
			"PI_SANDBOX=fence",
			"PI_SPAWNER=on",
			"pi",
			"--session",
			logOf(),
		]);
	});

	it("stays while its log isn't written, which pi does at its first answer", () => {
		rmSync(logOf());
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("its log isn't written yet");
		expect(shutdowns).toBe(0);
	});

	it("stays when starting again would drop a flag it was started with", () => {
		const watched = watching(session(), holder(), ["-e", "./x.ts", "--", "hi"]);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("starting again would drop -e");
		expect(shutdowns).toBe(0);
	});

	it("stays under a holder naming no restart unless pi was started on itself", () => {
		const { MYCELIUM_WAKE } = holder();
		const bare = watching(session(), { MYCELIUM_WAKE }, ["--", "hello"]);
		const resumed = watching(session(), { MYCELIUM_WAKE }, [
			"--session-id",
			SESSION,
		]);
		clock = NAMED_PARK_AFTER_MS;
		expect(bare.look()).toBe("its holder would start it as a new session");
		expect(shutdowns).toBe(0);
		expect(resumed.look()).toBeUndefined();
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("stays when its holder runs it through another program, such as a shell", () => {
		writeFileSync(join(folder, "held.json"), JSON.stringify({ pid: 1 }));
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("its holder runs it through another program");
		rmSync(join(folder, "held.json"));
		expect(watched.look()).toBe("its holder runs it through another program");
		expect(shutdowns).toBe(0);
	});

	it("counts idle from its log's last message when it starts, as on a reload", () => {
		clock = NAMED_PARK_AFTER_MS * 10;
		const at = (ms: number) => new Date(ms).toISOString();
		const logged = session({
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () => logOf(),
				getBranch: () => [
					{ type: "message", timestamp: at(clock - NAMED_PARK_AFTER_MS) },
					// A mesh note since is no sign of life.
					{ type: "custom_message", timestamp: at(clock - 1) },
				],
			} as unknown as Parkable["sessionManager"],
		});
		expect(watching(logged).look()).toBeUndefined();
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("counts idle from its start when a park just ended, so a key that woke it holds", () => {
		clock = NAMED_PARK_AFTER_MS * 10;
		parkedBefore(logOf(), new Date(0).toISOString());
		const logged = session({
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () => logOf(),
				getBranch: () => [
					{ type: "message", timestamp: new Date(0).toISOString() },
				],
			} as unknown as Parkable["sessionManager"],
		});
		expect(watching(logged).look()).toBe("not idle long enough");
		expect(shutdowns).toBe(0);
	});

	it("says it woke from a park, and says nothing on any other start", () => {
		const woken: unknown[] = [];
		events.on(SESSION_WOKEN, (data) => woken.push(data));
		watching().stop();
		expect(woken).toEqual([]);

		parkedBefore(logOf(), new Date(0).toISOString());
		watching().stop();

		expect(woken).toEqual([{ session: SESSION }]);
	});

	it("counts idle from the last thing that happened in it", () => {
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		watched.stirred();
		clock = NAMED_PARK_AFTER_MS * 2 - 1;
		expect(watched.look()).toBe("not idle long enough");
	});

	it("stays while a background job is out, a prompt is open or text is typed", () => {
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		const stop = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => 1,
		});
		expect(watched.look()).toBe("background jobs are out");
		stop();
		typed = "half a thought";
		expect(watched.look()).toBe("text is typed and unsent");
		typed = "";
		watched.prompting(true);
		clock += NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("a prompt is open");
		expect(shutdowns).toBe(0);
	});

	it("stays for what another extension says it holds", () => {
		events.on(PARK_ASK, (data) => {
			if (isParkAsk(data)) data.refusals.push("peers wait on a hold it sent");
		});
		const watched = watching();
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("peers wait on a hold it sent");
		expect(shutdowns).toBe(0);
	});

	it("clears the marker an earlier park left, as it starts again", () => {
		parkedBefore();
		watching();
		expect(readParked(SESSION, folder)).toBeUndefined();
	});

	// F21, F25, F30 of #2521's second round: the sweep in its own start
	// puts back a marker a gone clearer set aside before its own clear.
	// Its name carries no wake's digest, as one from before #2521 did, and
	// its log is missing, so nothing says it was spent and it is put back
	// (F44 of #2521's third round). Read after the sweep, it is a wake
	// (F38).
	it("reads as woken, not parked, where a gone clearer set its marker aside", () => {
		const woken: unknown[] = [];
		events.on(SESSION_WOKEN, (data) => woken.push(data));
		const parked = join(folder, "parked");
		mkdirSync(parked, { recursive: true });
		writeFileSync(
			join(
				parked,
				`${SESSION}.json.4194305.00000000-0000-4000-8000-000000000000.clearing`,
			),
			JSON.stringify({
				session: SESSION,
				sessionFile: join(folder, "no-log.jsonl"),
				cwd: "/src",
				addresses: [],
				parkedAt: "2026-11-06T16:00:00.000Z",
				pid: 1,
				wake: join(folder, "theirs.wake"),
			}),
		);
		watching();
		expect(readParked(SESSION, folder), "not parked").toBeUndefined();
		expect(readdirSync(parked), "nothing left aside").toEqual([]);
		expect(woken, "a wake").toEqual([{ session: SESSION }]);
		// Counted as the wake it was, from when it parked (F9 on #2528).
		expect(
			readWakes(SESSION, folder).map(({ parkedAt }) => parkedAt),
			"its wake kept",
		).toEqual(["2026-11-06T16:00:00.000Z"]);
	});

	// F10 on #2528: one whose session's log was written after it was set
	// aside is spent, since the session has run since; it goes, unwoken.
	// One whose log is older is put back and read as the wake it was, so
	// the comparison's direction is pinned too (F4 on #2535).
	it.each([
		{ ran: "after", at: Date.now() + 60_000, wakes: 0 },
		{ ran: "before", at: 0, wakes: 1 },
	])(
		"reads a set-aside marker whose log was written $ran it was set aside as $wakes wakes",
		({ at, wakes }) => {
			const woken: unknown[] = [];
			events.on(SESSION_WOKEN, (data) => woken.push(data));
			const parked = join(folder, "parked");
			mkdirSync(parked, { recursive: true });
			const log = join(folder, "ran-since.jsonl");
			writeFileSync(
				join(
					parked,
					`${SESSION}.json.4194305.00000000-0000-4000-8000-000000000000.clearing`,
				),
				JSON.stringify({
					session: SESSION,
					sessionFile: log,
					cwd: "/src",
					addresses: [],
					parkedAt: "2026-11-06T16:00:00.000Z",
					pid: 1,
					wake: join(folder, "theirs.wake"),
				}),
			);
			writeFileSync(log, "{}\n");
			utimesSync(log, new Date(at), new Date(at));
			watching();
			expect(readdirSync(parked), "nothing left aside").toEqual([]);
			expect(readParked(SESSION, folder), "not parked").toBeUndefined();
			expect(woken, "its wakes").toHaveLength(wakes);
			expect(readWakes(SESSION, folder), "its wakes kept").toHaveLength(wakes);
		},
	);

	// F39, F42, F45, F49 of #2521's third round: a sweep that fails on
	// another session's marker never keeps this one parked.
	it("clears its own marker, and starts, though the sweep of others fails", () => {
		parkedBefore();
		// A folder by a marker's name, from a boot before this one, which
		// the sweep can't remove as it removes a file.
		const stuck = join(folder, "parked", "other.json");
		mkdirSync(join(stuck, "in"), { recursive: true });
		utimesSync(stuck, new Date(0), new Date(0));
		expect(() => watching()).not.toThrow();
		expect(readParked(SESSION, folder)).toBeUndefined();
		// Left for the next sweep: a folder is no marker to remove (F5 on
		// #2528). Where the boot can't be told, as on macOS, the sweep reads
		// nothing, so this holds there too.
		expect(existsSync(stuck), "the stuck folder is left in place").toBe(true);
	});

	// F1, F13 on #2528: park.ts now skips a name it can't remove, so the
	// case above no longer throws; a sweep that does pins watch's catch.
	it("clears its own marker, and starts, though the sweep itself throws", () => {
		parkedBefore();
		const swept: (string | undefined)[] = [];
		const start = () =>
			watching(session(), holder(), [], "linux", {
				sweep: (from) => {
					swept.push(from);
					throw new Error("EACCES: the parked folder can't be read");
				},
			});
		expect(start).not.toThrow();
		expect(swept).toEqual([folder]);
		expect(readParked(SESSION, folder)).toBeUndefined();
	});
});

describe("closing its window as it parks", () => {
	// Joel, 14 November: "should sessions put to sleep even have windows?"
	// Its holder outlives the window, so a parked pi's window closes, but
	// never one he is at or can see (OSPHT4 [7a47aa8b]).
	const SOCKET = "unix:/run/user/1000/pi-sessions/kitty.sock";
	const CLOSE = `kitten @ --to ${SOCKET} close-window --match id:33`;
	const KEEP = `qs ipc call sessions keepPlaceAsleep ${SESSION}`;
	const onNiri = () => ({ ...holder(), NIRI_SOCKET: "/run/niri.sock" });

	beforeEach(() => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({
				pid: HELD_PID,
				windows: [
					{
						terminal: "kitty",
						id: "33",
						within: SOCKET,
						app_id: "pi-session.1",
					},
				],
			}),
		);
	});

	/** A desktop showing its window on `workspace`; 1 is the one in sight. */
	const desktop = (
		workspace: number,
		given: {
			focused?: boolean;
			kept?: string;
			/** Focused from this read of niri's windows on, counting from 1. */
			focusedFromRead?: number;
			/** niri's windows fail to read from this read on. */
			failsFromRead?: number;
			kittyFails?: boolean;
		} = {},
	) => {
		const calls: string[] = [];
		let reads = 0;
		const run = (program: string, args: readonly string[]) => {
			const call = [program, ...args].join(" ");
			calls.push(call);
			if (call === "niri msg --json windows") {
				reads += 1;
				if (reads >= (given.failsFromRead ?? Number.POSITIVE_INFINITY)) {
					throw new Error("niri is gone");
				}
				const focused =
					(given.focused ?? false) ||
					reads >= (given.focusedFromRead ?? Number.POSITIVE_INFINITY);
				return JSON.stringify([
					{
						id: 7,
						app_id: "pi-session.1",
						workspace_id: workspace,
						is_focused: focused,
					},
				]);
			}
			if (call === "niri msg --json focused-window") return "null";
			if (given.kittyFails && call.includes("close-window")) {
				throw new Error("kitty is gone");
			}
			if (call === "niri msg --json workspaces") {
				return JSON.stringify([
					{ id: 1, is_active: true, is_focused: true, output: "eDP-1" },
					{ id: 3, is_active: false, is_focused: false, output: "eDP-1" },
				]);
			}
			if (program === "qs") return given.kept ?? "kept";
			if (call.startsWith(`kitten @ --to ${SOCKET} ls --match id:`)) {
				return JSON.stringify([
					{ wm_class: "pi-session.1", tabs: [{ windows: [{ id: 33 }] }] },
				]);
			}
			return "";
		};
		return { calls, desk: { run, memory: join(folder, "screen.json") } };
	};

	const parkingOn = (
		desk: ReturnType<typeof desktop>["desk"],
		env: NodeJS.ProcessEnv = onNiri(),
	) =>
		watch(session(), events, {
			env,
			pid: HELD_PID,
			switchPath: parkSwitch(folder),
			folder,
			now: () => clock,
			exitWith: (code) => exits.push(code),
			clock: false,
			desk,
		});

	it("keeps its place asleep, closes its window, then exits for its holder", () => {
		const { calls, desk } = desktop(3);
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(calls.indexOf(KEEP)).toBeGreaterThan(-1);
		expect(calls.indexOf(CLOSE)).toBeGreaterThan(calls.indexOf(KEEP));
		expect(exits).toEqual([PARKED_EXIT]);
		expect(shutdowns).toBe(1);
	});

	it("stays awake, saying why, when its window is focused", () => {
		const { calls, desk } = desktop(3, { focused: true });
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("its window is focused");
		expect(
			JSON.parse(readFileSync(awakePath(SESSION, folder), "utf8")).why,
		).toBe("its window is focused");
		expect(calls).not.toContain(KEEP);
		expect(calls).not.toContain(CLOSE);
		expect(readParked(SESSION, folder)).toBeUndefined();
		expect(exits).toEqual([]);
		expect(shutdowns).toBe(0);
	});

	it("stays awake when its window is on a workspace in sight", () => {
		const { desk } = desktop(1);
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBe("its window is on a workspace in sight");
		expect(shutdowns).toBe(0);
	});

	it("parks with its window open when the launcher doesn't keep its place", () => {
		const { calls, desk } = desktop(3, { kept: "no window to keep" });
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(calls).not.toContain(CLOSE);
		expect(exits).toEqual([PARKED_EXIT]);
		expect(readParked(SESSION, folder)?.windows).toEqual({
			closed: [],
			open: "the launcher didn't keep its place: no window to keep",
		});
	});

	it("keeps in its marker the windows it closed", () => {
		const { desk } = desktop(3);
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(readParked(SESSION, folder)?.windows).toEqual({
			closed: [{ id: "33", appId: "pi-session.1" }],
		});
	});

	it("keeps in its marker why its window stayed open, should it come into sight between the reads", () => {
		const { calls, desk } = desktop(3, { focusedFromRead: 2 });
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(calls).not.toContain(CLOSE);
		expect(readParked(SESSION, folder)?.windows).toEqual({
			closed: [],
			open: "its window is focused",
		});
	});

	it("keeps in its marker that niri couldn't be read as it closed", () => {
		const { desk } = desktop(3, { failsFromRead: 2 });
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(readParked(SESSION, folder)?.windows).toEqual({
			closed: [],
			open: "niri can't be read",
		});
	});

	it("keeps in its marker that kitty didn't close its window", () => {
		const { desk } = desktop(3, { kittyFails: true });
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(readParked(SESSION, folder)?.windows).toEqual({
			closed: [],
			open: "kitty didn't close window 33",
		});
	});

	it("keeps nothing of windows in its marker off niri", () => {
		const { desk } = desktop(3);
		const watched = parkingOn(desk, holder());
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(readParked(SESSION, folder)).toBeDefined();
		expect(readParked(SESSION, folder)?.windows).toBeUndefined();
	});

	it("asks the desktop nothing off niri, parking as before", () => {
		const { calls, desk } = desktop(1, { focused: true });
		const watched = parkingOn(desk, holder());
		clock = NAMED_PARK_AFTER_MS;
		expect(watched.look()).toBeUndefined();
		expect(calls).toEqual([]);
		expect(exits).toEqual([PARKED_EXIT]);
	});

	it("asks the desktop nothing while something else keeps it awake", () => {
		const { calls, desk } = desktop(3);
		const watched = parkingOn(desk);
		clock = NAMED_PARK_AFTER_MS - 1;
		expect(watched.look()).toBe("not idle long enough");
		expect(calls).toEqual([]);
	});

	it("leaves a hosted conversation's window to its host", () => {
		const { calls, desk } = desktop(3);
		const host = installTestHost();
		host.host.park = () => {};
		try {
			const watched = parkingOn(desk);
			clock = NAMED_PARK_AFTER_MS;
			expect(watched.look()).toBeUndefined();
			expect(calls).toEqual([]);
		} finally {
			host.dispose();
		}
	});
});

describe("starting again on a fresh log", () => {
	const fresh = () => join(folder, "fresh.jsonl");
	const asked = (byHand = false): RestartAsk => {
		const ask: RestartAsk = {
			session: SESSION,
			sessionFile: fresh(),
			...(byHand ? { asked: true } : {}),
		};
		events.emit(RESTART_ASK, ask);
		return ask;
	};
	let restarts: string[];
	let fallbacks: (() => void)[];
	let focused: string | null;
	let said: string[];
	const restarting = (env: NodeJS.ProcessEnv = holder(), args: string[] = []) =>
		watch(session(), events, {
			env,
			args,
			pid: HELD_PID,
			switchPath: parkSwitch(folder),
			folder,
			now: () => clock,
			exitWith: (code) => exits.push(code),
			restartWith: (sessionFile, fallback) => {
				restarts.push(sessionFile);
				fallbacks.push(fallback);
			},
			setExitCode: (code) => exits.push(code),
			say: (line) => said.push(line),
			focusedWindow: () => focused,
			clock: false,
		});
	/** The holder's record, showing the session in windows of these app ids. */
	const shownIn = (...appIds: string[]) =>
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({
				pid: HELD_PID,
				windows: appIds.map((app_id, at) => ({
					terminal: "kitty",
					id: String(at + 1),
					within: "unix:@kitty-2684",
					app_id,
				})),
			}),
		);

	beforeEach(() => {
		restarts = [];
		fallbacks = [];
		said = [];
		focused = "pi-session.3";
		writeFileSync(fresh(), "");
	});

	// 10 November, krc-5: started again through its holder, the window
	// said "Parked, its memory given back" while it came back, which it
	// never was. In place, the holder sees no exit at all.
	it("ends at once, not idle, to start again in place on the fresh log, waking its holder for nothing", () => {
		restarting();
		const ask = asked();
		expect(ask).toMatchObject({ restarting: true });
		expect(ask.why).toBeUndefined();
		expect(restarts).toEqual([fresh()]);
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
			"named before pi ends, so whatever starts it next opens the fresh log",
		).toEqual(["pi", "--session", fresh()]);
		expect(readdirSync(folder)).not.toContain("held.wake");
		expect(exits).toEqual([]);
		expect(shutdowns).toBe(1);
		// Back in a moment, it is never marked parked.
		expect(readParked(SESSION, folder)).toBeUndefined();
		expect(asked().why).toBe("parking already");
		expect(shutdowns).toBe(1);
	});

	it("has its holder start it again on the fresh log when it can't be replaced in place", () => {
		restarting();
		asked();
		fallbacks[0]?.();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
		).toEqual(["pi", "--session", fresh()]);
		expect(
			JSON.parse(readFileSync(join(folder, "held.wake"), "utf8")),
		).toMatchObject({ session: SESSION, restart: fresh() });
		expect(exits).toEqual([PARKED_EXIT]);
	});

	// A shutdown that hangs before the exit, where the restart runs, ends
	// by a signal: said only there, the holder would let the window go.
	it("tells its holder the run parked as it commits to starting again, before pi ends", () => {
		const parked = join(folder, "held.parked");
		restarting({ ...holder(), MYCELIUM_PARKED: parked });
		asked();
		expect(shutdowns, "pi is asked to end").toBe(1);
		expect(readFileSync(parked, "utf8"), "said before it exits").toBe("");
		fallbacks[0]?.();
		expect(readFileSync(parked, "utf8"), "ending for its holder").toBe("");
		expect(exits).toEqual([PARKED_EXIT]);
	});

	// Node ends a process whose execve call fails by abort, with no
	// fallback (PV3TE0 on node 24, 21 November): taken back before it,
	// the window would be lost, unparked and unwoken.
	it("leaves the park said through the execve, for the pi it becomes to take back as it starts", () => {
		const parked = join(folder, "held.parked");
		const env = {
			...holder(),
			MYCELIUM_PARKED: parked,
			PI_SESSION_FILE: "/logs/first.jsonl",
		};
		shownIn("kitty");
		restarting(env);
		asked();
		expect(readFileSync(parked, "utf8"), "standing as it is replaced").toBe("");

		const becomes = restartEnvironment(env, HELD_PID);
		expect(becomes[PARK_SAID_ENV], "the pi it becomes knows who said it").toBe(
			String(HELD_PID),
		);
		expect(becomes.PI_SESSION_FILE, "a first start's alone").toBe(undefined);
		takeBackRestartPark(becomes, HELD_PID);

		expect(existsSync(parked), "up again, it hasn't parked").toBe(false);
	});

	// One-writer's hand-over says a park in the same session_start
	// (F14, #1951), and pi may run its handler first: only the factory,
	// as pi loads it, takes a restart's park back (index.test.ts).
	it("takes back no park as it starts watching, even one a restart said", () => {
		const parked = join(folder, "held.parked");
		writeFileSync(parked, "");

		restarting({
			...holder(),
			MYCELIUM_PARKED: parked,
			[PARK_SAID_ENV]: String(HELD_PID),
		});

		expect(readFileSync(parked, "utf8"), "another's park stands").toBe("");
	});

	it("says nothing of a park when it refuses to start again", () => {
		const parked = join(folder, "held.parked");
		restarting({ ...holder(), MYCELIUM_AGAIN: "", MYCELIUM_PARKED: parked });
		expect(asked().why).toBe("its holder would start it on the log it left");
		expect(existsSync(parked), `no park marker is written: ${parked}`).toBe(
			false,
		);
	});

	it("keeps the command for the fresh log, saying why, when its holder's wake can't be written", () => {
		mkdirSync(join(folder, "held.wake"));
		restarting();
		asked();
		fallbacks[0]?.();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
			"a key starts it on the fresh log, not on what its holder first ran",
		).toEqual(["pi", "--session", fresh()]);
		expect(said).toEqual([
			expect.stringMatching(
				/^It stays parked until a key starts it again, since its holder couldn't be woken: EISDIR.*held\.wake/,
			),
		]);
		expect(exits).toEqual([PARKED_EXIT]);
	});

	// Round 3, 20 November: named only once pi had ended, a command that
	// couldn't be written left the window parked on the log it left, or
	// on a bare pi, while it said it would start again.
	it("stays, saying why and naming the file, when its command can't be written", () => {
		mkdirSync(join(folder, "held.again"));
		restarting();
		const ask = asked();
		expect(ask.why, "it says why").toMatch(
			/^its holder couldn't be told how to start it again: EISDIR/,
		);
		expect(ask.why, "it names the command's own file").toContain(
			join(folder, "held.again"),
		);
		expect(ask.restarting, "the rollover is told it stays").toBeUndefined();
		expect(restarts).toEqual([]);
		expect(shutdowns).toBe(0);
		expect(
			readdirSync(join(folder, WRITING)),
			"the failed write leaves nothing staged",
		).toEqual([]);
		expect(readdirSync(folder)).not.toContain("held.wake");
		expect(exits).toEqual([]);
	});

	// A rename's error names its target by itself, so only a write that
	// fails before it, here at staging, shows whether the why names the
	// command's own file rather than the staged one or none.
	it("names the command's own file when its write fails before naming it", () => {
		writeFileSync(join(folder, WRITING), "");
		restarting();
		const ask = asked();
		expect(
			ask.why,
			"the error names only the staging folder, so the why adds the file",
		).toBe(
			`its holder couldn't be told how to start it again: ${join(folder, WRITING)} is a link or no folder, so nothing is staged there, to ${join(folder, "held.again")}`,
		);
		expect(
			ask.why?.endsWith(`, to ${join(folder, "held.again")}`),
			`it ends naming the command's own file: ${ask.why}`,
		).toBe(true);
		expect(restarts).toEqual([]);
		expect(exits).toEqual([]);
	});

	it("leaves the command named before when its own is cut short, and stays", () => {
		const again = join(folder, "held.again");
		writeFileSync(again, JSON.stringify(["pi", "--session", "before.jsonl"]));
		writeFileSync(
			join(folder, WRITING),
			"a file where its staging folder goes",
		);
		restarting();
		const ask = asked();
		expect(
			JSON.parse(readFileSync(again, "utf8")),
			"a write that fails empties nothing",
		).toEqual(["pi", "--session", "before.jsonl"]);
		expect(ask.why).toMatch(
			/^its holder couldn't be told how to start it again: .*\.writing is a link or no folder, so nothing is staged there, to .*held\.again$/,
		);
		expect(shutdowns).toBe(0);
	});

	it("has its holder start it fenced on the fresh log, as it was started", () => {
		restarting({ ...holder(), PI_SANDBOX: "fence" });
		asked();
		fallbacks[0]?.();
		expect(
			JSON.parse(readFileSync(join(folder, "held.again"), "utf8")),
		).toEqual(["env", "PI_SANDBOX=fence", "pi", "--session", fresh()]);
	});

	// WCJQSG, 10 November [e7c3cbbf]: never in the window Joel has
	// focused, or one he was in within the last ten minutes.
	it("stays in the window its person has focused, or can't be told isn't", () => {
		shownIn("pi-session.3");
		const watched = restarting();
		expect(asked()).toMatchObject({
			why: "its window may be the one focused",
		});
		focused = null;
		expect(asked()).toMatchObject({
			why: "the desktop can't say which window is focused",
		});
		shownIn("");
		focused = "pi-session.9";
		expect(asked()).toMatchObject({
			why: "its window may be the one focused",
		});
		expect(restarts).toEqual([]);
		watched.stop();
		shownIn("pi-session.3", "pi-session.4");
		restarting();
		focused = "pi-session.9";
		expect(asked()).toMatchObject({ restarting: true });
		expect(restarts).toEqual([fresh()]);
	});

	it("stays for ten minutes after its person was last at its window", () => {
		const watched = restarting();
		clock = 1_000;
		watched.present();
		clock += UNWATCHED_MS - 1;
		expect(asked()).toMatchObject({
			why: "its person was at its window in the last ten minutes",
		});
		clock += 1;
		expect(asked()).toMatchObject({ restarting: true });
	});

	// WCJQSG, 11 November [0de9accb]: an orchestrator Joel is always at
	// never found a moment nobody watched, so it never took an install.
	it("starts again while its person watches, when they asked for it", () => {
		shownIn("pi-session.3");
		const watched = restarting();
		watched.present();
		expect(asked(), "a restart nobody asked for waits").toMatchObject({
			why: "its person was at its window in the last ten minutes",
		});
		expect(asked(true), "the one they asked for goes").toMatchObject({
			restarting: true,
		});
		expect(restarts, "it starts again on the log it was given").toEqual([
			fresh(),
		]);
	});

	it("asks the others as a restart, not a park", () => {
		restarting();
		const heard: unknown[] = [];
		const unhear = events.on(PARK_ASK, (data) => heard.push(data));
		asked();
		unhear();
		expect(heard, "the ask says it is for a restart").toEqual([
			{ session: SESSION, refusals: [], restart: true },
		]);
	});

	it("stays for a background job, typed text or what another extension holds", () => {
		const watched = restarting();
		const stop = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => 1,
		});
		expect(asked()).toMatchObject({ why: "background jobs are out" });
		stop();
		typed = "half a thought";
		expect(asked()).toMatchObject({ why: "text is typed and unsent" });
		typed = "";
		const unrefuse = events.on(PARK_ASK, (data) => {
			if (isParkAsk(data)) data.refusals.push("peers wait on a hold it sent");
		});
		expect(asked()).toMatchObject({ why: "peers wait on a hold it sent" });
		unrefuse();
		expect(shutdowns).toBe(0);
		expect(readdirSync(folder)).not.toContain("held.wake");
		watched.stop();
		expect(asked()).not.toHaveProperty("why");
	});

	// 7 December [a10f592b]: after one release 19 sessions on a machine
	// where parking was off kept code whose links had moved, each saying
	// it couldn't start again. A start again is no park: it is back at
	// once, and nothing has to wake it.
	it.each([
		{ how: "no switch stands", line: undefined },
		{ how: "the switch is empty", line: "" },
		{ how: "the switch says off", line: "off\n" },
	])("starts again where parking is off, since $how", ({ line }) => {
		rmSync(parkSwitch(folder));
		if (line !== undefined) writeFileSync(parkSwitch(folder), line);
		restarting();

		expect(asked()).toMatchObject({ restarting: true });
		expect(restarts).toEqual([fresh()]);
		expect(shutdowns).toBe(1);
	});

	it.each([
		{ how: "no switch stands", line: undefined },
		{ how: "the switch says off", line: "off\n" },
	])(
		"starts again where its person asked and parking is off, since $how",
		({ line }) => {
			rmSync(parkSwitch(folder));
			if (line !== undefined) writeFileSync(parkSwitch(folder), line);
			const watched = restarting();
			watched.present();

			expect(asked(true)).toMatchObject({ restarting: true });
			expect(restarts).toEqual([fresh()]);
		},
	);

	// Our own council, 7 December: PI_PARK is fixed as a process starts,
	// so with the switch no longer read nothing a person could write
	// while sessions ran held one on the code it ran.
	it.each([
		{
			how: "says stay",
			write: () => writeFileSync(parkSwitch(folder), "stay\n"),
		},
		{
			how: "says stay beside what else it says",
			write: () => writeFileSync(parkSwitch(folder), "on\n stay \noff\n"),
		},
		{
			how: "stands and can't be read",
			write: () => {
				rmSync(parkSwitch(folder));
				mkdirSync(parkSwitch(folder));
			},
		},
	])(
		"stays where the switch $how, written while it runs, until its person asks",
		({ write }) => {
			restarting();
			write();

			expect(asked()).toMatchObject({
				why: "the park switch holds every start again nobody asked for by hand",
			});
			expect(restarts).toEqual([]);
			expect(shutdowns).toBe(0);
			expect(asked(true), "the one they asked for goes").toMatchObject({
				restarting: true,
			});
		},
	);

	it("stays in a host with parking off, which ends none of its conversations", () => {
		rmSync(parkSwitch(folder));
		restarting();
		const host = installTestHost();
		try {
			expect(asked()).toMatchObject({ why: HOST_PARKS });
			expect(asked(true)).toMatchObject({ why: HOST_PARKS });
			expect(restarts).toEqual([]);
			expect(shutdowns).toBe(0);
		} finally {
			host.dispose();
		}
	});

	it("stays where PI_PARK says off, as it stays through a drain, until its person asks", () => {
		restarting({ ...holder(), PI_PARK: "off" });

		expect(asked()).toMatchObject({
			why: "PI_PARK=off keeps it as it runs",
		});
		expect(restarts).toEqual([]);
		expect(shutdowns).toBe(0);
		expect(asked(true), "the one they asked for goes").toMatchObject({
			restarting: true,
		});
		expect(restarts).toEqual([fresh()]);
	});

	it("stays, with parking off, for all else that holds a start again", () => {
		rmSync(parkSwitch(folder));
		const { MYCELIUM_AGAIN } = holder();
		const unwoken = restarting({ MYCELIUM_AGAIN });
		expect(asked()).toMatchObject({ why: "no holder would wake it" });
		unwoken.stop();
		const watched = restarting();
		typed = "half a thought";
		expect(asked()).toMatchObject({ why: "text is typed and unsent" });
		typed = "";
		watched.present();
		expect(asked()).toMatchObject({
			why: "its person was at its window in the last ten minutes",
		});
		expect(restarts).toEqual([]);
		expect(shutdowns).toBe(0);
	});

	it("stays where its holder would start the log it left, or a flag would be dropped", () => {
		const { MYCELIUM_WAKE } = holder();
		const bare = restarting({ MYCELIUM_WAKE });
		expect(asked()).toMatchObject({
			why: "its holder would start it on the log it left",
		});
		bare.stop();
		restarting(holder(), ["-e", "./x.ts"]);
		expect(asked()).toMatchObject({ why: "starting again would drop -e" });
		expect(shutdowns).toBe(0);
	});

	it("answers only for its own session", () => {
		restarting();
		const other: RestartAsk = { session: "another", sessionFile: fresh() };
		events.emit(RESTART_ASK, other);
		expect(other).not.toHaveProperty("restarting");
		expect(shutdowns).toBe(0);
	});

	// A room's seat has its node start it again and says so on the bus for
	// its presence (reload-workflow's room.ts): answered here too, it would
	// be replaced in place on the harness it already runs.
	it("leaves alone a start already arranged, said only for others to hear", () => {
		restarting();
		const arranged: RestartAsk = {
			session: SESSION,
			sessionFile: fresh(),
			restarting: true,
		};
		events.emit(RESTART_ASK, arranged);
		expect(arranged).toEqual({
			session: SESSION,
			sessionFile: fresh(),
			restarting: true,
		});
		expect(restarts).toEqual([]);
		expect(shutdowns).toBe(0);
		expect(readdirSync(folder)).not.toContain("held.again");
		expect(asked(), "one it is asked still starts").toMatchObject({
			restarting: true,
		});
	});
});

describe("replacing the process in place", () => {
	const argv = ["/bin/node", "pi.js", "--session", "s.jsonl"] as const;

	const recording =
		(steps: string[]): NodeJS.Process["execve"] =>
		(file, args, env) => {
			steps.push(`execve ${file} ${args?.join(" ")} ${env?.HOME}`);
			return undefined as never;
		};

	it("replaces it by execve when its program can run", () => {
		const steps: string[] = [];
		replaceInPlace(recording(steps), argv, { HOME: "/home/joel" }, () => true);
		expect(steps).toEqual([
			"execve /bin/node /bin/node pi.js --session s.jsonl /home/joel",
		]);
	});

	// Node aborts on a failed execve call rather than throwing, so a
	// program gone from under a long-running pi has to be caught first.
	it("returns without calling execve when its program can't be run, so its holder starts it", () => {
		const steps: string[] = [];
		replaceInPlace(recording(steps), argv, {}, () => false);
		expect(steps).toEqual([]);
	});

	it("returns without calling execve where its program is gone from the disk", () => {
		const steps: string[] = [];
		replaceInPlace(
			recording(steps),
			[join(folder, "no-such-node"), "pi.js"],
			{},
		);
		expect(steps).toEqual([]);
	});

	it("returns where Node has no execve, so its holder starts it", () => {
		expect(() => replaceInPlace(undefined, argv, {}, () => true)).not.toThrow();
	});

	it("returns, never throwing, when execve throws", () => {
		expect(() =>
			replaceInPlace(
				() => {
					throw new Error("ENOENT: no such file, execve");
				},
				argv,
				{},
				() => true,
			),
		).not.toThrow();
	});
});

describe("whether pi's arguments open a session", () => {
	const log = "/logs/session.jsonl";
	it("opens only itself by its id or its log, spaced or joined", () => {
		expect(
			opensOnlyItself(["--session", log], SESSION, log),
			"--session <log>",
		).toBe(true);
		expect(
			opensOnlyItself([`--session=${log}`], SESSION, log),
			"--session=<log>",
		).toBe(true);
		expect(
			opensOnlyItself(["--session-id", SESSION], SESSION, log),
			"--session-id <id>",
		).toBe(true);
		expect(opensOnlyItself([], SESSION, log), "no arguments").toBe(false);
		expect(
			opensOnlyItself(["--session", "other"], SESSION, log),
			"--session naming another session",
		).toBe(false);
		expect(
			opensOnlyItself(["--", "--session", log], SESSION, log),
			"--session after --, which is a prompt",
		).toBe(false);
	});

	it("is not only itself with a prompt, which would be sent again", () => {
		expect(
			opensOnlyItself(["--session", log, "hi"], SESSION, log),
			"--session <log> with a prompt",
		).toBe(false);
		expect(
			opensOnlyItself([`--session=${log}`, "hi"], SESSION, log),
			"--session=<log> with a prompt",
		).toBe(false);
	});

	it("loses the flags a restart wouldn't give again, not a prompt or its session", () => {
		expect(flagsLost(["--", "-e", "hi"])).toEqual([]);
		expect(flagsLost(["--session", log, "hi"])).toEqual([]);
		expect(flagsLost(["-e", "x.ts", "--model=m"])).toEqual(["-e"]);
		expect(
			flagsLost(["--model", "m", "--provider", "p", "--thinking", "high"]),
			"the model flags are carried, with their values",
		).toEqual([]);
	});
});

describe("which sessions may park", () => {
	it("is only one its person sees, not a subagent, kept by a holder that wakes it", () => {
		const wake = { MYCELIUM_WAKE: "/run/user/1000/mycelium/work.held/x.wake" };
		expect(
			mayPark({ hasUI: true }, wake),
			"a seen session a holder wakes",
		).toBe(true);
		expect(mayPark({ hasUI: true }, {}), "a seen session nothing wakes").toBe(
			false,
		);
		expect(mayPark({ hasUI: false }, wake), "a session with no UI").toBe(false);
		expect(
			mayPark({ hasUI: true }, { ...wake, SUBAGENT_RUN_ID: "r" }),
			"a subagent",
		).toBe(false);
	});
});

describe("why a session stays awake", () => {
	// 9 November: 32 of 73 sessions sat idle and awake overnight, and
	// nothing kept why (KP0L6A [1631f567]).
	const awake = () => {
		try {
			return JSON.parse(readFileSync(awakePath(SESSION, folder), "utf8"));
		} catch {
			return undefined;
		}
	};

	it("is kept as it changes, since when, and cleared once it parks", () => {
		const watched = watching();
		clock = 1000;
		watched.look();
		const first = awake();
		clock = 2000;
		watched.look();

		// Matched, since Linux signs it with its pid namespace too (council
		// 000085, D).
		expect(first, "signed by its process, for a sweep to judge").toMatchObject({
			session: SESSION,
			why: "not idle long enough",
			since: new Date(1000).toISOString(),
			pid: HELD_PID,
		});
		expect(awake(), "a reason unchanged is not written again").toEqual(first);

		typed = "half a thought";
		clock = NAMED_PARK_AFTER_MS;
		watched.look();
		expect(awake()?.why).toBe("text is typed and unsent");

		typed = "";
		watched.look();
		expect(
			awake(),
			"a session that parked keeps nothing awake",
		).toBeUndefined();
	});

	it("clears, as a session starts, a note another session's dead process left", () => {
		// Past any pid_max, so no process here can hold it.
		const gone = 99_999_999;
		writeAwake(
			{
				session: "killed",
				why: "not idle long enough",
				since: new Date().toISOString(),
				pid: gone,
			},
			folder,
		);
		watching();

		expect(
			existsSync(awakePath("killed", folder)),
			"the killed session's awake marker is gone",
		).toBe(false);
	});

	it("is cleared as the session ends", () => {
		const watched = watching();
		watched.look();
		watched.stop();

		expect(awake()).toBeUndefined();
	});

	it("refuses in a host, even with a screen and a holder, naming the host", () => {
		const watched = watching();
		const host = installTestHost();
		try {
			clock = NAMED_PARK_AFTER_MS;
			expect(mayPark(session(), holder()), "a hosted session").toBe(false);
			expect(watched.look()).toBe(HOST_PARKS);
			expect(
				{ shutdowns, exits, parked: readParked(SESSION, folder) },
				"a hosted session never ends its process",
			).toEqual({ shutdowns: 0, exits: [], parked: undefined });
			expect(watched.endedItsProcess(), "a host's process is left to it").toBe(
				false,
			);
			expect(awake()?.why).toBe(HOST_PARKS);

			expect(
				noteNeverParks(session(), holder(), folder),
				"a hosted session says why it never parks, holder or not",
			).toBe(true);
			expect(awake()?.why).toBe(HOST_PARKS);
		} finally {
			host.dispose();
		}
	});

	// 11 November: a hosted conversation stayed loaded while plain pi's
	// park let its process go, 116 MB of its host idle (OSPHT4 [a5ee3986]).
	it("parks by the same rule in a host that parks one conversation, leaving the rest to it", () => {
		const host = installTestHost();
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		const said: (string | undefined)[] = [];
		events.on(PARKING, (data) => {
			if (isParking(data)) said.push(data.wake);
		});
		// What the engine gives each conversation: a wake, and no restart command.
		const conversation = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			expect(mayPark(session(), conversation), "a host that parks").toBe(true);
			expect(
				noteNeverParks(session(), conversation, folder),
				"a conversation its host parks says nothing of never parking",
			).toBe(false);
			const watched = watching(session(), conversation);
			clock = NAMED_PARK_AFTER_MS - 1;
			expect(watched.look()).toBe("not idle long enough");
			clock = NAMED_PARK_AFTER_MS;
			expect(watched.look(), "parked by plain pi's rule").toBeUndefined();

			expect(asked, "the host was asked to park it").toEqual([SESSION]);
			expect(
				{ shutdowns, exits },
				"the host's process, every conversation's, carries on",
			).toEqual({ shutdowns: 0, exits: [] });
			expect(said, "the mesh is told where to wake it").toEqual([
				conversation.MYCELIUM_WAKE,
			]);
			expect(
				readParked(SESSION, folder)?.wake,
				"its marker names its wake, as plain pi's does",
			).toBe(conversation.MYCELIUM_WAKE);
			expect(watched.look(), "it parks once").toBe("parking already");
		} finally {
			host.dispose();
		}
	});

	// 16 November: the background host's 17 conversations took turns that
	// overlapped for over an hour, so its restart found no moment with none
	// running (16V6F4 [654e24da]).
	it("parks a hosted conversation as soon as its rule holds while its host drains, and waits its time again once the drain lifts", () => {
		const host = installTestHost();
		const asked: string[] = [];
		let draining = true;
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => draining;
		const conversation = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			const busy = watching(session({ isIdle: () => false }), conversation);
			expect(busy.look(), "a running one stays, drain or not").not.toBe(
				undefined,
			);
			busy.stop();

			draining = false;
			const usual = watching(session(), conversation);
			expect(usual.look(), "undrained, it waits its time").toBe(
				"not idle long enough",
			);
			draining = true;
			expect(usual.look(), "drained, it parks at once").toBeUndefined();
			expect(asked).toEqual([SESSION]);
		} finally {
			host.dispose();
		}
	});

	// 22 November: 15 children ran host code 34 hours old, holding 10.9 GB,
	// since a child never restarts (3PXQTB [bc2e766b]); one whose host code
	// is stale parks at its next quiet moment, so its wake starts it fresh.
	it("parks a hosted conversation as soon as its rule holds once its host rolls onto new code", () => {
		const host = installTestHost();
		const asked: string[] = [];
		let rolling = false;
		host.host.park = (id) => asked.push(id);
		// Only this conversation rolls, as a host whose window views another says.
		host.host.rolling = (id) => rolling && id === SESSION;
		const conversation = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			const busy = watching(session({ isIdle: () => false }), conversation);
			rolling = true;
			expect(busy.look(), "a running one stays, stale or not").toBe(
				RUN_UNDER_WAY,
			);
			busy.stop();

			rolling = false;
			const usual = watching(session(), conversation);
			expect(usual.look(), "current, it waits its time").toBe(
				"not idle long enough",
			);
			rolling = true;
			expect(usual.look(), "stale, it parks at once").toBeUndefined();
			expect(asked).toEqual([SESSION]);
		} finally {
			host.dispose();
		}
	});

	// A turn handed on at agent_end ended its run even with tools run, and
	// pi still reads as streaming there, so it stepped off and was woken at
	// the drain's end with nothing to carry on (#2073's council, F3).
	it("steps off between turns only after one whose tools ran, short of the run's end", async () => {
		const pi = fakePi();
		const said: boolean[] = [];
		heedTurnEnds(pi, () => ({
			turnEnded: (asksAgain) => {
				said.push(asksAgain);
				return undefined;
			},
		}));
		const fire = async (event: string, data: unknown = {}) => {
			for (const handler of pi.recorded.handlers.get(event) ?? []) {
				await handler(data, {});
			}
		};
		const answer = (stopReason: AssistantMessage["stopReason"]) =>
			fire("message_end", { message: { ...ANSWER, stopReason } });
		const toolRan = () => fire("message_end", { message: TOOL_RESULT });

		await fire("agent_start");
		await answer("toolUse");
		await toolRan();
		await fire("turn_start");
		await answer("stop");
		await fire("turn_start");
		await answer("toolUse");
		await toolRan();
		await fire("agent_end");
		await fire("agent_start");
		await answer("aborted");
		await toolRan();
		await fire("turn_start");

		expect(
			said,
			"mid-run with tools, a queued message, the run's end, cut short",
		).toEqual([true, false, false, false]);
	});

	// 23 November: about 40 children ran host code 1b79c5ee from 22 November,
	// each always running, so a drain or a roll found no idle moment and
	// none ever moved onto current code (OSPHT4, plan PLAN-20261121-TXEUTV).
	it("steps a run off at a turn's end while its host drains or rolls, its wake written as it parks", () => {
		const host = installTestHost();
		const asked: string[] = [];
		const asks: unknown[] = [];
		let draining = false;
		let rolling = false;
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => draining;
		host.host.rolling = () => rolling;
		host.host.wakeHeld = () => draining || rolling;
		events.on(PARK_ASK, (data) => asks.push(data));
		const wake = join(folder, "conversation.wake");
		const run = session({ isIdle: () => false });
		try {
			const current = watching(run, { MYCELIUM_WAKE: wake });
			expect(
				current.turnEnded(true),
				"a host neither draining nor rolling",
			).toBe("its host neither drains nor rolls");
			current.stop();

			for (const name of ["draining", "rolling"] as const) {
				draining = name === "draining";
				rolling = name === "rolling";
				asked.length = 0;
				rmSync(wake, { force: true });
				const watched = watching(run, { MYCELIUM_WAKE: wake });
				expect(watched.look(), `${name}, a look still waits on the run`).toBe(
					RUN_UNDER_WAY,
				);
				// The run's last turn, pi not yet idle: its next look parks it.
				expect(watched.turnEnded(false), `${name}, the run's end`).toBe(
					RUN_UNDER_WAY,
				);
				expect(existsSync(wake), `${name}, no wake at the run's end`).toBe(
					false,
				);
				expect(
					watched.turnEnded(true),
					`${name}, it steps off`,
				).toBeUndefined();
				expect(asked, name).toEqual([SESSION]);
				expect(JSON.parse(readFileSync(wake, "utf8")).session, name).toBe(
					SESSION,
				);
				expect(readParked(SESSION, folder)?.goesOn, name).toBe(true);
				expect(asks.at(-1), "asked as one that goes on").toMatchObject({
					goesOn: true,
				});
				watched.stop();
			}
		} finally {
			host.dispose();
		}
	});

	// 23 November: the install that brought the step-off left 37 children
	// on older host code, whose watch it reloaded but whose host says no
	// wakeHeld, so none stepped off (OSPHT4, plan PLAN-20261121-TXEUTV).
	it("steps a run off in a child older than wakeHeld only while its host drains", () => {
		const host = installTestHost();
		const asked: string[] = [];
		let drains = false;
		host.host.park = (id) => asked.push(id);
		// Woken in the drain, it isn't drained itself, while the drain stands.
		host.host.draining = () => false;
		host.host.rolling = () => true;
		host.host.drains = () => drains;
		const wake = join(folder, "conversation.wake");
		const run = session({ isIdle: () => false });
		const child = { MYCELIUM_WAKE: wake, PI_HOST_CHILD_KEY: "work-background" };
		const turnEnded = (env: NodeJS.ProcessEnv) => {
			const watched = watching(run, env);
			try {
				return watched.turnEnded(true);
			} finally {
				watched.stop();
			}
		};
		try {
			// Rolling alone, an older child would wake it again in place.
			expect(turnEnded(child), "rolling, not draining").toBe(
				"its host would wake it again here at once",
			);
			expect(asked, "rolling, not parked").toEqual([]);
			expect(existsSync(wake), "rolling, no wake written").toBe(false);

			drains = true;
			// A shared host older than wakeHeld lets wakes through past its
			// ceiling while its drain stands, so it keeps the run going.
			expect(turnEnded({ MYCELIUM_WAKE: wake }), "a shared host").toBe(
				"its host would wake it again here at once",
			);
			const drainsAsked = host.host.drains;
			delete host.host.drains;
			expect(turnEnded(child), "a child that says no drain").toBe(
				"its host would wake it again here at once",
			);
			host.host.drains = drainsAsked;
			expect(asked, "neither parked").toEqual([]);

			// A child older than stale-child.ts says no roll: draining alone moves it.
			delete host.host.rolling;
			expect(turnEnded(child), "neither drained nor rolled").toBe(
				"its host neither drains nor rolls",
			);
			host.host.rolling = () => true;

			expect(turnEnded(child), "draining, it steps off").toBeUndefined();
			expect(asked, "draining, parked").toEqual([SESSION]);
			expect(JSON.parse(readFileSync(wake, "utf8")).session).toBe(SESSION);
		} finally {
			host.dispose();
		}
	});

	it("keeps a run going where its wake can't be written, and takes back a wake it wrote once its park fails", () => {
		const host = installTestHost();
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => true;
		host.host.wakeHeld = () => true;
		const run = session({ isIdle: () => false });
		try {
			// Its wake's folder a file, so nothing can be written in it.
			const blocked = join(folder, "blocked");
			writeFileSync(blocked, "");
			const unwoken = watching(run, {
				MYCELIUM_WAKE: join(blocked, "conversation.wake"),
			});
			expect(unwoken.turnEnded(true), "its run goes on here").toMatch(
				/^its wake couldn't be written: /,
			);
			unwoken.stop();
			expect(readParked(SESSION, folder), "no marker").toBeUndefined();

			// Its markers' folder made a file once the watch has cleared its
			// marker as it starts, so the marker its park writes can't be.
			const wake = join(folder, "conversation.wake");
			const unmarked = watching(run, { MYCELIUM_WAKE: wake });
			rmSync(join(folder, "parked"), { recursive: true, force: true });
			writeFileSync(join(folder, "parked"), "");
			expect(() => unmarked.turnEnded(true), "its marker unwritten").toThrow();
			expect(existsSync(wake), "its wake taken back").toBe(false);
			unmarked.stop();
			expect(asked, "never parked").toEqual([]);
		} finally {
			rmSync(join(folder, "parked"), { force: true });
			host.dispose();
		}
	});

	it("keeps a run going at a turn's end while a window views it or something else holds it", () => {
		const host = installTestHost();
		const asked: string[] = [];
		let viewed = true;
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => true;
		host.host.wakeHeld = () => true;
		host.host.viewed = () => viewed;
		const wake = join(folder, "conversation.wake");
		try {
			const seen = watching(session({ isIdle: () => false }), {
				MYCELIUM_WAKE: wake,
			});
			expect(seen.turnEnded(true)).toBe("a window views its run");
			seen.stop();

			viewed = false;
			const waited = watching(
				session({ isIdle: () => false, hasPendingMessages: () => true }),
				{ MYCELIUM_WAKE: wake },
			);
			expect(waited.turnEnded(true), "messages wait for it").not.toBe(
				undefined,
			);
			waited.stop();

			// Past a drain's ceiling the host wakes it at once, so stepping
			// off would park and wake it in a loop. Its drain still stands,
			// and the host's own answer wins over it, even in a child.
			host.host.wakeHeld = () => false;
			host.host.drains = () => true;
			const through = watching(session({ isIdle: () => false }), {
				MYCELIUM_WAKE: wake,
				PI_HOST_CHILD_KEY: "work-background",
			});
			expect(through.turnEnded(true), "its wake let through").toBe(
				"its host would wake it again here at once",
			);
			through.stop();

			expect(asked).toEqual([]);
			expect(existsSync(wake), "no wake written").toBe(false);
			expect(readParked(SESSION, folder)).toBeUndefined();
		} finally {
			host.dispose();
		}
	});

	// 21 November: 75 background conversations, each its own process since
	// the day before, held about 20 GB, and 37 had sent nothing for five
	// minutes while the half hour kept them (A2VLJN [ebe376a1]).
	it("parks a background host's conversation after five idle minutes, or sooner where its own limit is, while an attended host's waits its half hour", () => {
		const conversation = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		const parksAfter = (
			key: string,
			line = "on",
			viewed = false,
			platform: NodeJS.Platform | null = "linux",
		): number | undefined => {
			writeFileSync(parkSwitch(folder), `${line}\n`);
			// Each starts unparked, not woken from the one before's marker.
			rmSync(join(folder, "parked"), { recursive: true, force: true });
			const host = installTestHost(key);
			const asked: string[] = [];
			host.host.park = (id) => asked.push(id);
			host.host.viewed = () => viewed;
			try {
				clock = 0;
				const watched = watching(session(), conversation, [], platform);
				for (const at of [
					NAMED_PARK_AFTER_MS - 1,
					NAMED_PARK_AFTER_MS,
					BACKGROUND_PARK_AFTER_MS - 1,
					BACKGROUND_PARK_AFTER_MS,
					PARK_AFTER_MS - 1,
					PARK_AFTER_MS,
				]) {
					clock = at;
					if (watched.look() === undefined && asked.length > 0) {
						expect(
							readParked(SESSION, folder)?.afterMs,
							"its marker names the limit it parked under",
						).toBe(at);
						return at;
					}
				}
				return undefined;
			} finally {
				host.dispose();
			}
		};
		expect(parksAfter("one-background"), "background parks at five").toBe(
			BACKGROUND_PARK_AFTER_MS,
		);
		expect(parksAfter("one-attended"), "attended waits its half hour").toBe(
			PARK_AFTER_MS,
		);
		expect(
			parksAfter("one-background", "on", true),
			"background with a window on it waits its half hour",
		).toBe(PARK_AFTER_MS);
		expect(
			parksAfter("one-background", SESSION),
			"named in the switch, background parks at its two minutes",
		).toBe(NAMED_PARK_AFTER_MS);
		// 21 November: four Mac holders were lost as their sessions parked
		// (WCJQSG [1cf71a07]), so a Mac keeps its half hour.
		expect(
			parksAfter("one-background", "on", false, "darwin"),
			"background on macOS waits its half hour",
		).toBe(PARK_AFTER_MS);
		// Parking names no platform, so a Mac's guard holds only through the
		// process's own, which a runner of either kind stands in for here.
		const runner = process.platform;
		try {
			Object.defineProperty(process, "platform", { value: "darwin" });
			expect(
				parksAfter("one-background", "on", false, null),
				"background on a Mac, as parking reads it, waits its half hour",
			).toBe(PARK_AFTER_MS);
			Object.defineProperty(process, "platform", { value: "linux" });
			expect(
				parksAfter("one-background", "on", false, null),
				"background on Linux, as parking reads it, parks at five",
			).toBe(BACKGROUND_PARK_AFTER_MS);
		} finally {
			Object.defineProperty(process, "platform", { value: runner });
		}
	});

	// 4 December: Joel typed to a background conversation at 23:53 and
	// found it parked by 23:58, three times in half an hour, and asked
	// "why do you keep getting put to sleep?" (WCJQSG [2d69c5bb]).
	describe("a line its person wrote", () => {
		const conversation = () => ({
			MYCELIUM_WAKE: join(folder, "conversation.wake"),
		});
		const MINUTE = 60 * 1000;
		const at = (ms: number) => new Date(ms).toISOString();
		/** A session whose log says its person wrote to it at `spokeAt`, and a message a minute on. */
		const logged = (
			spokeAt: number,
			messageAt = spokeAt + MINUTE,
			between: readonly unknown[] = [],
		): Parkable =>
			session({
				sessionManager: {
					getSessionId: () => SESSION,
					getSessionFile: () => logOf(),
					getBranch: () => [
						{
							type: "custom",
							customType: PERSON_SPOKE,
							timestamp: at(spokeAt),
							data: spokeEntry(spokeAt),
						},
						...between,
						{ type: "message", timestamp: at(messageAt) },
					],
				} as unknown as Parkable["sessionManager"],
			});
		/**
		 * When a conversation parks, looked at each minute for two hours
		 * from a clock at nought, after `before` has had its watch: one
		 * in a background host no window views, unless told otherwise.
		 */
		const parksAt = (
			before: (watched: ReturnType<typeof watching>) => void,
			{
				line = "on",
				key = "one-background" as string | null,
				ctx = session(),
				stirs = [] as readonly number[],
				viewed = false,
				// Lines written later: the clock each is said at, and its time.
				lines = {} as Readonly<Record<number, number>>,
			} = {},
		): { at: number | undefined; afterMs: number | undefined } => {
			writeFileSync(parkSwitch(folder), `${line}\n`);
			rmSync(join(folder, "parked"), { recursive: true, force: true });
			const host = key === null ? undefined : installTestHost(key);
			const asked: string[] = [];
			if (host) {
				host.host.park = (id) => asked.push(id);
				host.host.viewed = () => viewed;
			}
			try {
				clock = 0;
				const watched = watching(ctx, host ? conversation() : holder());
				before(watched);
				for (let now = MINUTE; now <= 120 * MINUTE; now += MINUTE) {
					clock = now;
					if (stirs.includes(now)) watched.stirred();
					const line = lines[now];
					if (line !== undefined) watched.spoke(line);
					if (watched.look() !== undefined) continue;
					if (host ? asked.length > 0 : exits.length > 0) {
						return { at: now, afterMs: readParked(SESSION, folder)?.afterMs };
					}
				}
				return { at: undefined, afterMs: undefined };
			} finally {
				host?.dispose();
			}
		};
		const wrote = (watched: ReturnType<typeof watching>) => watched.spoke(0);

		it("has a background conversation wait as one a window views does, where any other message leaves it five minutes", () => {
			expect(
				parksAt((watched) => watched.stirred()).at,
				"a message nobody typed",
			).toBe(BACKGROUND_PARK_AFTER_MS);
			expect(
				parksAt(wrote),
				"a line its person wrote, its marker naming the usual limit",
			).toEqual({ at: PARK_AFTER_MS, afterMs: PARK_AFTER_MS });
		});

		it("counts for an hour, through a message that stirs it, and then its five minutes are back", () => {
			expect(
				parksAt(wrote, { stirs: [28 * MINUTE] }).at,
				"stirred at twenty-eight minutes, it waits its half hour from then",
			).toBe(58 * MINUTE);
			expect(
				parksAt(wrote, { stirs: [25 * MINUTE, 50 * MINUTE] }),
				"stirred at twenty-five and at fifty, it parks as the hour ends, ten minutes idle",
			).toEqual({ at: PERSON_HOLDS_MS, afterMs: BACKGROUND_PARK_AFTER_MS });
			expect(
				parksAt(wrote, { stirs: [25 * MINUTE, 50 * MINUTE, 58 * MINUTE] }).at,
				"stirred again two minutes short of the hour, it waits its five from then",
			).toBe(58 * MINUTE + BACKGROUND_PARK_AFTER_MS);
		});

		it("gives way to an ask to ease and to the switch naming it", () => {
			askToEase();
			expect(parksAt(wrote).at, "asked to ease, memory outranks the line").toBe(
				EASED_PARK_AFTER_MS,
			);
			rmSync(easePath(SESSION, folder), { force: true });
			expect(
				parksAt(wrote, { line: SESSION }).at,
				"named to prove parking, it keeps its two minutes",
			).toBe(NAMED_PARK_AFTER_MS);
		});

		it("makes no session wait longer than its usual limit", () => {
			expect(
				parksAt(wrote, { key: "one-attended" }).at,
				"in an attended host",
			).toBe(PARK_AFTER_MS);
			expect(
				parksAt(wrote, { viewed: true }).at,
				"a background conversation a window views",
			).toBe(PARK_AFTER_MS);
			expect(parksAt(wrote, { key: null }).at, "a plain pi").toBe(
				PARK_AFTER_MS,
			);
		});

		it("says in its awake note that their line keeps it, once idle past its five minutes", () => {
			writeFileSync(parkSwitch(folder), "on\n");
			const host = installTestHost("one-background");
			host.host.park = () => undefined;
			host.host.viewed = () => false;
			try {
				clock = 0;
				const watched = watching(session(), conversation());
				watched.spoke(0);
				clock = BACKGROUND_PARK_AFTER_MS - 1;
				expect(watched.look(), "short of five minutes").toBe(
					"not idle long enough",
				);
				clock = BACKGROUND_PARK_AFTER_MS;
				expect(watched.look(), "past them").toBe(KEPT_BY_LINE);
				expect(
					JSON.parse(readFileSync(awakePath(SESSION, folder), "utf8")),
				).toMatchObject({ why: KEPT_BY_LINE });
			} finally {
				host.dispose();
			}
		});

		it("is read from the session's log by the watch a reload starts", () => {
			expect(
				parksAt(() => undefined, { ctx: logged(-20 * MINUTE) }).at,
				"written twenty minutes before, idle since a minute after: half an hour from then",
			).toBe(11 * MINUTE);
			expect(
				parksAt(() => undefined, {
					ctx: logged(-61 * MINUTE, -2 * MINUTE),
				}).at,
				"written over an hour before, a message two minutes ago: five minutes from that",
			).toBe(3 * MINUTE);
		});

		it("stays ended, once a park has judged it, through a reload after its wake", () => {
			expect(
				parksAt(() => undefined, {
					ctx: logged(-20 * MINUTE, -MINUTE, [
						{
							type: "custom",
							customType: PERSON_SPOKE,
							timestamp: at(-10 * MINUTE),
							data: judgedEntry(-10 * MINUTE),
						},
					]),
				}).at,
				"a line twenty minutes ago, a park ten minutes ago, a message a minute ago",
			).toBe(4 * MINUTE);
		});

		/**
		 * What a park of a conversation its person wrote to at nought
		 * tells its log, parked as `how` has it a minute on or, left
		 * alone, by the idle rule.
		 */
		const judgedBy = (
			how: (
				host: ReturnType<typeof installTestHost>["host"],
				watched: ReturnType<typeof watching>,
			) => void,
			spokeAt: number | null = 0,
		): { parkedAt: number | undefined; judged: number[] } => {
			writeFileSync(parkSwitch(folder), "on\n");
			rmSync(join(folder, "parked"), { recursive: true, force: true });
			const host = installTestHost("one-background");
			const asked: string[] = [];
			const judged: number[] = [];
			host.host.park = (id) => asked.push(id);
			host.host.viewed = () => false;
			try {
				clock = 0;
				const watched = watching(session(), conversation(), [], "linux", {
					judged: (at) => judged.push(at),
				});
				if (spokeAt !== null) watched.spoke(spokeAt);
				clock = MINUTE;
				how(host.host, watched);
				for (; clock <= 120 * MINUTE; clock += MINUTE) {
					watched.look();
					if (asked.length > 0) return { parkedAt: clock, judged };
				}
				return { parkedAt: undefined, judged };
			} finally {
				host.dispose();
			}
		};

		it("is ended in its log by a park that judged it: the idle rule's, or its person's own under a drain", () => {
			expect(
				judgedBy(() => undefined),
				"the idle rule's",
			).toEqual({ parkedAt: PARK_AFTER_MS, judged: [PARK_AFTER_MS] });
			expect(
				judgedBy((host, watched) => {
					host.draining = () => true;
					expect(watched.parkNow(), "their own Park").toBeUndefined();
				}),
				"their own Park, though its host drains",
			).toEqual({ parkedAt: MINUTE, judged: [MINUTE] });
			expect(
				judgedBy((host) => {
					host.rolling = () => true;
					host.viewed = () => true;
				}),
				"the idle rule's while a roll waits on its window",
			).toEqual({ parkedAt: PARK_AFTER_MS, judged: [PARK_AFTER_MS] });
		});

		it("stands through a park its host's drain or roll made, which judged nothing", () => {
			expect(
				judgedBy((host) => {
					host.draining = () => true;
				}),
				"a drain's",
			).toEqual({ parkedAt: MINUTE, judged: [] });
			expect(
				judgedBy((host) => {
					host.rolling = () => true;
				}),
				"a roll's",
			).toEqual({ parkedAt: MINUTE, judged: [] });
		});

		it("tells its log nothing at a park no line of theirs stood at", () => {
			expect(
				judgedBy(() => undefined, null),
				"nothing written",
			).toEqual({ parkedAt: BACKGROUND_PARK_AFTER_MS, judged: [] });
			expect(
				judgedBy(() => undefined, -PERSON_HOLDS_MS),
				"written an hour before",
			).toEqual({ parkedAt: BACKGROUND_PARK_AFTER_MS, judged: [] });
		});

		it("says a run, not their line, where a run is what keeps it", () => {
			writeFileSync(parkSwitch(folder), "on\n");
			const host = installTestHost("one-background");
			host.host.park = () => undefined;
			host.host.viewed = () => false;
			try {
				clock = 0;
				const watched = watching(
					session({ isIdle: () => false }),
					conversation(),
				);
				watched.spoke(0);
				clock = BACKGROUND_PARK_AFTER_MS;
				const why = watched.look();

				expect(why, "something keeps it").toBeDefined();
				expect(why, "and it isn't their line").not.toBe(KEPT_BY_LINE);
			} finally {
				host.dispose();
			}
		});

		it("never counts a line as written after now", () => {
			expect(
				parksAt((watched) => watched.spoke(90 * MINUTE), {
					stirs: [25 * MINUTE, 50 * MINUTE],
				}),
				"dated ninety minutes ahead, its hour still ends an hour from now",
			).toEqual({ at: PERSON_HOLDS_MS, afterMs: BACKGROUND_PARK_AFTER_MS });
		});

		it("starts its hour again at a later line, which an earlier time said late pulls nothing back from", () => {
			const again = { [40 * MINUTE]: 40 * MINUTE };
			const stirs = [25 * MINUTE, 65 * MINUTE];
			expect(
				parksAt(wrote, { lines: again, stirs }),
				"a second line at forty minutes: its half hour from the stir after",
			).toEqual({ at: 95 * MINUTE, afterMs: PARK_AFTER_MS });
			expect(
				parksAt(wrote, {
					lines: { ...again, [41 * MINUTE]: -30 * MINUTE },
					stirs,
				}),
				"and words written before it, taken a minute after",
			).toEqual({ at: 95 * MINUTE, afterMs: PARK_AFTER_MS });
		});
	});

	/**
	 * The node asks this session to ease at `at` on the test's clock, so
	 * the ask and the watch share one timeline (#1976 F46).
	 */
	const askToEase = (at = 0) => {
		mkdirSync(join(folder, "ease"), { recursive: true });
		writeFileSync(easePath(SESSION, folder), '{"at":"now","why":"memory"}\n');
		utimesSync(easePath(SESSION, folder), at / 1000, at / 1000);
	};

	// 22 November: the node asks idle sessions to park soon while its
	// machine reads over, through a file of their own rather than the
	// switch every session shares (KP0L6A [1b7b2cd5]).
	it("parks a background conversation asked to ease after two minutes unless the switch says off, taking the ask back as it parks", () => {
		const conversation = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		const eased = () => existsSync(easePath(SESSION, folder));
		const parksAfter = (
			line: string,
			{
				viewed = false,
				platform = "linux",
				env = conversation,
			}: {
				viewed?: boolean;
				platform?: NodeJS.Platform;
				env?: NodeJS.ProcessEnv;
			} = {},
		): number | undefined => {
			writeFileSync(parkSwitch(folder), `${line}\n`);
			rmSync(join(folder, "parked"), { recursive: true, force: true });
			askToEase();
			const host = installTestHost("one-background");
			const asked: string[] = [];
			host.host.park = (id) => asked.push(id);
			host.host.viewed = () => viewed;
			try {
				clock = 0;
				const watched = watching(session(), env, [], platform);
				for (const at of [
					EASED_PARK_AFTER_MS - 1,
					EASED_PARK_AFTER_MS,
					BACKGROUND_PARK_AFTER_MS - 1,
					BACKGROUND_PARK_AFTER_MS,
					PARK_AFTER_MS - 1,
					PARK_AFTER_MS,
				]) {
					clock = at;
					if (watched.look() === undefined && asked.length > 0) {
						expect(eased(), "its ask is taken back as it parks").toBe(false);
						expect(
							readParked(SESSION, folder)?.afterMs,
							"its marker names the limit it parked under",
						).toBe(at);
						return at;
					}
				}
				expect(eased(), "awake, its ask stays").toBe(true);
				return undefined;
			} finally {
				host.dispose();
			}
		};
		expect(parksAfter("on"), "switch on").toBe(EASED_PARK_AFTER_MS);
		expect(parksAfter(""), "switch empty").toBe(EASED_PARK_AFTER_MS);
		expect(parksAfter("off"), "the switch says off").toBeUndefined();
		expect(
			parksAfter("on\noff"),
			"off beats the ask, not the switch's own rule",
		).toBe(BACKGROUND_PARK_AFTER_MS);
		expect(
			parksAfter("on", { viewed: true }),
			"a window on it keeps its half hour",
		).toBe(PARK_AFTER_MS);
		expect(
			parksAfter("", { viewed: true }),
			"a window on it, switch empty, stays",
		).toBeUndefined();
		expect(
			parksAfter("on", { platform: "darwin" }),
			"macOS keeps its half hour",
		).toBe(PARK_AFTER_MS);
		expect(
			parksAfter("on", { env: { ...conversation, PI_PARK: "off" } }),
			"PI_PARK=off still wins",
		).toBeUndefined();
	});

	it("keeps an eased conversation awake while it holds anything", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		let idle = true;
		let jobs = 0;
		const stop = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => jobs,
		});
		try {
			writeFileSync(parkSwitch(folder), "\n");
			askToEase();
			clock = 0;
			const watched = watching(session({ isIdle: () => idle }), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			clock = EASED_PARK_AFTER_MS;
			jobs = 1;
			expect(watched.look()).toBe("background jobs are out");
			jobs = 0;
			typed = "half a thought";
			expect(watched.look()).toBe("text is typed and unsent");
			typed = "";
			idle = false;
			expect(watched.look()).toBe(RUN_UNDER_WAY);
			idle = true;
			watched.prompting(true);
			clock += EASED_PARK_AFTER_MS;
			expect(watched.look()).toBe("a prompt is open");
			expect(asked, "nothing parked").toEqual([]);
			expect(existsSync(easePath(SESSION, folder)), "its ask stays").toBe(true);
		} finally {
			stop();
			host.dispose();
		}
	});

	it("honours no ask dated ahead of its clock, as a clock stepped back leaves one", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		try {
			writeFileSync(parkSwitch(folder), "\n");
			askToEase(EASE_LASTS_MS);
			clock = 0;
			const watched = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			clock = EASED_PARK_AFTER_MS;
			expect(watched.look(), "an ask from its future parks nobody").toBe(
				"parking is off",
			);
			expect(asked).toEqual([]);
		} finally {
			host.dispose();
		}
	});

	it("lets an ask nobody wrote again in half an hour lapse, handing it back to the switch's rule", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			askToEase(0);
			const started = EASE_LASTS_MS - EASED_PARK_AFTER_MS;
			clock = started;
			const watched = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			clock = EASE_LASTS_MS + 1;
			expect(watched.look(), "a lapsed ask parks nobody early").toBe(
				"not idle long enough",
			);
			expect(asked).toEqual([]);
			clock = started + BACKGROUND_PARK_AFTER_MS;
			expect(watched.look(), "the switch's own rule parks it").toBe(undefined);
			expect(asked).toEqual([SESSION]);
			expect(readParked(SESSION, folder)?.afterMs).toBe(
				BACKGROUND_PARK_AFTER_MS,
			);
		} finally {
			host.dispose();
		}
	});

	it("never eases a plain pi, whose window its person may have open", () => {
		// Dated on the fake clock, or the skew bound alone would refuse it
		// and this would pin no scope (#1976 F74).
		askToEase();
		writeFileSync(parkSwitch(folder), "\n");
		const watched = watching();
		// Two minutes in: well inside the ask's half hour, and past its limit.
		clock = EASED_PARK_AFTER_MS;
		expect(watched.look()).toBe("parking is off");
	});

	it("takes back an ask to ease as it wakes, keeping it through a stop or a reload", () => {
		const ease = () => {
			mkdirSync(join(folder, "ease"), { recursive: true });
			writeFileSync(easePath(SESSION, folder), "{}\n");
		};
		const eased = () => existsSync(easePath(SESSION, folder));
		ease();
		const started = watching();
		expect(eased(), "a plain start keeps it").toBe(true);
		started.stop();
		expect(
			eased(),
			"a reload, or a host's stop that resumes it, keeps it",
		).toBe(true);
		writeParked(
			{
				session: SESSION,
				sessionFile: logOf(),
				cwd: "/src",
				addresses: [],
				parkedAt: new Date(0).toISOString(),
				pid: HELD_PID,
				wake: join(folder, "held.wake"),
			},
			folder,
		);
		watching().stop();
		expect(eased(), "a wake takes it back").toBe(false);
	});

	it("keeps a background host's conversation awake when PI_PARK is off for it or the switch is off, and parks it at once in a drain", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		let draining = false;
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => draining;
		try {
			writeFileSync(parkSwitch(folder), "\n");
			clock = 0;
			const switchedOff = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			clock = PARK_AFTER_MS;
			expect(switchedOff.look(), "no switch, no park").toBe("parking is off");
			expect(asked, "nothing asked with the switch off").toEqual([]);
			switchedOff.stop();
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const off = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
				PI_PARK: "off",
			});
			clock = PARK_AFTER_MS;
			expect(off.look()).toBe("parking is off");
			expect(asked).toEqual([]);
			off.stop();
			clock = 0;
			const drained = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			expect(drained.look(), "undrained, it waits").toBe(
				"not idle long enough",
			);
			draining = true;
			expect(drained.look(), "drained, it parks at once").toBeUndefined();
			expect(asked).toEqual([SESSION]);
			expect(
				readParked(SESSION, folder)?.afterMs,
				"a drain's park says so, and its wake isn't the rule's",
			).toBe(0);
			drained.stop();
			writeFileSync(parkSwitch(folder), "\n");
			clock = 0;
			const drainedSwitchedOff = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			expect(
				drainedSwitchedOff.look(),
				"a drain parks it with the switch off too",
			).toBeUndefined();
			expect(asked).toEqual([SESSION, SESSION]);
			drainedSwitchedOff.stop();
			writeFileSync(parkSwitch(folder), "off\n");
			clock = 0;
			const drainedLineOff = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			expect(
				drainedLineOff.look(),
				"a drain parks it under a line off too",
			).toBeUndefined();
			expect(asked).toEqual([SESSION, SESSION, SESSION]);
		} finally {
			host.dispose();
		}
	});

	// 22 November, 05:52: 26 of 78 background conversations, 8.8 GB, stayed
	// awake only for a bash call, most a loop waiting on another run's rc.
	it("parks a background host's conversation with only bash calls out where its host carries them, and stays for anything else", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		let carries = true;
		let viewed = false;
		host.host.park = (id) => asked.push(id);
		host.host.carries = () => carries;
		host.host.viewed = () => viewed;
		// As job-workflow's own: a job whose spec can't carry it (a shell
		// whose tee won't outlive pi) holds, whatever the host keeps.
		const shell = (over: Record<string, unknown> = {}) => ({
			kind: "shell",
			keep: join(folder, "kept"),
			pid: 2 ** 22 + 1,
			mark: "a-mark",
			startedAt: 0,
			...over,
		});
		const out: {
			id: string;
			kind: string;
			label: string;
			carry?: { kind: string; [field: string]: unknown };
		}[] = [
			{
				id: "j1",
				kind: "shell",
				label: "until grep -q rc= run.log",
				carry: shell(),
			},
		];
		let unsaid = 0;
		const stopJobs = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => out.length + unsaid,
			running: () => out,
			holds: (carriable = () => true) =>
				out.filter((job) => job.carry === undefined || !carriable(job.carry)),
		});
		const env = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const onMac = watching(session(), env, [], "darwin");
			const watched = watching(session(), env, [], "linux");
			clock = BACKGROUND_PARK_AFTER_MS;

			carries = false;
			expect(watched.look(), "a host that can't keep it").toBe(
				"a command is out (j1: until grep -q rc= run.log)",
			);
			carries = true;
			viewed = true;
			clock = PARK_AFTER_MS;
			expect(watched.look(), "a window views it").toBe(
				"a command is out (j1: until grep -q rc= run.log)",
			);
			viewed = false;
			expect(onMac.look(), "a Mac's holder is lost in a park").toBe(
				"a command is out (j1: until grep -q rc= run.log)",
			);
			onMac.stop();
			out.push({ id: "j2", kind: "subagent", label: "k7-read" });
			expect(watched.look(), "a fleet goes nowhere").toBe(
				"a fleet is out (j2: k7-read)",
			);
			out.pop();
			// One its watch would wake for at once holds it, rather than a park
			// and a wake every few minutes (#1981 F72).
			out.push({
				id: "j4",
				kind: "shell",
				label: "sleep 1d",
				carry: shell({ startedAt: PARK_AFTER_MS - CALLS_WATCHED_MS }),
			});
			expect(watched.look(), "a call a day old").toBe(
				"a command is out (j4: sleep 1d)",
			);
			out.pop();
			// A drain lists heavy runs only from awake conversations, so a
			// suite or a build a park carried would be cut by a drained
			// restart (#1981 F70).
			out.push({
				id: "j6",
				kind: "shell",
				label: "pnpm test",
				carry: shell(),
			});
			expect(watched.look(), "a heavy run").toBe(
				"a command is out (j6: pnpm test)",
			);
			out.pop();
			out.push({
				id: "j5",
				kind: "shell",
				label: "timeout 60",
				carry: shell({ deadline: PARK_AFTER_MS }),
			});
			expect(watched.look(), "a call past its limit").toBe(
				"a command is out (j5: timeout 60)",
			);
			out.pop();
			out.push({ id: "j3", kind: "shell", label: "tee run.log" });
			expect(watched.look(), "a call that can't outlive pi").toBe(
				"a command is out (j3: tee run.log)",
			);
			unsaid = 1;
			expect(
				watched.look(),
				"a held call beside an end not yet said names neither",
			).toBe("background jobs are out");
			out.pop();
			expect(watched.look(), "an end not yet said").toBe(
				"background jobs are out",
			);
			unsaid = 0;
			expect(asked, "nothing parked yet").toEqual([]);

			expect(watched.look(), "only a carried call: it parks").toBeUndefined();
			expect(asked).toEqual([SESSION]);
		} finally {
			stopJobs();
			host.dispose();
		}
	});

	// A rolling child's host code is stale, but a background host still
	// parks it only over what its park can carry: a bash call it keeps
	// goes on in the next child, a fleet would be lost.
	it("rolls a background host's conversation over a bash call its host carries, and not over a fleet", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.carries = () => true;
		host.host.rolling = () => true;
		const out: {
			id: string;
			kind: string;
			label: string;
			carry?: { kind: string; [field: string]: unknown };
		}[] = [
			{ id: "j2", kind: "subagent", label: "k7-read" },
			{
				id: "j1",
				kind: "shell",
				label: "until grep -q rc= run.log",
				carry: {
					kind: "shell",
					keep: join(folder, "kept"),
					pid: 2 ** 22 + 1,
					mark: "a-mark",
					startedAt: 0,
				},
			},
		];
		const stopJobs = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => out.length,
			running: () => out,
			holds: (carriable = () => true) =>
				out.filter((job) => job.carry === undefined || !carriable(job.carry)),
		});
		const env = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			clock = 0;
			const watched = watching(session(), env, [], "linux");
			expect(watched.look(), "a fleet holds it, stale or not").toBe(
				"a fleet is out (j2: k7-read)",
			);
			expect(asked).toEqual([]);
			out.shift();
			expect(
				watched.look(),
				"stale, it parks at once over the carried call",
			).toBeUndefined();
			expect(asked).toEqual([SESSION]);
		} finally {
			stopJobs();
			host.dispose();
		}
	});

	// 28 November: two children a window kept on stale host code held
	// 1.39 GB, one on code from 25 November. A window no longer keeps a
	// stale child, but its person still sees no run cut mid-turn: the
	// conversation rolls once its run ends, and a bash call its host
	// carries goes on in the fresh child, which the window follows.
	it("rolls a viewed conversation once its run ends, not mid-turn, over a bash call its host carries", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		let rolling = false;
		host.host.park = (id) => asked.push(id);
		host.host.carries = () => true;
		host.host.viewed = () => true;
		host.host.rests = () => true;
		host.host.rolling = () => rolling;
		host.host.wakeHeld = () => rolling;
		const out = [
			{
				id: "j1",
				kind: "shell",
				label: "until grep -q rc= run.log",
				carry: {
					kind: "shell",
					keep: join(folder, "kept"),
					pid: 2 ** 22 + 1,
					mark: "a-mark",
					startedAt: 0,
				},
			},
		];
		const stopJobs = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => out.length,
			running: () => out,
			holds: (carriable = () => true) =>
				out.filter((job) => !carriable(job.carry)),
		});
		let idle = false;
		const env = { MYCELIUM_WAKE: join(folder, "conversation.wake") };
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const watched = watching(
				session({ isIdle: () => idle }),
				env,
				[],
				"linux",
			);
			idle = true;
			clock = PARK_AFTER_MS;
			expect(watched.look(), "current, its window's call holds it").toBe(
				"a command is out (j1: until grep -q rc= run.log)",
			);
			idle = false;
			rolling = true;
			expect(watched.turnEnded(true), "stale, mid-turn").toBe(
				"a window views its run",
			);
			expect(watched.look(), "stale, mid-run").toBe(RUN_UNDER_WAY);
			expect(asked, "no run cut").toEqual([]);
			idle = true;
			expect(
				watched.look(),
				"its run over, it rolls over the carried call",
			).toBeUndefined();
			expect(asked).toEqual([SESSION]);
			watched.stop();
		} finally {
			stopJobs();
			host.dispose();
		}
	});

	// #2500's council, F43 and F28: a roll redraws the window it follows
	// onto the fresh child, so it waits for the screen rest a host restart
	// waits for, and for its person to leave it, as a restart in place does.
	it("rolls a viewed conversation only once its screen rests and its person has left it", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		let rests = false;
		host.host.park = (id) => asked.push(id);
		host.host.viewed = () => true;
		host.host.rolling = () => true;
		host.host.rests = () => rests;
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const watched = watching(
				session(),
				{ MYCELIUM_WAKE: join(folder, "conversation.wake") },
				[],
				"linux",
			);
			watched.present();
			expect(watched.look(), "an overlay open, it waits its time").toBe(
				"not idle long enough",
			);
			rests = true;
			expect(watched.look(), "at rest, its person just there").toBe(
				"not idle long enough",
			);
			clock = UNWATCHED_MS - 1;
			watched.stirred();
			expect(watched.look(), "its person there under ten minutes ago").toBe(
				"not idle long enough",
			);
			expect(asked, "nothing redrawn under its person").toEqual([]);
			clock = UNWATCHED_MS;
			watched.stirred();
			expect(
				watched.look(),
				"at rest, its person gone ten minutes, it rolls at once",
			).toBeUndefined();
			expect(asked).toEqual([SESSION]);
			watched.stop();
		} finally {
			host.dispose();
		}
	});

	// #2500's council, F87 and F105: the reload an install move brings
	// starts the watch afresh, on a stale child whose host may be from
	// before it could say its screen rests. Neither reads as a person gone
	// from a screen at rest: the watch's start counts as its person's last
	// presence, and a host that can't say its screen rests parks at its
	// usual time rather than rolling at once.
	it("rolls a viewed conversation under a fresh watch only once its person has had ten minutes to leave, and never at once on a host that can't say its screen rests", () => {
		const rollsAt = (says: boolean): number | undefined => {
			const host = installTestHost("one-background");
			const asked: string[] = [];
			host.host.park = (id) => asked.push(id);
			host.host.viewed = () => true;
			host.host.rolling = () => true;
			if (says) host.host.rests = () => true;
			try {
				writeFileSync(parkSwitch(folder), "on\n");
				clock = 0;
				const watched = watching(
					session(),
					{ MYCELIUM_WAKE: join(folder, "conversation.wake") },
					[],
					"linux",
				);
				for (const at of [0, UNWATCHED_MS - 1, UNWATCHED_MS, PARK_AFTER_MS]) {
					clock = at;
					watched.stirred();
					if (at === PARK_AFTER_MS) clock += 1;
					if (watched.look() === undefined && asked.length > 0) return at;
				}
				return undefined;
			} finally {
				host.dispose();
			}
		};
		expect(rollsAt(true), "a host that says it rests").toBe(UNWATCHED_MS);
		expect(rollsAt(false), "a host from before it could say").toBeUndefined();
	});

	// #2500's council, F56: parking stops pi's screen, so a park on its
	// usual timer waits for the rest a roll does, though its person needn't
	// have left; their own Park goes at once.
	it("parks a viewed conversation on its usual timer only once its screen rests", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		let rests = false;
		host.host.park = (id) => asked.push(id);
		host.host.viewed = () => true;
		host.host.rests = () => rests;
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const watched = watching(
				session(),
				{ MYCELIUM_WAKE: join(folder, "conversation.wake") },
				[],
				"linux",
			);
			watched.present();
			clock = PARK_AFTER_MS;
			expect(watched.look(), "its time up, an overlay open").toBe(
				"its screen isn't at rest",
			);
			expect(asked, "nothing parked over the overlay").toEqual([]);
			rests = true;
			expect(watched.look(), "its overlay closed").toBeUndefined();
			expect(asked).toEqual([SESSION]);
			watched.stop();
		} finally {
			host.dispose();
		}
	});

	it("stays for every job a job host from before its holds says is out", () => {
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.carries = () => true;
		const stopJobs = announceJobHost(events, {
			start: () => {
				throw new Error("not started here");
			},
			pending: () => 1,
		});
		try {
			writeFileSync(parkSwitch(folder), "on\n");
			clock = 0;
			const watched = watching(
				session(),
				{ MYCELIUM_WAKE: join(folder, "conversation.wake") },
				[],
				"linux",
			);
			clock = PARK_AFTER_MS;
			expect(watched.look()).toBe("background jobs are out");
			expect(asked).toEqual([]);
		} finally {
			stopJobs();
			host.dispose();
		}
	});

	it("notes each wake with how long it rested, keeping a day of them", () => {
		const park = (parkedAt: number) =>
			writeParked(
				{
					session: SESSION,
					sessionFile: logOf(),
					cwd: "/src",
					addresses: [],
					parkedAt: new Date(parkedAt).toISOString(),
					pid: HELD_PID,
					wake: join(folder, "held.wake"),
				},
				folder,
			);
		park(1_000);
		clock = 61_000;
		watching().stop();
		expect(readWakes(SESSION, folder)).toEqual([
			{
				parkedAt: new Date(1_000).toISOString(),
				wokeAt: new Date(61_000).toISOString(),
				restedMs: 60_000,
			},
		]);
		watching().stop();
		expect(
			readWakes(SESSION, folder),
			"a start with no marker is no wake",
		).toHaveLength(1);
		park(100_000);
		clock = 130_000;
		watching().stop();
		expect(
			readWakes(SESSION, folder).map((wake) => wake.restedMs),
			"a second wake joins the first",
		).toEqual([60_000, 30_000]);
		const later = 61_000 + WAKES_KEPT_MS;
		park(later - 5_000);
		clock = later;
		watching().stop();
		expect(
			readWakes(SESSION, folder).map((wake) => wake.restedMs),
			"a wake a day old goes, and a younger one stays",
		).toEqual([30_000, 5_000]);
	});

	it("notes a wake in a host with the host's key and the limit it parked under, and one whose marker never said when it parked", () => {
		const host = installTestHost("one-background");
		// A drain's marker, saying nothing of when, as an older pi left it.
		const undated = {
			session: SESSION,
			sessionFile: logOf(),
			cwd: "/src",
			addresses: [],
			afterMs: 0,
			pid: HELD_PID,
			wake: join(folder, "held.wake"),
		};
		mkdirSync(join(folder, "parked"), { recursive: true });
		writeFileSync(
			join(folder, "parked", `${SESSION}.json`),
			JSON.stringify(undated),
		);
		try {
			clock = 61_000;
			watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			}).stop();
			expect(readWakes(SESSION, folder)).toEqual([
				{
					parkedAt: "",
					host: "one-background",
					afterMs: 0,
					wokeAt: new Date(61_000).toISOString(),
					restedMs: 0,
				},
			]);
		} finally {
			host.dispose();
		}
	});

	it("starts, and is parked no more, when its wake can't be noted", () => {
		writeParked(
			{
				session: SESSION,
				sessionFile: logOf(),
				cwd: "/src",
				addresses: [],
				parkedAt: new Date(1_000).toISOString(),
				pid: HELD_PID,
				wake: join(folder, "held.wake"),
			},
			folder,
		);
		// A folder where its file goes: no wake can be written there.
		mkdirSync(join(folder, "wakes", `${SESSION}.json`), { recursive: true });
		const woken: unknown[] = [];
		events.on(SESSION_WOKEN, (data) => woken.push(data));
		clock = 61_000;
		expect(() => watching().stop(), "the start goes on").not.toThrow();
		expect(readParked(SESSION, folder), "its marker is cleared").toBe(
			undefined,
		);
		expect(woken, "it says it woke").toEqual([{ session: SESSION }]);
	});

	it("keeps a hosted conversation awake through a drain when PI_PARK is off for it", () => {
		const host = installTestHost();
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.draining = () => true;
		try {
			const watched = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
				PI_PARK: "off",
			});
			expect(watched.look()).toBe("parking is off");
			expect(asked).toEqual([]);
		} finally {
			host.dispose();
		}
	});

	it("keeps a hosted conversation awake through a roll when PI_PARK is off for it", () => {
		const host = installTestHost();
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.rolling = () => true;
		try {
			const watched = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
				PI_PARK: "off",
			});
			expect(watched.look()).toBe("parking is off");
			expect(asked).toEqual([]);
		} finally {
			host.dispose();
		}
	});

	it("keeps a hosted conversation with no log awake, since its host wakes it from its log", () => {
		const host = installTestHost();
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		rmSync(logOf());
		try {
			const watched = watching(session(), {
				MYCELIUM_WAKE: join(folder, "conversation.wake"),
			});
			clock = NAMED_PARK_AFTER_MS;
			expect(watched.look()).toBe("its log isn't written yet");
			expect(asked, "nothing asked the host to park it").toEqual([]);
		} finally {
			host.dispose();
		}
	});

	it("says a person's session with no holder can never park, and nothing of a subagent's", () => {
		const said = noteNeverParks(session(), {}, folder, () => 5000);
		const subagent = noteNeverParks(
			session(),
			{ SUBAGENT_RUN_ID: "fleet-1" },
			folder,
		);

		expect({ said, subagent }).toEqual({ said: true, subagent: false });
		// Matched, since Linux signs it with its pid namespace too.
		expect(awake()).toMatchObject({
			session: SESSION,
			why: "no holder would wake it",
			since: new Date(5000).toISOString(),
			// Its own process, so a sweep clears the note once that has gone.
			pid: process.pid,
		});
	});
});
