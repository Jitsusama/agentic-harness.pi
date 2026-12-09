/**
 * The logs an arrival's record carries on as kept first and told to
 * nobody (lib/internal/carry/arrival-record.ts). The record lies in
 * the quest's scratch, which the quest's own commands can write, and
 * what it names is said to a session as the machine's words: only a
 * path that is named as such a log, lies in pi's store, is a plain
 * file there and names no other session is taken from it, and the
 * record itself is read only as a plain file.
 */

import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	ARRIVALS,
	arrivalRecordOf,
	RECORD_LIMIT,
	recordArrival,
	recordKeptFirst,
	tellOfKept,
	untoldOf,
} from "../../../../lib/internal/carry/arrival-record.ts";
import type { ArrivalLine } from "../../../../lib/internal/carry/arrive.ts";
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
		const path = join(inFolder, `2026-11-07_${SESSION}.jsonl.kept-${stamp}`);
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

	// Each such path begins with the store and leads to a plain file
	// named as a log kept first, so only how it is written tells it.
	it("leave out a path that climbs within pi's store, or out of it", () => {
		const { scratch, store, under, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		const elsewhere = folder(made, "elsewhere");
		const outside = keptLog(undefined, elsewhere);
		naming([]);
		writeFileSync(
			arrivalRecordOf(scratch, SESSION),
			JSON.stringify({
				untold: [
					`${under}/../${kept.slice(store.length + 1)}`,
					`${under}/../../${outside.slice(dirname(store).length + 1)}`,
				],
			}),
		);

		expect(dirname(elsewhere), "the two lie side by side").toBe(dirname(store));
		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	// Every log put aside on the machine is named so, whoever's it is.
	it("leave out a log kept first whose header names another session, and take one that names this", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const others = keptLog("20261107T090000000Z");
		writeFileSync(
			others,
			`${JSON.stringify({ type: "session", id: "01a19111-other" })}\n`,
		);
		const own = keptLog("20261108T090000000Z");
		writeFileSync(own, `${JSON.stringify({ type: "session", id: SESSION })}\n`);
		naming([others, own]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([own]);
	});

	it("leave out one that can't be looked at, and carry on the rest", () => {
		const { scratch, store, under, keptLog, naming } = arrivedIn();
		const first = keptLog("20261107T090000000Z");
		const second = keptLog("20261108T090000000Z");
		// A name longer than a disk takes: looking at it fails, and not
		// as a file that is gone.
		const unseen = join(
			under,
			`${"x".repeat(300)}.jsonl.kept-20261107T090000000Z`,
		);
		naming([first, unseen, second]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([first, second]);
	});

	it.each([
		["a log pi lists", (kept: string) => kept.replace(/\.kept-.*$/u, "")],
		// The scratch is a fenced command's to write: a record it rewrote
		// to name the logs an arrival only put aside, which hold nothing
		// the placed one lacks, would have the session told they do.
		[
			"a log that was only put aside",
			(kept: string) => kept.replace(".kept-", ".aside-"),
		],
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
			`linked_${SESSION}.jsonl.kept-20261107T090000000Z`,
		);
		symlinkSync(kept, link);
		const dir = join(under, `folder_${SESSION}.jsonl.kept-20261107T090000000Z`);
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

	// A pipe read by its name is waited on for ever, and a link read
	// through leads wherever the quest's commands pointed it.
	it("are none, said at once, where what stands as the record is a pipe", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		naming([keptLog()]);
		const record = arrivalRecordOf(scratch, SESSION);
		unlinkSync(record);
		execFileSync("mkfifo", [record]);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	it("are none where what stands as the record is a link to one", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		naming([kept]);
		const record = arrivalRecordOf(scratch, SESSION);
		const real = join(dirname(record), "real.json");
		renameSync(record, real);

		expect(untoldOf(scratch, SESSION, store), "with no record").toEqual([]);
		symlinkSync(real, record);
		expect(untoldOf(scratch, SESSION, store), "through a link").toEqual([]);
		unlinkSync(record);
		renameSync(real, record);
		expect(untoldOf(scratch, SESSION, store), "as a plain file").toEqual([
			kept,
		]);
	});

	it("are none where the store is gone", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		naming([keptLog()]);
		rmSync(store, { recursive: true });

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});

	// No arrival writes a record through such a link, so one read
	// through it would never be replaced, and would be told of again
	// at every arrival.
	it("are none where the folder the records go in is a link to the one that holds the record", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		naming([kept]);
		const arrivals = join(scratch, ARRIVALS);
		const real = join(scratch, "moved");
		renameSync(arrivals, real);
		symlinkSync(real, arrivals);

		expect(untoldOf(scratch, SESSION, store), "through a link").toEqual([]);
		unlinkSync(arrivals);
		renameSync(real, arrivals);
		expect(untoldOf(scratch, SESSION, store), "in the folder itself").toEqual([
			kept,
		]);
	});
});

/** `count` lines an arrival said, each `chars` long or so. */
const lines = (count: number, chars: number): ArrivalLine[] =>
	Array.from({ length: count }, (_, at) => ({
		kind: "failed" as const,
		why: `${at} ${"w".repeat(chars)}`,
	}));

describe("a record whose arrival said a great deal", () => {
	// A plain file is read no further than a few KiB unless more is
	// asked for, and one cut short reads as no record.
	it("still carries on what it names where its lines run past a few KiB", () => {
		const { scratch, store, keptLog } = arrivedIn();
		const kept = keptLog();
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: true,
			said: lines(40, 1000),
			untold: [kept],
		});

		const record = arrivalRecordOf(scratch, SESSION);
		expect(statSync(record).size, "the record's size").toBeGreaterThan(40_000);
		expect(JSON.parse(readFileSync(record, "utf8")).said).toHaveLength(40);
		expect(untoldOf(scratch, SESSION, store)).toEqual([kept]);
	});

	// An arrival that waits hours on many files says them all again
	// each half minute, and what the record carries on is written last.
	it("is written without the first of its lines where they would take it past what is read, and still carries on what it names", () => {
		const { scratch, store, keptLog } = arrivedIn();
		const kept = keptLog();
		const said = lines(300, 10_000);
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: false,
			said,
			untold: [kept],
		});

		const record = arrivalRecordOf(scratch, SESSION);
		const written = JSON.parse(readFileSync(record, "utf8"));
		expect(statSync(record).size, "the record's size").toBeLessThanOrEqual(
			RECORD_LIMIT,
		);
		expect(written.saidLeftOut, "how many it says it left out").toBe(225);
		expect(written.said, "the last it said").toEqual(said.slice(225));
		expect(untoldOf(scratch, SESSION, store)).toEqual([kept]);
	});

	// The limit is one of bytes, which is what is read: a record under it
	// in letters and over it in bytes would read as none the next time.
	it("is held to what is read by its bytes, where its lines are of letters that take several", () => {
		const { scratch, store, keptLog } = arrivedIn();
		const kept = keptLog();
		const said: ArrivalLine[] = Array.from({ length: 40 }, (_, at) => ({
			kind: "failed" as const,
			why: `${at} ${"\u00e9".repeat(20_000)}`,
		}));
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: false,
			said,
			untold: [kept],
		});

		const record = arrivalRecordOf(scratch, SESSION);
		const written = JSON.parse(readFileSync(record, "utf8"));
		expect(
			JSON.stringify(said).length,
			"all of it, counted in letters",
		).toBeLessThan(RECORD_LIMIT);
		expect(statSync(record).size, "the record's size").toBeLessThanOrEqual(
			RECORD_LIMIT,
		);
		expect(written.saidLeftOut, "how many it says it left out").toBe(20);
		expect(untoldOf(scratch, SESSION, store)).toEqual([kept]);
	});

	it("says nothing of lines left out where all of them fit", () => {
		const { scratch } = arrivedIn();
		recordArrival(scratch, SESSION, {
			at: "2026-12-07T07:01:00.000Z",
			from: "tern",
			whole: true,
			said: lines(3, 10),
		});

		const written = JSON.parse(
			readFileSync(arrivalRecordOf(scratch, SESSION), "utf8"),
		);
		expect(written).not.toHaveProperty("saidLeftOut");
		expect(written.said).toHaveLength(3);
	});

	it("reads as carrying nothing on where what stands as it passes what is read", () => {
		const { scratch, store, keptLog, naming } = arrivedIn();
		const kept = keptLog();
		naming([kept]);
		writeFileSync(
			arrivalRecordOf(scratch, SESSION),
			JSON.stringify({ pad: "p".repeat(RECORD_LIMIT), untold: [kept] }),
		);

		expect(untoldOf(scratch, SESSION, store)).toEqual([]);
	});
});

// An arrival killed while it reads the session's older logs has said
// no line that names the log its copy was placed over: this record is
// then the only word of it.
describe("the record an arrival writes at once for a log it kept first", () => {
	const ARRIVAL = {
		at: "2026-12-07T07:01:00.000Z",
		from: "tern",
		said: lines(2, 10),
	};

	it("names that log after those carried on, as untold, and says the arrival hasn't come whole", () => {
		const { scratch, keptLog } = arrivedIn();
		const earlier = keptLog();
		const kept = keptLog("20261108T090000000Z");

		recordKeptFirst(scratch, SESSION, ARRIVAL, [earlier], kept);

		expect(
			JSON.parse(readFileSync(arrivalRecordOf(scratch, SESSION), "utf8")),
		).toEqual({ ...ARRIVAL, whole: false, untold: [earlier, kept] });
	});

	// A log kept takes a name nothing stands under, so none carried on
	// has it: should one ever, it is named once, where it was first.
	it("names a log once that was carried on and kept, where it was first named", () => {
		const { scratch, keptLog } = arrivedIn();
		const earlier = keptLog();
		const kept = keptLog("20261108T090000000Z");

		recordKeptFirst(scratch, SESSION, ARRIVAL, [kept, earlier], kept);

		expect(
			JSON.parse(readFileSync(arrivalRecordOf(scratch, SESSION), "utf8"))
				.untold,
		).toEqual([kept, earlier]);
	});

	// The reading alone: an arrival killed after it wrote this is driven
	// as a process (tests/scripts/pi-carry-killed.test.ts).
	it("is read back as what the next arrival carries on", () => {
		const { scratch, store, keptLog } = arrivedIn();
		const earlier = keptLog();
		const kept = keptLog("20261108T090000000Z");

		recordKeptFirst(scratch, SESSION, ARRIVAL, [earlier], kept);

		expect(untoldOf(scratch, SESSION, store)).toEqual([earlier, kept]);
	});
});

describe("the word of the logs an arrival kept first", () => {
	/** What `record` and `tell` were asked, in order. */
	function asked(told: () => void = () => {}) {
		const did: string[] = [];
		const record = (as: "untold" | "told") => {
			did.push(`record ${as}`);
			return `/record/${as}`;
		};
		const tell = (at: string | undefined) => {
			did.push(`tell ${at}`);
			told();
		};
		return { did, record, tell };
	}

	it("is written down as untold before the session is told, and as told only after", () => {
		const { did, record, tell } = asked();

		const as = tellOfKept(["/kept"], false, record, tell);

		expect(did).toEqual([
			"record untold",
			"tell /record/untold",
			"record told",
		]);
		expect(as).toBe("told");
	});

	it("stays untold where the telling threw, which is thrown on", () => {
		const { did, record, tell } = asked(() => {
			throw new Error("no inbox");
		});

		expect(() => tellOfKept(["/kept"], false, record, tell)).toThrow(
			"no inbox",
		);
		expect(did).toEqual(["record untold", "tell /record/untold"]);
	});

	it("stays untold where the steer was withheld", () => {
		const { did, record, tell } = asked();

		const as = tellOfKept(["/kept"], true, record, tell);

		expect(did).toEqual(["record untold", "tell /record/untold"]);
		expect(as).toBe("untold");
	});

	it("is not written down a second time where no log was kept", () => {
		const { did, record, tell } = asked();

		const as = tellOfKept([], false, record, tell);

		expect(did).toEqual(["record untold", "tell /record/untold"]);
		expect(as).toBe("untold");
	});

	it("tells all the same where its record couldn't be written, of no record", () => {
		const did: string[] = [];

		tellOfKept(
			["/kept"],
			true,
			() => undefined,
			(at) => did.push(`tell ${at}`),
		);

		expect(did).toEqual(["tell undefined"]);
	});
});
