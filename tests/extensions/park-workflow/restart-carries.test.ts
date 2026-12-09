/**
 * A plain pi starting again on the log it runs on, with bash calls
 * out: where the job workflow on its bus answers that it carries them,
 * the calls go with it rather than holding the start, and the watch
 * marks the log its exit starts again on, for the quit to carry by.
 *
 * On 9 December three sessions ran code ten to seventeen hours old,
 * each refused a start every ten minutes for a command it laid again
 * each time the last ended.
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
	parkSwitch,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import {
	answerRestartCarries,
	quitsToStartAgain,
} from "../../../lib/internal/session/restart-carries.ts";
import { CALLS_WATCHED_MS } from "../../../lib/internal/shell/carried.ts";
import { announceJobHost } from "../../../lib/jobs/index.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
const HELD_PID = 4242;
/** Now, on the watch's clock: past a day, so a call can be a day old. */
const NOW = 2 * CALLS_WATCHED_MS;

/** A job as its host lists it, with what a carry would take up. */
interface Out {
	id: string;
	kind: string;
	label: string;
	carry?: { kind: string; [field: string]: unknown };
}

let folder: string;
let events: EventBus;
let restarts: string[];
let shutdowns: number;
/** Whether a job workflow on the bus answers that it carries. */
let carrier: boolean;
/** The window niri says is focused. */
let focused: string;
let out: Out[];
let unsaid: number;
let stopJobs: () => void;

/** The log the session runs on. */
const log = () => join(folder, "session.jsonl");
/** A log a rollover wrote for it to start again on. */
const rolled = () => join(folder, "fresh.jsonl");

/** A bash call's carry, as the job workflow's own says it. */
const shell = (over: Record<string, unknown> = {}) => ({
	kind: "shell",
	keep: join(folder, "kept"),
	pid: 2 ** 22 + 1,
	mark: "a-mark",
	startedAt: NOW - 60_000,
	...over,
});

/** A bash call out, carried as `over` says. */
const call = (id: string, label: string, over = {}): Out => ({
	id,
	kind: "shell",
	label,
	carry: shell(over),
});

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "restart-carries-"));
	events = createEventBus();
	restarts = [];
	shutdowns = 0;
	carrier = true;
	focused = "another-window";
	out = [];
	unsaid = 0;
	writeFileSync(parkSwitch(folder), `${SESSION}\n`);
	writeFileSync(join(folder, "held.json"), JSON.stringify({ pid: HELD_PID }));
	writeFileSync(log(), "");
	writeFileSync(rolled(), "");
	answerRestartCarries(events, (asked) => carrier && asked === SESSION);
	// As the job workflow answers: a job with no carry, or one the
	// asker won't carry, holds.
	stopJobs = announceJobHost(events, {
		start: () => {
			throw new Error("not started here");
		},
		pending: () => out.length + unsaid,
		running: () => out,
		holds: (carriable = () => true) =>
			out.filter((job) => job.carry === undefined || !carriable(job.carry)),
	});
});

afterEach(() => {
	stopJobs();
	rmSync(folder, { recursive: true, force: true });
});

/** Watch a plain pi under its holder. */
const watching = () =>
	watch(
		{
			hasUI: true,
			cwd: "/src/a-project",
			isIdle: () => true,
			hasPendingMessages: () => false,
			shutdown: () => {
				shutdowns += 1;
			},
			ui: { getEditorText: () => "" },
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () => log(),
			} as unknown as Parkable["sessionManager"],
		},
		events,
		{
			env: {
				MYCELIUM_WAKE: join(folder, "held.wake"),
				MYCELIUM_AGAIN: join(folder, "held.again"),
			},
			args: [],
			pid: HELD_PID,
			switchPath: parkSwitch(folder),
			folder,
			now: () => NOW,
			exitWith: () => {},
			restartWith: (sessionFile) => {
				restarts.push(sessionFile);
			},
			setExitCode: () => {},
			say: () => {},
			focusedWindow: () => focused,
			clock: false,
		},
	);

/** Whether a quit on the session's own log would carry its calls. */
const carries = () => quitsToStartAgain(log());

/** Ask the watch to start the session again on `sessionFile`. */
const asked = (sessionFile = log(), byHand = false): RestartAsk => {
	const ask: RestartAsk = {
		session: SESSION,
		sessionFile,
		...(byHand ? { asked: true } : {}),
	};
	events.emit(RESTART_ASK, ask);
	return ask;
};

describe("starting again on the log it runs on, with bash calls out", () => {
	it("goes, and marks its log for the quit to carry by", () => {
		out.push(call("j1", "until grep -q rc= run.log"));
		const watched = watching();

		const ask = asked();

		expect(ask).toMatchObject({ restarting: true });
		expect(ask.why).toBeUndefined();
		expect(restarts).toEqual([log()]);
		expect(shutdowns).toBe(1);
		expect(carries(), "marked").toBe(true);
		watched.stop();
	});

	// A job workflow loaded from before this stops its calls at the
	// quit and says nothing: nobody answers, so the call holds.
	it("stays where nobody on its bus carries a start again", () => {
		carrier = false;
		out.push(call("j1", "until grep -q rc= run.log"));
		const watched = watching();

		expect(asked().why).toBe(
			"a command is out (j1: until grep -q rc= run.log)",
		);
		expect(carries(), "marked").toBe(false);
		expect(shutdowns).toBe(0);
		watched.stop();
	});

	// A start refused past the jobs is retried every ten minutes: a
	// mark left by one would let a quit its person types go unstopped.
	it("marks nothing where its person at the window holds it", () => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({ pid: HELD_PID, windows: [{ app_id: "its-window" }] }),
		);
		focused = "its-window";
		out.push(call("j1", "until grep -q rc= run.log"));
		const watched = watching();

		expect(asked().why).toBe("its window may be the one focused");
		expect(carries(), "marked").toBe(false);
		expect(restarts).toEqual([]);
		expect(shutdowns).toBe(0);
		watched.stop();
	});

	// `/harness restart`: its person chose the moment, at the window.
	it("goes with its calls where its person asks for it by hand", () => {
		writeFileSync(
			join(folder, "held.json"),
			JSON.stringify({ pid: HELD_PID, windows: [{ app_id: "its-window" }] }),
		);
		focused = "its-window";
		out.push(call("j1", "until grep -q rc= run.log"));
		const watched = watching();

		expect(asked(log(), true)).toMatchObject({ restarting: true });
		expect(carries(), "marked").toBe(true);
		watched.stop();
	});

	it("marks nothing where it stays", () => {
		out.push({ id: "j2", kind: "subagent", label: "k7-read" });
		const watched = watching();

		expect(asked().why, "a fleet goes nowhere").toBe(
			"a fleet is out (j2: k7-read)",
		);
		expect(carries(), "marked").toBe(false);
		expect(shutdowns).toBe(0);
		watched.stop();
	});

	// A fleet and a review round say a carry of their own, which a
	// move to a host takes: only the shell's goes with a start again.
	it.each([
		["subagent", "subagent", "a fleet is out (j3: k7-read)"],
		["review", "review-round", "a review watch is out (j3: k7-read)"],
	])("stays for a %s carried as %s", (kind, carried, why) => {
		out.push({ id: "j3", kind, label: "k7-read", carry: { kind: carried } });
		const watched = watching();

		expect(asked().why).toBe(why);
		expect(carries(), "marked").toBe(false);
		watched.stop();
	});

	it("stays for a call a day old, whose watch would have ended", () => {
		out.push(call("j4", "sleep 2d", { startedAt: NOW - CALLS_WATCHED_MS }));
		const watched = watching();

		expect(asked().why).toBe("a command is out (j4: sleep 2d)");
		watched.stop();
	});

	it("stays for a call past its time limit", () => {
		out.push(call("j5", "make all", { deadline: NOW - 1 }));
		const watched = watching();

		expect(asked().why).toBe("a command is out (j5: make all)");
		watched.stop();
	});

	// A drain lists heavy runs only from sessions awake.
	it("stays for a heavy run", () => {
		out.push(call("j6", "pnpm test"));
		const watched = watching();

		expect(asked().why).toBe("a command is out (j6: pnpm test)");
		watched.stop();
	});

	it("stays for an end not yet said", () => {
		out.push(call("j1", "until grep -q rc= run.log"));
		unsaid = 1;
		const watched = watching();

		expect(asked().why).toBe("background jobs are out");
		expect(carries(), "marked").toBe(false);
		watched.stop();
	});

	it("goes with no call out, marking its log all the same", () => {
		const watched = watching();

		expect(asked()).toMatchObject({ restarting: true });
		expect(carries(), "marked").toBe(true);
		watched.stop();
	});
});

// A rollover's fresh log is another log: its start reads nothing the
// quit wrote of the calls, so each still holds.
describe("starting again on another log, with a bash call out", () => {
	it("stays, as before", () => {
		out.push(call("j1", "until grep -q rc= run.log"));
		const watched = watching();

		expect(asked(rolled()).why).toBe(
			"a command is out (j1: until grep -q rc= run.log)",
		);
		expect(carries(), "marked").toBe(false);
		watched.stop();
	});

	it("goes with no call out, and marks only the log it starts on", () => {
		const watched = watching();

		expect(asked(rolled())).toMatchObject({ restarting: true });
		expect(restarts).toEqual([rolled()]);
		expect(carries(), "its own log marked").toBe(false);
		expect(quitsToStartAgain(rolled()), "the fresh log marked").toBe(true);
		watched.stop();
	});
});
