/**
 * An arrival's record whose folder is swapped for a link while it is
 * written (lib/internal/carry/arrival-record.ts): a fenced command of
 * the quest can do that, and the arrival runs outside its fence. The
 * write is stood in for here, so the swap falls where no test could
 * otherwise put it.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	arrivalRecordOf,
	recordArrival,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

/** What the write does once it has written, where a test says. */
const after: { swap?: () => void } = {};

vi.mock("../../../../lib/internal/write-whole.ts", async (original) => {
	const real =
		await original<typeof import("../../../../lib/internal/write-whole.ts")>();
	return {
		...real,
		writeWhole: (...args: Parameters<typeof real.writeWhole>) => {
			real.writeWhole(...args);
			after.swap?.();
		},
	};
});

const made: string[] = [];
afterEach(() => {
	after.swap = undefined;
	removeAll(made);
});

const SESSION = "01a19111-swapped";
const RECORD = {
	at: "2026-11-23T21:30:00.000Z",
	from: "optimus",
	whole: true,
	said: [],
};

describe("an arrival's record, written as its folder changes", () => {
	// Whoever is handed the record's path says it to the session as the
	// machine's word, so a record that may lie elsewhere is named by none.
	it("throws where the folder is a link by the time the record is written", () => {
		const scratch = folder(made, "scratch");
		const elsewhere = folder(made, "elsewhere");
		const arrivals = join(scratch, "arrivals");
		after.swap = () => {
			renameSync(arrivals, join(elsewhere, "moved"));
			symlinkSync(join(elsewhere, "moved"), arrivals);
		};

		expect(() => recordArrival(scratch, SESSION, RECORD)).toThrow(
			`${arrivals} is a link or no folder, by the time this arrival's record was written, so where that record lies isn't known.`,
		);
	});

	it("makes the folder, and a scratch that isn't there yet, and records there", () => {
		const scratch = join(folder(made, "workspaces"), "QEST-1");

		recordArrival(scratch, SESSION, RECORD);

		expect(
			JSON.parse(readFileSync(arrivalRecordOf(scratch, SESSION), "utf8")),
		).toEqual(RECORD);
	});

	it("records in a folder that is there already", () => {
		const scratch = folder(made, "scratch");
		mkdirSync(join(scratch, "arrivals"));

		recordArrival(scratch, SESSION, RECORD);

		expect(existsSync(arrivalRecordOf(scratch, SESSION)), "recorded").toBe(
			true,
		);
	});
});
