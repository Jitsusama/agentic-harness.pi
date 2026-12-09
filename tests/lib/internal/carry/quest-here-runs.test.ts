/**
 * Whether a pi on this machine runs a session, by its record in the
 * quest workflow's registry: no record says none does, and one that
 * can't be read says what its caller has an unknown count as.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runsByRecord } from "../../../../lib/internal/carry/quest-here.ts";
import type { SessionRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-runs";

/** A session record as the quest workflow writes one. */
const RECORD: SessionRecord = {
	sessionId: SESSION,
	instanceId: "i-runs",
	cwd: "/home/w/src/app",
	quest: "QEST-20260101-RUNS01",
	openedAt: "2026-01-01T00:00:00.000Z",
};

/** A registry holding `text` as the session's record. */
function registryWith(text: string): string {
	const dir = folder(made, "registry");
	writeFileSync(join(dir, `${SESSION}.json`), text);
	return dir;
}

describe("whether a pi here runs a session, by its record", () => {
	it.each([true, false])(
		"is what its record's process says, %s, whatever an unknown counts as",
		(running) => {
			const dir = registryWith(JSON.stringify(RECORD));
			const asked: SessionRecord[] = [];
			const runs = (record: SessionRecord) => {
				asked.push(record);
				return running;
			};

			expect(runsByRecord(dir, SESSION, !running, runs)).toBe(running);
			expect(asked, "the record it asked of").toEqual([RECORD]);
		},
	);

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

	it("asks this machine's processes where it is told nothing else: a record of no process runs nowhere", () => {
		const dir = registryWith(JSON.stringify(RECORD));

		expect(runsByRecord(dir, SESSION, true), "a pi runs it").toBe(false);
	});
});
