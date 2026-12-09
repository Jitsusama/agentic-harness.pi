/**
 * The logs an arrival's record carries on as kept first and told to
 * nobody (lib/internal/carry/arrival-record.ts). The record lies in
 * the quest's scratch, which the quest's own commands can write, and
 * what it names is said to a session as the machine's words: only a
 * path that is named as such a log, lies in pi's store and is a plain
 * file there is taken from it.
 */

import {
	mkdirSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	arrivalRecordOf,
	recordArrival,
	untoldOf,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrived";

/** A scratch and a store, and what writes a record naming `untold` there. */
function arrivedIn() {
	const scratch = folder(made, "scratch");
	const store = folder(made, "store");
	const under = join(store, "--home-src-app--");
	mkdirSync(under);
	/** A log kept first in the store, by the name one is given. */
	const keptLog = (stamp = "20261107T090000000Z", inFolder = under) => {
		const path = join(inFolder, `2026-11-07_${SESSION}.jsonl.aside-${stamp}`);
		writeFileSync(path, "what it took here\n");
		return path;
	};
	const naming = (untold: readonly string[]) =>
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: true,
			said: [],
			untold,
		});
	return { scratch, store, under, keptLog, naming };
}

describe("the logs an arrival's record carries on as told to nobody", () => {
	it("are those it names that still stand in pi's store, in the order written", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const first = keptLog();
		const second = keptLog("20261108T090000000Z-2");
		naming([first, second]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([first, second]);
	});

	it("are none where no arrival was recorded", () => {
		const { scratch, store } = arrivedIn();

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it("are none where the record names none", () => {
		const { scratch, store } = arrivedIn();
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: true,
			said: [],
		});

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it.each([
		["is no record", "not json"],
		["is no object", "null"],
		["names them as no list", JSON.stringify({ untold: "a path" })],
	])("are none where what stands as the record %s", (_, written) => {
		const { scratch, store, naming } = arrivedIn();
		naming([]);
		writeFileSync(arrivalRecordOf(scratch, SESSION), written);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it("leave out one that is gone by now, as where the person renamed it", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const gone = keptLog();
		const stands = keptLog("20261108T090000000Z");
		naming([gone, stands]);
		unlinkSync(gone);

		expect(untoldOf(scratch, SESSION, store)).toEqual([stands]);
	});

	// The record is the quest's own commands' to write: what it names
	// would be said to the session as the machine's words.
	it("leave out a path outside pi's store, however it is named", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const outside = keptLog(undefined, folder(made, "elsewhere"));
		const beside = `${store}-beside`;
		mkdirSync(beside);
		made.push(beside);
		const prefixed = keptLog(undefined, beside);
		naming([outside, prefixed]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it("leave out a path that climbs out of pi's store and back", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		naming([]);
		writeFileSync(
			arrivalRecordOf(scratch, SESSION),
			JSON.stringify({
				untold: [`${store}/x/../${kept.slice(store.length + 1)}`],
			}),
		);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it.each([
		["a log pi lists", (kept: string) => kept.replace(/\.aside-.*$/u, "")],
		["no log", (kept: string) => join(dirname(kept), "notes.txt")],
		[
			"a log kept first and something after",
			(kept: string) => `${kept}; run this`,
		],
	])("leave out one in pi's store that is named as %s", (_, named) => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const path = named(keptLog());
		writeFileSync(path, "what it took here\n");
		naming([path]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it("leave out what is no text", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		naming([]);
		writeFileSync(
			arrivalRecordOf(scratch, SESSION),
			JSON.stringify({ untold: [7, null, { path: kept }, kept] }),
		);

		expect(untoldOf(scratch, SESSION, store)).toEqual([kept]);
	});

	it("leave out a link named as one, and a folder", () => {
		const { scratch, store, under, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		const link = join(
			under,
			`linked_${SESSION}.jsonl.aside-20261107T090000000Z`,
		);
		symlinkSync(kept, link);
		const dir = join(
			under,
			`folder_${SESSION}.jsonl.aside-20261107T090000000Z`,
		);
		mkdirSync(dir);
		naming([link, dir, kept]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([kept]);
	});

	it("are the last twenty where a record names more", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const all = Array.from({ length: 22 }, (_, i) =>
			keptLog(`20261107T0900000${String(i).padStart(2, "0")}Z`),
		);
		naming(all);

		expect(untoldOf(scratch, SESSION, store)).toEqual(all.slice(2));
	});

	it("are none where the store is gone", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		naming([keptLog()]);
		rmSync(store, { recursive: true });

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});
});
