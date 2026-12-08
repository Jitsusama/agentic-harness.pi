/**
 * Whether the logs a session left here may be renamed: only where it
 * is known that no pi here writes them and no holder starts them, and
 * left, with why, wherever that can't be told.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rosterDir, rosterPath } from "../../../../lib/core/session/roster.ts";
import {
	HOSTED_HERE,
	logInUse,
	PARKED_HERE,
	RUNS_HERE,
} from "../../../../lib/internal/carry/log-in-use.ts";
import { takePidNamespaceAs } from "../../../../lib/internal/process/pid-namespace.ts";
import type {
	ProcessIdentity,
	ProcessProbe,
} from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { writeParked } from "../../../../lib/internal/session/park.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
let savedStateHome: string | undefined;
beforeEach(() => {
	// What this machine keeps of parks and rosters, read by the defaults.
	savedStateHome = process.env.XDG_STATE_HOME;
	process.env.XDG_STATE_HOME = folder(made, "state");
	// As on a desk: a room's tests run in a pid namespace of their own.
	takePidNamespaceAs(false);
});
afterEach(() => {
	if (savedStateHome !== undefined) process.env.XDG_STATE_HOME = savedStateHome;
	else delete process.env.XDG_STATE_HOME;
	takePidNamespaceAs(undefined);
	removeAll(made);
});

const SESSION = "01a19111-in-use";
const NOW = new Date("2026-12-08T14:00:00.000Z");
const ITS_PI: ProcessIdentity = {
	hostId: "desk",
	pid: 4242,
	startToken: "2026-12-08T13:00:00.000Z",
};

/** How it ends where it couldn't be told. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/** A registry holding `written` as the session's record, or none. */
function registryWith(written?: string): string {
	const registry = folder(made, "registry");
	if (written !== undefined) {
		writeFileSync(join(registry, `${SESSION}.json`), written);
	}
	return registry;
}

/** The session's record as its pi opened it, naming `process`. */
function opened(process?: ProcessIdentity) {
	return openRecord({
		sessionId: SESSION,
		instanceId: "inst-1",
		cwd: "/work",
		...(process === undefined ? {} : { process }),
		now: NOW,
	});
}

/** Asks with nothing parked or hosted, the machine answering `found` of any process. */
function asked(registry: string, found: ProcessProbe = "gone", apart = false) {
	const probed: ProcessIdentity[] = [];
	const why = logInUse(SESSION, registry, {
		probe: (process) => {
			probed.push(process);
			return found;
		},
		parked: () => false,
		hosted: () => false,
		apart,
	});
	return { why, probed };
}

describe("whether the logs a session left here may be renamed", () => {
	it("says nothing where no pi here ever loaded it", () => {
		expect(asked(registryWith())).toEqual({ why: undefined, probed: [] });
	});

	it("says nothing where the process its record names is gone", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "gone")).toEqual({
			why: undefined,
			probed: [ITS_PI],
		});
	});

	it("says a pi here runs it where the process its record names still runs", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "matching").why).toBe(RUNS_HERE);
	});

	// A probe that timed out, or a record another host's name is on,
	// says nothing of whether its pi is gone.
	it("says it can't tell where this machine can't say whether that process runs", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "unknown").why).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
	});

	// Its own pi wrote that it ended, and a pi that swapped to another
	// session runs on under the same process, writing another log.
	it.each(["quit", "swapped", "signalled", "parked"] as const)(
		"says nothing where its own pi recorded that it ended, as %s, whatever process it names",
		(reason) => {
			const registry = registryWith(
				JSON.stringify(closeRecord(opened(ITS_PI), reason, NOW)),
			);

			expect(asked(registry, "matching")).toEqual({
				why: undefined,
				probed: [],
			});
		},
	);

	// A reader stamps these where it finds the process gone, and has
	// stamped them on sessions that ran; the session's own pi puts its
	// record right only on its next heartbeat.
	it.each(["died", "vanished"] as const)(
		"asks after the process where a reader recorded that it %s",
		(reason) => {
			const registry = registryWith(
				JSON.stringify(closeRecord(opened(ITS_PI), reason, NOW)),
			);

			expect(asked(registry, "matching")).toEqual({
				why: RUNS_HERE,
				probed: [ITS_PI],
			});
			expect(asked(registry, "gone").why).toBeUndefined();
			expect(asked(registry, "unknown").why).toBe(
				`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
			);
		},
	);

	it("says nothing where a reader recorded that it died and its record names no process", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(), "died", NOW)),
		);

		expect(asked(registry).why).toBeUndefined();
	});

	// A process in a pid namespace of its own sees none outside it, so
	// a pi that runs there reads as gone to it; one it does see runs.
	it("says it can't tell where the process reads as gone to one that sees none outside its own pid namespace", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "gone", true).why).toBe(
			`this process runs where it sees no process outside its own pid namespace, ${UNTOLD}`,
		);
		expect(asked(registry, "matching", true).why).toBe(RUNS_HERE);
		expect(
			asked(registry, "unknown", true).why,
			"one that can't be asked after is said as that",
		).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
		expect(
			asked(registryWith(), "gone", true).why,
			"one with no record here was loaded by no pi",
		).toBeUndefined();
	});

	it("says it can't tell where its open record names no process", () => {
		const registry = registryWith(JSON.stringify(opened()));

		expect(asked(registry).why).toBe(
			`its record here names no process, ${UNTOLD}`,
		);
	});

	it.each([
		["is no JSON", "{ half a rec"],
		["is no record", JSON.stringify({ sessionId: SESSION })],
	])("says it can't tell where its record %s", (_, written) => {
		expect(asked(registryWith(written)).why).toBe(
			`its record here is none this harness reads, ${UNTOLD}`,
		);
	});

	it("says it can't tell, and why, where its record can't be read", () => {
		const registry = registryWith();
		mkdirSync(join(registry, `${SESSION}.json`));

		expect(asked(registry).why).toMatch(
			new RegExp(
				`^its record here couldn't be read \\(EISDIR: .+\\), ${UNTOLD}$`,
				"u",
			),
		);
	});

	// Its holder's command names the log by its path.
	it("says it is held parked here before anything else is asked", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));
		const sessions: string[] = [];

		const why = logInUse(SESSION, registry, {
			probe: () => "gone",
			parked: (session) => {
				sessions.push(session);
				return true;
			},
		});

		expect(why).toBe(PARKED_HERE);
		expect(sessions).toEqual([SESSION]);
	});

	// A host takes up each conversation on its roster by its log's path,
	// while it runs and when it next starts.
	it("says a host here keeps it, whatever its record says, before any process is asked after", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(ITS_PI), "quit", NOW)),
		);
		const sessions: string[] = [];

		const why = logInUse(SESSION, registry, {
			probe: () => "gone",
			parked: () => false,
			hosted: (session) => {
				sessions.push(session);
				return true;
			},
		});

		expect(why).toBe(HOSTED_HERE);
		expect(sessions).toEqual([SESSION]);
	});

	it("reads this machine's own park marker where it isn't told how", () => {
		writeParked({
			session: SESSION,
			sessionFile: "/store/its.jsonl",
			cwd: "/work",
			addresses: [],
			parkedAt: NOW.toISOString(),
			pid: 4242,
			wake: "/state/wake",
		});

		expect(logInUse(SESSION, registryWith())).toBe(PARKED_HERE);
	});

	it("reads this machine's own host rosters where it isn't told how", () => {
		const hosted = "01a1be5c-fff0-70a1-9301-f505d5634bf6";
		mkdirSync(rosterDir(), { recursive: true });
		writeFileSync(
			rosterPath("work-background"),
			JSON.stringify({
				v: 1,
				key: "work-background",
				sessions: [
					{
						sessionId: hosted,
						file: `/store/${hosted}.jsonl`,
						cwd: "/work",
						attended: false,
						since: NOW.toISOString(),
					},
				],
			}),
		);

		expect(logInUse(hosted, registryWith())).toBe(HOSTED_HERE);
		expect(logInUse(SESSION, registryWith())).toBeUndefined();
	});

	it("reads whether this process is in a pid namespace apart where it isn't told", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));
		takePidNamespaceAs(true);

		expect(
			logInUse(SESSION, registry, {
				probe: () => "gone",
				parked: () => false,
				hosted: () => false,
			}),
		).toBe(
			`this process runs where it sees no process outside its own pid namespace, ${UNTOLD}`,
		);
	});

	it("asks this machine itself where it isn't told how", () => {
		const registry = registryWith(
			JSON.stringify(opened({ ...ITS_PI, hostId: "no machine by this name" })),
		);

		expect(logInUse(SESSION, registry)).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
	});
});
