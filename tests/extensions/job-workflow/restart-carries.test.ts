/**
 * A session quitting to start again on its own log lets its bash calls
 * go unstopped and names them in its log, as a move does, once its
 * process's exit was armed to start that log again; any other quit of
 * its own stops them as before, and the next start on the log takes
 * the carried calls up.
 */

import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import jobWorkflow from "../../../extensions/job-workflow/index.ts";
import { CARRIED_ENTRY } from "../../../extensions/job-workflow/moved.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import {
	restartCarried,
	startsAgainOn,
} from "../../../lib/internal/session/restart-carries.ts";
import { findJobHost, type Job } from "../../../lib/jobs/index.ts";
import { takesUpCarried } from "../../../lib/jobs/take-up.ts";

let folder: string;
/** The log the session runs on: one a case, so no mark outlives it. */
const file = () => join(folder, "session.jsonl");

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "restart-carries-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** Just enough of pi and a session, its log the entries it appends. */
function activate(log: unknown[] = [], id = "s1") {
	const handlers = new Map<string, ((e: unknown, c: unknown) => unknown)[]>();
	const events = createEventBus();
	const signals = new EventEmitter();
	const pi = {
		events,
		on: (name: string, handler: (e: unknown, c: unknown) => unknown) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => {},
		registerTool: () => {},
		sendUserMessage: () => {},
		appendEntry: (customType: string, data: unknown) =>
			log.push({ type: "custom", customType, data }),
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getBranch: () => log,
			getSessionId: () => id,
			getSessionFile: () => file(),
		},
		ui: {
			setStatus: () => {},
			theme: { fg: (_colour: string, text: string) => text },
			notify: () => {},
		},
	};
	jobWorkflow(pi as unknown as ExtensionAPI, { signals });
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? [])
			await withSession(id, () => handler(event, ctx));
	};
	return { events, log, signals, fire };
}

/** Whether a log entry is the custom entry `type`. */
function isCustom(entry: unknown, type: string): boolean {
	return (
		typeof entry === "object" &&
		entry !== null &&
		"customType" in entry &&
		entry.customType === type
	);
}

/** A session with one call out that another process could take up. */
async function withCallOut() {
	const pi = activate();
	await pi.fire("session_start", { reason: "startup" });
	const call = { handed: false };
	const job = findJobHost(pi.events)?.start({
		kind: "shell",
		label: "until grep -q rc= run.log",
		carry: {
			what: () => ({ kind: "made-up", of: "a call" }),
			handed: () => {
				call.handed = true;
			},
		},
	});
	/** The jobs its log names as carried, by label. */
	const carried = () =>
		pi.log
			.filter((entry) => isCustom(entry, CARRIED_ENTRY))
			.flatMap(
				(entry) => (entry as { data: { jobs: { label: string }[] } }).data.jobs,
			)
			.map((one) => one.label);
	/** Whether the call was told to stop. */
	const stopped = () => job?.signal.aborted === true;
	return { ...pi, call, carried, stopped };
}

describe("a session quitting to start again on its own log", () => {
	it("lets its call go unstopped and names it in its log", async () => {
		const pi = await withCallOut();

		startsAgainOn(file());
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual(["until grep -q rc= run.log"]);
		expect(pi.call.handed, "handed on").toBe(true);
		expect(pi.stopped(), "stopped").toBe(false);
	});

	it("stops its call at a quit its exit wasn't armed for", async () => {
		const pi = await withCallOut();

		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.call.handed, "handed on").toBe(false);
		expect(pi.stopped(), "stopped").toBe(true);
	});

	// A rollover's start: the exit opens a log this quit wrote nothing in.
	it("stops its call where the exit starts another log", async () => {
		const pi = await withCallOut();

		startsAgainOn(join(folder, "fresh.jsonl"));
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.stopped(), "stopped").toBe(true);
	});

	// Nothing takes the armed exit back, so no clock ends the carry: a
	// shutdown an hour in coming, or a clock stepped back, still starts
	// the log again, and a call stopped there would be stopped unsaid.
	it("carries at a quit long after its exit was armed", async () => {
		const pi = await withCallOut();
		const real = Date.now;

		startsAgainOn(file());
		Date.now = () => real() - 3_600_000;
		try {
			await pi.fire("session_shutdown", { reason: "quit" });
		} finally {
			Date.now = real;
		}

		expect(pi.carried()).toEqual(["until grep -q rc= run.log"]);
		expect(pi.stopped(), "stopped").toBe(false);
	});

	// A reload keeps its jobs for the next runtime, as it always did.
	it("carries nothing where a reload, not a quit, comes next", async () => {
		const pi = await withCallOut();

		startsAgainOn(file());
		await pi.fire("session_shutdown", { reason: "reload" });

		expect(pi.carried()).toEqual([]);
		expect(pi.call.handed, "handed on").toBe(false);
		expect(pi.stopped(), "stopped").toBe(false);
	});

	// The runtime a reload loads reads the mark off the process.
	it("carries at the quit that follows a reload", async () => {
		const pi = await withCallOut();

		startsAgainOn(file());
		await pi.fire("session_shutdown", { reason: "reload" });
		await pi.fire("session_start", { reason: "reload" });
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual(["until grep -q rc= run.log"]);
		expect(pi.stopped(), "stopped").toBe(false);
	});

	// A window closed or a logout as the start is under way: a signalled
	// pi kills what it started, and its log says the call was cut off.
	it("carries nothing at a signal, and its log says so", async () => {
		const pi = await withCallOut();

		startsAgainOn(file());
		pi.signals.emit("SIGTERM");
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.call.handed, "handed on").toBe(false);
		expect(JSON.stringify(pi.log), "the cut-off names the call").toContain(
			"until grep -q rc= run.log",
		);
	});
});

describe("the park watch asking whether a start again carries", () => {
	it("is answered for the session the job workflow holds", async () => {
		const pi = activate();
		await pi.fire("session_start", { reason: "startup" });

		expect(restartCarried(pi.events, "s1"), "its own").toBe(true);
		expect(restartCarried(pi.events, "another"), "another's").toBe(false);
	});

	it("is answered by nobody before a session opens or once it ends", async () => {
		const pi = activate();
		expect(restartCarried(pi.events, "s1"), "unopened").toBe(false);

		await pi.fire("session_start", { reason: "startup" });
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(restartCarried(pi.events, "s1"), "ended").toBe(false);
	});
});

describe("the pi opened on the log a start again left", () => {
	it("takes the carried call up under its id, once", async () => {
		const log: unknown[] = [];
		const first = activate(log);
		await first.fire("session_start", { reason: "startup" });
		const left = findJobHost(first.events)?.start({
			kind: "shell",
			label: "until grep -q rc= run.log",
			carry: {
				what: () => ({ kind: "made-up", of: "a call" }),
				handed: () => {},
			},
		});
		startsAgainOn(file());
		await first.fire("session_shutdown", { reason: "quit" });

		const taken: Job[] = [];
		const takes = (events: ReturnType<typeof createEventBus>) =>
			takesUpCarried(events, "made-up", () => ({
				start: (job) => {
					taken.push(job);
				},
			}));
		const next = activate(log);
		takes(next.events);
		await next.fire("session_start", { reason: "startup" });

		expect(taken.map((job) => job.id)).toEqual([left?.id]);
		expect(
			findJobHost(next.events)
				?.running?.()
				.map((job) => job.label),
		).toEqual(["until grep -q rc= run.log"]);

		// A third start on the same log finds it taken already.
		const third = activate(log);
		takes(third.events);
		await third.fire("session_start", { reason: "startup" });
		expect(taken.length).toBe(1);
	});
});
