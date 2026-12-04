import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepInRecord,
	recordTakesLines,
} from "../../../extensions/production-cloud-guardian/door.ts";

let folder = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "door-record-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("the record", () => {
	const AT = "2026-12-03T23:00:00.000Z";
	const unjudged = (
		at: string,
		call = "kubectl delete ns x",
		caller?: string,
	) => JSON.stringify({ at, caller, unjudged: "words", call });
	const refusal = (at: string) =>
		JSON.stringify({ at, refused: "sign-in", call: "gcloud auth login" });
	const lines = (path: string) =>
		readFileSync(path, "utf8").split("\n").slice(0, -1);

	it("takes lines where its folder is, and none where it isn't", () => {
		expect(
			recordTakesLines(join(folder, "record.jsonl")),
			"a record in a folder that is there",
		).toBe(true);
		expect(
			recordTakesLines(join(folder, "absent", "record.jsonl")),
			"a record in no folder",
		).toBe(false);
		expect(
			keepInRecord(join(folder, "absent", "record.jsonl"), refusal(AT)),
			"a line kept in no folder",
		).toBe(false);
	});

	// Root opens a file whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"takes none where it can be added to and not read, as a line is added",
		() => {
			const record = join(folder, "record.jsonl");
			writeFileSync(record, "");
			chmodSync(record, 0o200);

			expect(recordTakesLines(record), "a record of mode 200").toBe(false);
			expect(keepInRecord(record, refusal(AT)), "a line kept in it").toBe(
				false,
			);
		},
	);

	it("keeps a call two callers couldn't have judged, once for each", () => {
		const record = join(folder, "record.jsonl");
		const by = (caller: string, second: number) =>
			unjudged(`2026-12-03T23:00:0${second}.000Z`, undefined, caller);

		keepInRecord(record, by("lane-1", 1));
		keepInRecord(record, by("lane-2", 2));
		keepInRecord(record, by("lane-2", 3));
		keepInRecord(record, by("lane-1", 4));

		expect(lines(record)).toEqual([
			by("lane-1", 1),
			by("lane-2", 2),
			by("lane-1", 4),
		]);
	});

	it("keeps each line after the last, in the order given", () => {
		const record = join(folder, "record.jsonl");

		const kept = [
			keepInRecord(record, refusal(AT)),
			keepInRecord(record, unjudged(AT)),
			keepInRecord(record, refusal("2026-12-03T23:00:01.000Z")),
		];

		expect(kept, "each said to be kept").toEqual([true, true, true]);

		expect(lines(record)).toEqual([
			refusal(AT),
			unjudged(AT),
			refusal("2026-12-03T23:00:01.000Z"),
		]);
	});

	it("keeps once a call that couldn't be judged the same way twice running", () => {
		const record = join(folder, "record.jsonl");

		keepInRecord(record, unjudged(AT));
		expect(
			keepInRecord(record, unjudged("2026-12-03T23:00:05.000Z")),
			"the record holds what the line says",
		).toBe(true);
		keepInRecord(record, unjudged("2026-12-03T23:00:06.000Z", "kubectl apply"));
		keepInRecord(record, unjudged("2026-12-03T23:00:07.000Z"));

		expect(lines(record)).toEqual([
			unjudged(AT),
			unjudged("2026-12-03T23:00:06.000Z", "kubectl apply"),
			unjudged("2026-12-03T23:00:07.000Z"),
		]);
	});

	it("keeps every refusal, the same one twice running too", () => {
		const record = join(folder, "record.jsonl");

		keepInRecord(record, refusal(AT));
		keepInRecord(record, refusal(AT));

		expect(lines(record)).toHaveLength(2);
	});

	it("starts a line of its own after a record cut short", () => {
		const record = join(folder, "record.jsonl");
		writeFileSync(record, '{"at":"2026-12-03T22:0');

		keepInRecord(record, refusal(AT));

		expect(lines(record)).toEqual(['{"at":"2026-12-03T22:0', refusal(AT)]);
	});
});
