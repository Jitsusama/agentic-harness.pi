/**
 * Whether a pi on this machine runs a session, by its record in the
 * quest workflow's registry: no record says none does, and one that
 * can't be read, or whose pi this machine can't say runs or not, says
 * what its caller has an unknown count as.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rosterDir, rosterPath } from "../../../../lib/core/session/roster.ts";
import {
	type Runs,
	runsAgain,
	runsByRecord,
	runsNow,
} from "../../../../lib/internal/carry/quest-here.ts";
import { currentProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import type { SessionRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	removeAll(made);
});

const SESSION = "01a19111-runs";

/** A session record as the quest workflow writes one. */
const RECORD: SessionRecord = {
	sessionId: SESSION,
	instanceId: "i-runs",
	cwd: "/home/w/src/app",
	quest: "QEST-20260101-RUNS01",
	openedAt: "2026-01-01T00:00:00.000Z",
};

/** A process this machine runs no more: a pid past any its kernel gives. */
const GONE = {
	hostId: hostname(),
	pid: 2 ** 22 + 7,
	startToken: "Thu Jan  1 00:00:00 2026",
};

/** A process on a machine this one can't ask of. */
const ELSEWHERE = { ...GONE, hostId: "another-machine" };

/** No host's roster keeps any session. */
const NONE_KEPT = () => new Map<string, string>();

/** A registry holding `text` as the session's record. */
function registryWith(text: string): string {
	const dir = folder(made, "registry");
	writeFileSync(join(dir, `${SESSION}.json`), text);
	return dir;
}

describe("whether a pi here runs a session, by its record", () => {
	it.each([
		["runs", true],
		["gone", false],
	] as const)(
		"is what its record's process says, %s, whatever an unknown counts as",
		(said, running) => {
			const dir = registryWith(JSON.stringify(RECORD));
			const asked: SessionRecord[] = [];
			const runs = (record: SessionRecord): Runs => {
				asked.push(record);
				return said;
			};

			expect(runsByRecord(dir, SESSION, !running, runs)).toBe(running);
			expect(asked, "the record it asked of").toEqual([RECORD]);
		},
	);

	it("is what an unknown counts as where this machine can't say whether its pi runs", () => {
		const dir = registryWith(JSON.stringify(RECORD));
		const runs = (): Runs => "unknown";

		expect(runsByRecord(dir, SESSION, true, runs), "counted as running").toBe(
			true,
		);
		expect(runsByRecord(dir, SESSION, false, runs), "counted as not").toBe(
			false,
		);
	});

	it("is what an unknown counts as where asking of its record throws", () => {
		const dir = registryWith(JSON.stringify(RECORD));
		const runs = (): Runs => {
			throw new Error("the machine couldn't be asked");
		};

		expect(runsByRecord(dir, SESSION, true, runs), "counted as running").toBe(
			true,
		);
		expect(runsByRecord(dir, SESSION, false, runs), "counted as not").toBe(
			false,
		);
	});

	it("is no, with nothing asked, where the session has no record, whatever an unknown counts as", () => {
		const dir = folder(made, "registry");
		const runs = () => {
			throw new Error("nothing is asked of no record");
		};

		expect(runsByRecord(dir, SESSION, true, runs), "counted as running").toBe(
			false,
		);
		expect(runsByRecord(dir, SESSION, false, runs), "counted as not").toBe(
			false,
		);
	});

	it.each([
		["is half written", '{"sessionId": "01a1'],
		["is no record", JSON.stringify({ sessionId: 7 })],
		["is no object", "null"],
	])("is what an unknown counts as where the record %s", (_what, text) => {
		const dir = registryWith(text);
		const runs = () => {
			throw new Error("nothing is asked of what is no record");
		};

		expect(runsByRecord(dir, SESSION, true, runs), "counted as running").toBe(
			true,
		);
		expect(runsByRecord(dir, SESSION, false, runs), "counted as not").toBe(
			false,
		);
	});

	it("is what an unknown counts as where the record can't be read", () => {
		const dir = folder(made, "registry");
		// A folder under the record's name: reading it fails, and not as gone.
		mkdirSync(join(dir, `${SESSION}.json`));

		expect(runsByRecord(dir, SESSION, true), "counted as running").toBe(true);
		expect(runsByRecord(dir, SESSION, false), "counted as not").toBe(false);
	});

	it("asks this machine where it is told nothing else: a record whose process is gone runs nowhere", () => {
		const dir = registryWith(JSON.stringify({ ...RECORD, process: GONE }));

		expect(runsByRecord(dir, SESSION, true), "a pi runs it").toBe(false);
	});

	// The gap this closes: such a record read as no pi running, so a tree
	// was moved from under one whose record this machine couldn't judge.
	it("asks this machine where it is told nothing else: a record that names no process counts as an unknown", () => {
		const dir = registryWith(JSON.stringify(RECORD));

		expect(runsByRecord(dir, SESSION, true), "counted as running").toBe(true);
		expect(runsByRecord(dir, SESSION, false), "counted as not").toBe(false);
	});
});

describe("what this machine says of whether a record's pi runs now", () => {
	it("is that it is gone where its process is gone from this machine", () => {
		expect(runsNow({ ...RECORD, process: GONE }, NONE_KEPT)).toBe("gone");
	});

	it("is that it runs where its process is one this machine runs", () => {
		const own = currentProcessIdentity();
		expect(own, "this process's own identity").toBeDefined();
		if (own === undefined) return;

		expect(runsNow({ ...RECORD, process: own }, NONE_KEPT)).toBe("runs");
	});

	it.each([
		["names no process", RECORD],
		["names a process on another machine", { ...RECORD, process: ELSEWHERE }],
	] as const)("is unknown where its record %s", (_what, record) => {
		expect(runsNow(record, NONE_KEPT)).toBe("unknown");
	});

	it.each([
		["names no process", RECORD],
		["names a process on another machine", { ...RECORD, process: ELSEWHERE }],
	] as const)(
		"is that it is gone where its record %s and says its session closed",
		(_what, record) => {
			const closed = { ...record, closedAt: "2026-01-02T00:00:00.000Z" };

			expect(runsNow(closed, NONE_KEPT)).toBe("gone");
		},
	);

	it("is that it runs where a host's roster keeps the session, though its record's process is gone", () => {
		const closed = {
			...RECORD,
			process: GONE,
			closedAt: "2026-01-02T00:00:00.000Z",
		};

		expect(runsNow(closed, () => new Map([[SESSION, "work-background"]]))).toBe(
			"runs",
		);
		expect(
			runsNow(closed, () => new Map([["another", "work-background"]])),
			"where the roster keeps another",
		).toBe("gone");
	});
});

// A settle lets a session's place here go, and has asked only the
// process its record names since before arrivals asked more.
describe("whether a pi here runs a session again, as a settle asks", () => {
	it("is yes where its record names a process this machine runs", () => {
		const own = currentProcessIdentity();
		expect(own, "this process's own identity").toBeDefined();
		if (own === undefined) return;
		const dir = registryWith(JSON.stringify({ ...RECORD, process: own }));

		expect(runsAgain(dir, SESSION), "a pi runs it").toBe(true);
	});

	it.each([
		["names a process gone from this machine", { ...RECORD, process: GONE }],
		["names no process", RECORD],
		["names a process on another machine", { ...RECORD, process: ELSEWHERE }],
	] as const)("is no where its record %s", (_what, record) => {
		const dir = registryWith(JSON.stringify(record));

		expect(runsAgain(dir, SESSION), "a pi runs it").toBe(false);
	});

	it("is no where its record can't be read, or is none", () => {
		const unread = folder(made, "registry");
		mkdirSync(join(unread, `${SESSION}.json`));

		expect(runsAgain(unread, SESSION), "one unread").toBe(false);
		expect(runsAgain(registryWith("null"), SESSION), "no record").toBe(false);
	});

	it("asks no host's roster: a session one keeps, whose record's process is gone, runs no more", () => {
		const hosted = "01a19111-0000-4000-8000-000000000001";
		vi.stubEnv("XDG_STATE_HOME", folder(made, "state"));
		mkdirSync(rosterDir(), { recursive: true });
		writeFileSync(
			rosterPath("work-background"),
			JSON.stringify({
				v: 1,
				key: "work-background",
				sessions: [
					{
						sessionId: hosted,
						file: "/home/w/logs/hosted.jsonl",
						cwd: "/home/w/src/app",
						attended: false,
						since: "2026-01-01T00:00:00.000Z",
					},
				],
			}),
		);
		const record = { ...RECORD, sessionId: hosted, process: GONE };
		const dir = folder(made, "registry");
		writeFileSync(join(dir, `${hosted}.json`), JSON.stringify(record));

		expect(runsNow(record), "what an arrival reads of it").toBe("runs");
		expect(runsAgain(dir, hosted), "what a settle reads").toBe(false);
	});
});
