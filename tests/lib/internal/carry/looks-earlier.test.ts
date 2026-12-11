/**
 * A look a session pointed at before its log rolled over is kept under
 * the id its earlier log had, so its carry names it too: the logs its
 * own descends from say which sessions it carries on from, and each of
 * their standing looks goes as the carried session's own.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { doneFileOf } from "../../../../lib/internal/carry/handover.ts";
import {
	LOGS_BACK,
	looksAlong,
} from "../../../../lib/internal/carry/looks-along.ts";
import { carryRest } from "../../../../lib/internal/carry/rest.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import {
	type Look,
	looksIn,
	pointAt,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";
import { arrivals, fakeClock, QUEST, SESSION } from "./support/arriving.ts";
import { exec, folder, removeAll } from "./support/machines.ts";
import { questHere, restingHome } from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

const T0 = Date.parse("2026-12-11T09:00:00.000Z");

/** The session whose log the carried one's rolled over from. */
const EARLIER = "01a19000-earlier";

/** What a session says to point at the change numbered `pull`. */
const asking = (pull: number) => ({
	kind: "pr" as const,
	target: `https://github.com/owner/repo/pull/${pull}`,
	title: `Change ${pull}`,
	why: "The bar keeps the model at narrow widths now.",
	ask: "Keep it or roll it back.",
	choices: ["Keep It", "Roll It Back"],
});

/** A look `session` points at change `pull` in `dir`, that many minutes in. */
function pointed(dir: string, pull: number, session = SESSION): Look {
	const at = new Date(T0 + pull * 60_000);
	return pointAt(dir, asking(pull), { session, quest: QUEST }, at);
}

/** `look` as the carried session's own. */
const asOwn = (look: Look): Look => ({ ...look, session: SESSION });

/** Where the log of the session `id` lies in `store`, as pi names one. */
const logAt = (store: string, id: string): string =>
	join(store, `2026-12-11T09-00-00-000Z_${id}.jsonl`);

/** The log of `id` in `store`, its header naming the log it came from. */
function logOf(store: string, id: string, parent?: string): string {
	const header = {
		type: "session",
		id,
		...(parent === undefined ? {} : { parentSession: parent }),
	};
	writeFileSync(
		logAt(store, id),
		`${JSON.stringify(header)}\n{"type":"message"}\n`,
	);
	return logAt(store, id);
}

/** The carried session's log, rolled over from that of {@link EARLIER}. */
const rolledOver = (store: string): string =>
	logOf(store, SESSION, logOf(store, EARLIER));

describe("the looks a session's carry names, from before its log rolled over", () => {
	it("are those the session its log came from pointed, named as its own", () => {
		const dir = folder(made, "looks");
		const before = pointed(dir, 1, EARLIER);
		const since = pointed(dir, 2);

		const along = looksAlong(SESSION, dir, rolledOver(folder(made, "store")));

		expect(along).toEqual([since, asOwn(before)]);
	});

	it("reach back through every log of its line", () => {
		const dir = folder(made, "looks");
		const store = folder(made, "store");
		const first = pointed(dir, 1, "01a18000-first");
		const second = pointed(dir, 2, EARLIER);
		const log = logOf(
			store,
			SESSION,
			logOf(store, EARLIER, logOf(store, "01a18000-first")),
		);

		expect(looksAlong(SESSION, dir, log)).toEqual([
			asOwn(second),
			asOwn(first),
		]);
	});

	it("name the session a log came from where that log is gone", () => {
		const dir = folder(made, "looks");
		const store = folder(made, "store");
		const before = pointed(dir, 1, EARLIER);
		const log = logOf(store, SESSION, logAt(store, EARLIER));

		expect(looksAlong(SESSION, dir, log)).toEqual([asOwn(before)]);
	});

	it("end where its line of logs turns back on itself", () => {
		const dir = folder(made, "looks");
		const store = folder(made, "store");
		const before = pointed(dir, 1, EARLIER);
		logOf(store, EARLIER, logAt(store, SESSION));
		const log = logOf(store, SESSION, logAt(store, EARLIER));

		expect(looksAlong(SESSION, dir, log)).toEqual([asOwn(before)]);
	});

	it("stop that many logs back, so a carry reads no more headers", () => {
		const dir = folder(made, "looks");
		const store = folder(made, "store");
		const back = (logs: number) => `01a17000-back-${logs}`;
		let log = logOf(store, back(LOGS_BACK + 1));
		for (let logs = LOGS_BACK; logs >= 1; logs--) {
			log = logOf(store, back(logs), log);
		}
		const reached = pointed(dir, 1, back(LOGS_BACK));
		pointed(dir, 2, back(LOGS_BACK + 1));

		const along = looksAlong(SESSION, dir, logOf(store, SESSION, log));

		expect(along).toEqual([asOwn(reached)]);
	});

	it("leave out one its earlier session took back", () => {
		const dir = folder(made, "looks");
		pointed(dir, 1, EARLIER);
		withdrawLook(dir, { session: EARLIER }, "pr", asking(1).target);
		const since = pointed(dir, 2);

		const along = looksAlong(SESSION, dir, rolledOver(folder(made, "store")));

		expect(along).toEqual([since]);
	});

	it("leave out one of a session no log of its line names, its quest's among them", () => {
		const dir = folder(made, "looks");
		const since = pointed(dir, 1);
		pointed(dir, 2, "01a19111-sibling");

		const along = looksAlong(SESSION, dir, rolledOver(folder(made, "store")));

		expect(along).toEqual([since]);
	});

	it("are its own alone where its log names none, or can't be read", () => {
		const dir = folder(made, "looks");
		const store = folder(made, "store");
		const since = pointed(dir, 1);
		pointed(dir, 2, EARLIER);

		expect(
			looksAlong(SESSION, dir, logOf(store, SESSION)),
			"a log that came from none",
		).toEqual([since]);
		expect(
			looksAlong(SESSION, dir, join(store, "none.jsonl")),
			"no log there",
		).toEqual([since]);
	});
});

describe("a look from before a rollover, carried", () => {
	it("is named in a resting session's done file", async () => {
		const dir = folder(made, "looks");
		const before = pointed(dir, 1, EARLIER);
		const { home, trees, into } = await restingHome(made, "app");
		const file = rolledOver(folder(made, "store"));

		await carryRest({
			exec,
			into,
			home,
			here: questHere({
				quest: QUEST,
				resting: [{ id: SESSION, cwd: trees.app ?? "", file }],
			}),
			say: () => undefined,
			clock: { now: () => 0 },
			timed: () => undefined,
			looksFrom: dir,
		});

		const done = JSON.parse(readFileSync(doneFileOf(into, SESSION), "utf8"));
		expect(done.looks).toEqual([asOwn(before)]);
	});

	it("is kept where the session lands, as the session's own", async () => {
		const there = folder(made, "looks-left");
		const here = join(folder(made, "state"), "looks");
		const before = pointed(there, 1, EARLIER);
		const looks = looksAlong(SESSION, there, rolledOver(folder(made, "store")));
		const { from } = await carried();
		const done = doneFileOf(from, SESSION);
		writeFileSync(
			done,
			JSON.stringify({ ...JSON.parse(readFileSync(done, "utf8")), looks }),
		);
		const left: string[] = [];

		await arriveAt(folder(made, "arriving"), from, fakeClock(), [], {
			sessions: folder(made, "placed"),
			looksInto: here,
			wantsInto: join(folder(made, "state"), "wants"),
			wantsLeft: (why: string) => {
				left.push(why);
			},
		});

		expect(looksIn(here)).toEqual([
			{ ...asOwn(before), cell: sessionAddress(SESSION) },
		]);
		expect(left, "and nothing is said of it").toEqual([]);
	});
});
