/**
 * Whether the logs a session left here may be renamed: only where it
 * is known that no pi here writes them and no holder starts them, and
 * left, with why, wherever that can't be told.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	logInUse,
	PARKED_HERE,
	RUNS_HERE,
} from "../../../../lib/internal/carry/log-in-use.ts";
import type {
	ProcessIdentity,
	ProcessProbe,
} from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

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

/** Asks with nothing parked, the machine answering `found` of any process. */
function asked(registry: string, found: ProcessProbe = "gone") {
	const probed: ProcessIdentity[] = [];
	const why = logInUse(SESSION, registry, {
		probe: (process) => {
			probed.push(process);
			return found;
		},
		parked: () => false,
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

	it("says nothing where its record says it ended, whatever process it names", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(ITS_PI), "quit", NOW)),
		);

		expect(asked(registry, "matching")).toEqual({ why: undefined, probed: [] });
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

	it("asks this machine itself where it isn't told how", () => {
		const registry = registryWith(
			JSON.stringify(opened({ ...ITS_PI, hostId: "no machine by this name" })),
		);

		expect(logInUse(SESSION, registry)).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
	});
});
