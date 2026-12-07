/**
 * The record each arrival leaves in its quest's scratch, since a held
 * start's output ends with its hold.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type ArrivalRecord,
	arrivalLeftOf,
	arrivalRecordOf,
	leaveArrival,
	recordArrival,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrived";

function read(scratch: string): ArrivalRecord {
	return JSON.parse(readFileSync(arrivalRecordOf(scratch, SESSION), "utf8"));
}

describe("what an arrival leaves beside its done file", () => {
	const AT = "2026-12-07T07:01:00.000Z";

	it("leaves why it gave up and the files it lacked, by name", () => {
		const handover = join(folder(made, "scratch"), "handover", "tern");

		leaveArrival(
			handover,
			SESSION,
			{
				at: AT,
				whole: false,
				said: [
					{ kind: "failed", why: "An earlier failure." },
					{ kind: "waiting", file: "done", waited: 600, lacking: ["x"] },
					{ kind: "failed", why: "No file came in 25 minutes." },
				],
			},
			["2026-12-06_session.jsonl"],
		);

		expect(arrivalLeftOf(handover, SESSION)).toBe(
			join(handover, `${SESSION}.arrival.json`),
		);
		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).toEqual({
			session: SESSION,
			at: AT,
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: ["2026-12-06_session.jsonl"],
		});
	});

	it("says that it said no why, where an arrival that wasn't whole said none", () => {
		const handover = folder(made, "handover");

		leaveArrival(handover, SESSION, { at: AT, whole: false, said: [] }, []);

		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).toMatchObject({
			why: "It ended not whole and said no why.",
			lacking: [],
		});
	});

	it("takes away what an earlier arrival left once one comes whole, and nothing else", () => {
		const handover = folder(made, "handover");
		leaveArrival(handover, SESSION, { at: AT, whole: false, said: [] }, []);
		writeFileSync(join(handover, `${SESSION}.done.json`), "{}");

		leaveArrival(handover, SESSION, { at: AT, whole: true, said: [] }, []);

		expect(
			existsSync(arrivalLeftOf(handover, SESSION)),
			"nothing says it gave up",
		).toBe(false);
		expect(
			existsSync(join(handover, `${SESSION}.done.json`)),
			"its done file stays",
		).toBe(true);
	});

	it("makes no handover folder for an arrival that came whole", () => {
		const handover = join(folder(made, "scratch"), "handover", "tern");

		leaveArrival(handover, SESSION, { at: AT, whole: true, said: [] }, []);

		expect(existsSync(handover), "nothing was made").toBe(false);
	});
});

describe("an arrival's record", () => {
	it("keeps every line an arrival said, and whether it came whole", () => {
		const scratch = folder(made, "scratch");
		const record: ArrivalRecord = {
			at: "2026-11-23T21:30:00.000Z",
			from: join(scratch, "handover", "optimus"),
			whole: false,
			said: [
				{
					kind: "tree",
					path: "/home/arrived/src/app",
					branch: "topic",
					did: "refused",
					why: "git couldn't clone it.",
				},
			],
		};

		recordArrival(scratch, SESSION, record);

		expect(arrivalRecordOf(scratch, SESSION)).toBe(
			join(scratch, "arrivals", `${SESSION}.json`),
		);
		expect(read(scratch)).toEqual(record);
	});

	it("writes a later arrival of the same session over the one before", () => {
		const scratch = folder(made, "scratch");
		const first: ArrivalRecord = {
			at: "2026-11-23T21:30:00.000Z",
			from: "optimus",
			whole: false,
			said: [],
		};
		const again: ArrivalRecord = { ...first, at: "later", whole: true };

		recordArrival(scratch, SESSION, first);
		recordArrival(scratch, SESSION, again);

		expect(read(scratch)).toEqual(again);
	});
});
