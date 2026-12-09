/**
 * The record a session's typed asks are kept in while pi starts again:
 * where it may lie, what one must be to be read back, and that reading
 * one back takes it.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Kept,
	keepingOf,
	keptFolder,
	lineHash,
	removeKept,
	takeKept,
	writeKept,
} from "../../../../extensions/review-integration/asked-kept.ts";
import { currentBootToken } from "../../../../lib/internal/boot-token.ts";
import { thisMachine } from "../../../../lib/internal/machine/machine.ts";
import { startTicksFromProcSync } from "../../../../lib/internal/process-ticks.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
const NOW = Date.parse("2026-03-04T05:06:07Z");

/** One ask of one change. */
const ASK = {
	at: NOW,
	order: 1,
	hash: lineHash("review octo/widgets#7"),
	names: [{ repo: "octo/widgets", number: "7" }],
};

/** That ask, as a session keeps it. */
const KEPT: Kept = {
	order: 2,
	asks: [ASK],
	settled: [["octo/widgets#9", 2]],
	declined: ["octo/widgets#11"],
};

/** A process as a record names the one that holds it. */
const named = (pid: number) => ({
	pid,
	ticks: startTicksFromProcSync(pid),
	boot: currentBootToken(),
});

/** This process. */
const here = () => named(process.pid);

/** A process that runs and is not this one: the one that started it. */
const another = () => named(process.ppid);

/** A process that ran once: that pid, begun at another tick. */
const ended = () => ({ ...another(), ticks: (another().ticks ?? 0) + 1 });

/** A folder outside any home, which one case says pi's state is in. */
const outside = join(tmpdir(), `kept-record-outside-${process.pid}`);

let base: string;
let folder: string;

beforeEach(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), "kept-record-")));
	folder = join(base, "asked");
});

afterEach(() => {
	rmSync(base, { recursive: true, force: true });
	rmSync(outside, { recursive: true, force: true });
});

/** This session's keeping in the folder, as a pi just started makes it. */
const keeping = (session = SESSION) => {
	const made = keepingOf(folder, session);
	if (made === undefined) throw new Error("no file is named by that session");
	return made;
};

/** The record as it lies, read as the JSON it is. */
const lying = (): Record<string, unknown> =>
	JSON.parse(readFileSync(join(folder, `${SESSION}.json`), "utf8"));

/** Lay `record` as this session's, as anything that can write there might. */
const lay = (record: unknown) => {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, `${SESSION}.json`),
		typeof record === "string" ? record : JSON.stringify(record),
	);
};

/** A whole record of this machine, with `over` laid over it. */
const whole = (over: object = {}) => ({
	v: 1,
	machine: thisMachine(),
	gen: 5,
	holder: here(),
	...KEPT,
	...over,
});

describe("where a session's asks are kept", () => {
	/** A machine whose home is `base`, its state where pi keeps it. */
	const machine = (over: object = {}) => ({
		platform: "linux",
		env: {},
		home: base,
		state: join(base, ".local", "state", "pi", "a-package", "review"),
		...over,
	});

	it("is beneath pi's state in the home, which the fence holds read-only", () => {
		expect(keptFolder(machine())).toBe(
			join(base, ".local", "state", "pi", "a-package", "review", "asked"),
		);
	});

	it.each([
		["on a Mac, whose fence is another", { platform: "darwin" }],
		[
			"on a worker machine, which runs no fence",
			{ env: { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" } },
		],
		[
			"where pi's state is kept outside the home's own",
			{ state: join(outside, "review") },
		],
	])("is nowhere %s", (_what, over) => {
		expect(keptFolder(machine(over))).toBeUndefined();
	});

	it("is nowhere where pi's state in the home is a link to another folder", () => {
		const elsewhere = join(base, "elsewhere");
		mkdirSync(elsewhere);
		mkdirSync(join(base, ".local", "state"), { recursive: true });
		symlinkSync(elsewhere, join(base, ".local", "state", "pi"));

		expect(keptFolder(machine())).toBeUndefined();
	});

	it.each([
		["one with a folder in it", "../another"],
		["one that begins with a dot", ".hidden"],
		["an empty one", ""],
		["one with a space", "a session"],
	])("names no file by a session's id that is %s", (_what, id) => {
		expect(keepingOf(folder, id)).toBeUndefined();
		expect(keepingOf(undefined, SESSION)).toBeUndefined();
	});
});

/** A process is named by what Linux says of it: no record is kept elsewhere. */
const keeps = process.platform === "linux";

describe.skipIf(!keeps)("a record read back", () => {
	it("is what was written, taken by the one that reads it", () => {
		writeKept(keeping(), KEPT);

		expect(takeKept(keeping(), NOW)).toEqual(KEPT);
	});

	it("is taken once: whoever read the same record holds nothing, and it is forgotten", () => {
		writeKept(keeping(), KEPT);
		const before = readFileSync(join(folder, `${SESSION}.json`), "utf8");
		takeKept(keeping(), NOW);
		lay(before);

		expect(takeKept(keeping(), NOW)).toBe("none");
		expect(readdirSync(folder)).toEqual([]);
	});

	it("is forgotten where its mark is made and it was never written on: its taker ended half-way", () => {
		lay(whole());
		writeFileSync(join(folder, `${SESSION}.5.taken`), "");

		expect(takeKept(keeping(), NOW)).toBe("none");
		expect(readdirSync(folder)).toEqual([]);
	});

	it("is left with the process that holds it while that still runs", () => {
		lay(whole({ holder: another() }));
		const before = readFileSync(join(folder, `${SESSION}.json`), "utf8");

		expect(takeKept(keeping(), NOW)).toBe("lost");
		expect(readdirSync(folder), "no mark is made").toEqual([`${SESSION}.json`]);
		expect(readFileSync(join(folder, `${SESSION}.json`), "utf8")).toBe(before);
	});

	it("is taken from a holder that no longer runs, and held by its taker", () => {
		lay(whole({ holder: ended() }));

		expect(takeKept(keeping(), NOW)).toEqual(KEPT);
		expect(lying().holder).toEqual(here());
	});

	it("is taken from a holder of another boot, whatever runs under its pid now", () => {
		lay(whole({ holder: { ...another(), boot: "another-boot" } }));

		expect(takeKept(keeping(), NOW)).toEqual(KEPT);
	});

	it("is written one generation on, so the next start takes it again", () => {
		lay(whole());

		const first = takeKept(keeping(), NOW);
		const second = takeKept(keeping(), NOW);

		expect([first, second]).toEqual([KEPT, KEPT]);
		expect(lying().gen).toBe(7);
		expect(
			readdirSync(folder).filter((name) => name.endsWith(".taken")),
			"only the newest mark is left lying",
		).toEqual([`${SESSION}.6.taken`]);
	});

	it("is nothing where none lies", () => {
		expect(takeKept(keeping(), NOW)).toBe("none");
	});

	it.each([
		["another machine's", whole({ machine: "another-machine" })],
		["of a shape not known", whole({ v: 2 })],
		["no JSON", "{"],
		["a list", [whole()]],
		["holding the words typed", whole({ words: "review it" })],
		[
			"holding an ask's words",
			whole({ asks: [{ ...ASK, text: "review it" }] }),
		],
		[
			"naming a change over two lines",
			whole({ declined: ["octo/widgets#11\nShopify/world#1"] }),
		],
		[
			"naming a change with an escape in it",
			whole({ settled: [["octo/\u001b[2Jwidgets#9", 2]] }),
		],
		[
			"naming a change by a number that is none",
			whole({
				asks: [{ ...ASK, names: [{ repo: "octo/widgets", number: "7;" }] }],
			}),
		],
		[
			"holding a line's hash",
			whole({ asks: [{ ...ASK, hash: "a".repeat(64) }] }),
		],
		[
			"with an ask typed later than now",
			whole({ asks: [{ ...ASK, at: NOW + 1 }] }),
		],
		["naming no holder", whole({ holder: undefined })],
		[
			"naming a holder that is no process",
			whole({ holder: { ...here(), pid: 0 } }),
		],
		[
			"with an ask later than it says it reached",
			whole({ asks: [{ ...ASK, order: 3 }] }),
		],
		["with a time that is no number", whole({ asks: [{ ...ASK, at: "now" }] })],
		["with a generation below nought", whole({ gen: -1 })],
		[
			"holding more asks than any session keeps",
			whole({ asks: Array.from({ length: 501 }, () => KEPT.asks[0]) }),
		],
	])("is dropped whole, and removed, where it is %s", (_what, record) => {
		lay(record);

		expect(takeKept(keeping(), NOW)).toBe("none");
		expect(readdirSync(folder)).toEqual([]);
	});

	it("is dropped where it is longer than any record", () => {
		lay(
			whole({ declined: Array.from({ length: 500 }, () => "x".repeat(400)) }),
		);
		lay(
			`${readFileSync(join(folder, `${SESSION}.json`), "utf8")}${" ".repeat(100_000)}`,
		);

		expect(takeKept(keeping(), NOW)).toBe("none");
	});
});

describe.skipIf(!keeps)("a record written", () => {
	it("says this machine, and nothing but what a record holds", () => {
		writeKept(keeping(), KEPT);

		expect(Object.keys(lying()).sort()).toEqual([
			"asks",
			"declined",
			"gen",
			"holder",
			"machine",
			"order",
			"settled",
			"v",
		]);
		expect(lying().machine).toBe(thisMachine());
	});

	it("names the process that wrote it as the one that holds it", () => {
		writeKept(keeping(), KEPT);

		expect(lying().holder).toEqual(here());
	});

	it("leaves out an ask it could not read back, and keeps the rest", () => {
		writeKept(keeping(), {
			...KEPT,
			asks: [
				{
					...ASK,
					names: [{ repo: "octo/widgets", number: "1234567890123" }],
				},
				{ ...ASK, names: [{ repo: "octo/widg\u00e9ts", number: "8" }] },
				...KEPT.asks,
			],
		});

		expect(takeKept(keeping(), NOW)).toEqual(KEPT);
	});

	it("leaves out a settle older than every ask it holds, which decides none of them", () => {
		writeKept(keeping(), {
			order: 9,
			asks: [{ ...ASK, order: 5 }],
			settled: [
				["octo/widgets#1", 3],
				["octo/widgets#2", 7],
			],
			declined: [],
		});

		expect(lying().settled).toEqual([["octo/widgets#2", 7]]);
	});

	it("is not written, and none is left lying, where a settle that decides can't be", () => {
		const mine = keeping();
		writeKept(mine, KEPT);

		const written = writeKept(mine, {
			...KEPT,
			settled: [["octo/widg\u00e9ts#9", 2]],
		});

		expect(written, "a record that says more is said written").toBe(false);
		expect(readdirSync(folder)).toEqual([]);
	});

	it("is removed once nothing is left to keep", () => {
		const mine = keeping();
		writeKept(mine, KEPT);

		const written = writeKept(mine, {
			order: 3,
			asks: [],
			settled: [],
			declined: [],
		});

		expect(written, "nothing lies there that says more").toBe(true);
		expect(readdirSync(folder)).toEqual([]);
	});

	it("answers that it isn't where it can't be written, and leaves nothing lying", () => {
		// A session's id longer than a file's name may be.
		const long = { ...keeping(), session: "s".repeat(250) };

		const written = writeKept(long, KEPT);

		expect(written, "a record no file could hold is said written").toBe(false);
		expect(readdirSync(folder)).toEqual([]);
	});

	it("removes the record lying there where the new one can't be written", () => {
		// A name whose record a file can be called by, and whose making can't.
		const long = { ...keeping(), session: "s".repeat(240) };
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, `${long.session}.json`), "what was so before");

		const written = writeKept(long, KEPT);

		expect(written, "a record that couldn't be made is said written").toBe(
			false,
		);
		expect(readdirSync(folder)).toEqual([]);
	});

	it("is removed for the asking, and that is no failure where none lay", () => {
		const mine = keeping();
		writeKept(mine, KEPT);

		expect([removeKept(mine), removeKept(mine)]).toEqual([true, true]);
		expect(readdirSync(folder)).toEqual([]);
	});
});

describe("what has lain past two days", () => {
	it("is removed as a session takes its own, a record or a mark alike", () => {
		lay(whole());
		const old = new Date(NOW - 49 * 60 * 60 * 1000);
		for (const name of ["another.json", "another.3.taken"]) {
			writeFileSync(join(folder, name), "");
			utimesSync(join(folder, name), old, old);
		}
		writeFileSync(join(folder, "newer.json"), "");
		const newer = new Date(NOW - 47 * 60 * 60 * 1000);
		utimesSync(join(folder, "newer.json"), newer, newer);
		utimesSync(join(folder, `${SESSION}.json`), new Date(NOW), new Date(NOW));

		takeKept(keeping(), NOW);

		expect(readdirSync(folder).sort()).toEqual([
			`${SESSION}.5.taken`,
			`${SESSION}.json`,
			"newer.json",
		]);
	});
});
