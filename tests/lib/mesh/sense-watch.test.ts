/**
 * A watcher says a sense for what a watch would look at again and
 * again, holds one wait on the cell's tray for every watch, and tells
 * a watch it is lost where no node will tell of its unit.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { SENSES_MOST, type Sense } from "../../../lib/mesh/sense.ts";
import {
	AWAY_MS,
	announceSenseWatcher,
	createSenseWatcher,
	findSenseWatcher,
	type Heard,
	READ_AGAIN_MS,
	type SensingCell,
	STUMBLES_MOST,
} from "../../../lib/mesh/sense-watch.ts";
import type { Sensed, Tray, TrayAnswer } from "../../../lib/mesh/sensed.ts";
import { until } from "../../support/until.ts";

const UNIT = "changes/github.com/shop/app/7";
const SAID = `${UNIT} on=checks,state`;

/** A cell that keeps the senses said through it. */
function cell(standing: Sense[] = []): SensingCell & { senses: Sense[] } {
	const senses = [...standing];
	return {
		senses,
		sense: (sense) => {
			senses.push(sense);
		},
		unsense: (id) => {
			const at = senses.findIndex((one) => one.id === id);
			if (at < 0) return false;
			senses.splice(at, 1);
			return true;
		},
	};
}

/** A record of `want` numbered `seq`, telling of its unit unless `told` says otherwise. */
function record(want: string, seq: number, over: Partial<Sensed> = {}): Sensed {
	return {
		want,
		state: "taken",
		seq,
		told: [
			{
				unit: UNIT,
				at: `2026-12-05T14:00:${String(seq).padStart(2, "0")}Z`,
				changed: ["checks"],
				fields: { checks: ["passing"] },
			},
		],
		unread: 0,
		...over,
	};
}

/** A wait the stand-in tray was asked for, and still holds. */
interface Waited {
	readonly after: number;
	readonly signal: AbortSignal | undefined;
	readonly answer: (answer: TrayAnswer) => void;
}

/**
 * A tray a case answers by hand: a read says every record standing, or
 * what `down` holds; a wait is held until the case moves a record,
 * lets its time pass or answers it outright.
 */
function standIn() {
	const standing = new Map<string, Sensed>();
	const held: Waited[] = [];
	const asked = { reads: 0, waits: [] as number[], most: 0 };
	let down: TrayAnswer | undefined;
	const last = () =>
		Math.max(0, ...[...standing.values()].map((one) => one.seq ?? 0));
	const tray: Tray = {
		read: async () => {
			asked.reads += 1;
			// Answered a turn on, as a command is, so a case can say how
			// the tray stands just after it starts a watch.
			await Promise.resolve();
			return down ?? { records: [...standing.values()], last: last() };
		},
		wait: (_seconds, after, signal) => {
			asked.waits.push(after);
			return new Promise<TrayAnswer>((answer) => {
				const waited: Waited = { after, signal, answer };
				held.push(waited);
				asked.most = Math.max(asked.most, held.length);
				signal?.addEventListener("abort", () => {
					held.splice(held.indexOf(waited), 1);
					answer({ unanswered: "stopped" });
				});
			});
		},
	};
	const answerAll = (answer: TrayAnswer) => {
		for (const waited of held.splice(0)) waited.answer(answer);
	};
	return {
		tray,
		asked,
		held,
		/** Keep `one` as its want's record, with no wait told. */
		stands: (one: Sensed) => standing.set(one.want, one),
		/** Move a record, as the node does, ending each wait with it. */
		moves: (one: Sensed) => {
			standing.set(one.want, one);
			answerAll({ records: [one], last: one.seq ?? 0 });
		},
		/** End each wait as one whose time passed. */
		passes: () => answerAll({ records: [] }),
		answers: answerAll,
		/** Answer every read with `answer` from now on; none to read again. */
		reads: (answer: TrayAnswer | undefined) => {
			down = answer;
		},
	};
}

/** A watch that keeps what it was told. */
function listener() {
	const words: Sensed[] = [];
	const lost: string[] = [];
	const heard: Heard = {
		word: (one) => words.push(one),
		lost: (why) => lost.push(why),
	};
	return { heard, words, lost };
}

/** A watcher over a stand-in tray, its pauses kept and over at once. */
function watching(
	over: {
		readonly cell?: SensingCell & { senses: Sense[] };
		/** How long each wait reads as having lasted. */
		readonly waitedMs?: number;
	} = {},
) {
	const tray = standIn();
	const mine = over.cell ?? cell();
	const pauses: number[] = [];
	let clock = Date.parse("2026-12-05T14:00:00Z");
	const watcher = createSenseWatcher({
		cell: () => mine,
		tray: tray.tray,
		now: () => {
			clock += over.waitedMs ?? 5_000;
			return clock;
		},
		pause: async (ms) => {
			pauses.push(ms);
		},
	});
	return { watcher, tray, cell: mine, pauses };
}

/** Start a watch that must be taken, and answer how to stop it. */
function taken(
	watcher: ReturnType<typeof watching>["watcher"],
	heard: Heard,
	said = SAID,
): () => void {
	const stop = watcher.watch(said, heard);
	if (typeof stop === "string") throw new Error(`not watched: ${stop}`);
	return stop;
}

describe("a watcher of what a cell senses", () => {
	it("says a sense in the cell's presence and tells the watch when the node has word", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words, lost } = listener();

		taken(watcher, heard);

		expect(mine.senses.map((one) => one.said)).toEqual([SAID]);
		const want = mine.senses[0]?.id ?? "";
		await until("the tray is waited on", () => tray.held.length === 1);
		expect(words).toEqual([]);
		tray.moves(record(want, 3));
		await until("the watch is told", () => words.length === 1);
		expect(words[0]?.told[0]?.fields).toEqual({ checks: ["passing"] });
		expect(lost).toEqual([]);
	});

	it("marks the sense it says as a watch's, so it is told from the conversation's own", () => {
		const { watcher, cell: mine } = watching();

		taken(watcher, listener().heard);

		expect(mine.senses.map((sense) => [sense.said, sense.watch])).toEqual([
			[SAID, true],
		]);
	});

	it("tells a watch at once how its unit stands where the node already holds it", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words } = listener();

		taken(watcher, heard);
		tray.stands(record(mine.senses[0]?.id ?? "", 4));
		// The watch began before the record stood, so its first read is
		// answered here.
		await until("the watch is told", () => words.length === 1);

		expect(tray.asked.waits).toEqual([4]);
	});

	it("says nothing of a want the node took and has told nothing of", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words, lost } = listener();

		taken(watcher, heard);
		tray.stands(record(mine.senses[0]?.id ?? "", 2, { told: [] }));
		await until("the tray is waited on", () => tray.held.length === 1);

		expect([words, lost]).toEqual([[], []]);
	});

	it("tells of a unit it was told of and couldn't read, so the watch looks", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words } = listener();

		taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(mine.senses[0]?.id ?? "", 5, { told: [], unread: 1 }));

		await until("the watch is told", () => words.length === 1);
	});

	it("holds one wait on the tray for every watch of its session", async () => {
		const { watcher, tray, cell: mine } = watching();
		const one = listener();
		const other = listener();

		taken(watcher, one.heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		taken(
			watcher,
			other.heard,
			"changes/github.com/shop/app/8 on=checks,state",
		);
		await until("it is waited on again", () => tray.asked.waits.length === 2);
		tray.moves(record(mine.senses[1]?.id ?? "", 6));
		await until("the second is told", () => other.words.length === 1);

		expect(mine.senses).toHaveLength(2);
		expect(tray.asked.most).toBe(1);
		expect(one.words).toEqual([]);
	});

	it("says one sense for two watches of the same line, lowered when the last ends", async () => {
		const { watcher, tray, cell: mine } = watching();
		const one = listener();
		const other = listener();

		const first = taken(watcher, one.heard);
		const second = taken(watcher, other.heard, `  ${UNIT}   on=checks,state `);
		expect(mine.senses).toHaveLength(1);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(mine.senses[0]?.id ?? "", 3));
		await until(
			"both are told",
			() => one.words.length === 1 && other.words.length === 1,
		);

		first();
		expect(mine.senses).toHaveLength(1);
		second();
		expect(mine.senses).toEqual([]);
	});

	it("tells a watch that joins a sense how its unit stands, though the first was told", async () => {
		const { watcher, tray, cell: mine } = watching();
		const one = listener();
		const other = listener();

		taken(watcher, one.heard);
		tray.stands(record(mine.senses[0]?.id ?? "", 3));
		await until("the first is told", () => one.words.length === 1);
		taken(watcher, other.heard);

		await until("the second is told", () => other.words.length === 1);
	});

	it("lowers its sense and ends its wait when the watch stops", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words, lost } = listener();

		const stop = taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		const waited = tray.held[0];
		stop();

		expect(mine.senses).toEqual([]);
		expect(waited?.signal?.aborted, "its wait is stopped").toBe(true);
		await until("no wait is held", () => tray.held.length === 0);
		stop();
		expect([words, lost, tray.asked.waits.length]).toEqual([[], [], 1]);
	});

	it("watches a sense the session said itself as it stands, and leaves it standing", async () => {
		const own: Sense = {
			id: "sense@2026-12-05T13:00:00.000Z",
			kind: "sense",
			since: "2026-12-05T13:00:00.000Z",
			said: SAID,
		};
		const { watcher, tray, cell: mine } = watching({ cell: cell([own]) });
		const { heard, words } = listener();

		const stop = taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(own.id, 9));
		await until("the watch is told", () => words.length === 1);
		stop();

		expect(mine.senses).toEqual([own]);
	});

	it("lowers with its watch a watch's sense it found standing, as a killed process leaves one", async () => {
		const left: Sense = {
			id: "sense@2026-12-05T13:00:00.000Z",
			kind: "sense",
			since: "2026-12-05T13:00:00.000Z",
			said: SAID,
			watch: true,
		};
		const { watcher, cell: mine } = watching({ cell: cell([left]) });

		const stop = taken(watcher, listener().heard);
		expect(mine.senses).toEqual([left]);
		stop();

		expect(mine.senses).toEqual([]);
	});

	// mesh_sense takes a line a watch holds as the conversation's own.
	it("leaves standing a sense it said that the conversation has since taken as its own", () => {
		const stopped = watching();
		const ended = watching();
		const stop = taken(stopped.watcher, listener().heard);
		taken(ended.watcher, listener().heard);
		const own: Sense[] = [];
		for (const { cell: mine } of [stopped, ended]) {
			const [said] = mine.senses;
			if (said === undefined) throw new Error("no sense was said");
			const taken: Sense = {
				id: said.id,
				kind: said.kind,
				since: said.since,
				said: said.said,
			};
			mine.senses[0] = taken;
			own.push(taken);
		}

		stop();
		ended.watcher.end("its load ended");

		expect(stopped.cell.senses).toEqual([own[0]]);
		expect(ended.cell.senses).toEqual([own[1]]);
	});

	it("waits past each word it was told", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words } = listener();

		taken(watcher, heard);
		const want = mine.senses[0]?.id ?? "";
		tray.stands(record(want, 3));
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(want, 7));
		await until("the watch is told again", () => words.length === 2);
		await until("the tray is waited on again", () => tray.held.length === 1);

		expect(tray.asked.waits).toEqual([3, 7]);
		expect(tray.asked.reads, "read whole once").toBe(1);
	});

	it("tells a record once, however often it is read as it stands", async () => {
		const { watcher, tray, cell: mine, pauses } = watching();
		const { heard, words } = listener();

		taken(watcher, heard);
		const want = mine.senses[0]?.id ?? "";
		tray.stands(record(want, 3));
		await until("the watch is told", () => words.length === 1);
		await until("the tray is waited on", () => tray.held.length === 1);
		// A node restarting: the wait comes to nothing, and the tray is
		// read whole again after it.
		tray.answers({ unanswered: "no node answers" });
		await until("it is waited on again", () => tray.asked.waits.length === 2);

		expect(pauses).toEqual([AWAY_MS]);
		expect(tray.asked.reads).toBe(2);
		expect(words).toHaveLength(1);
	});
});

describe("a watch no node will tell", () => {
	it("is refused where the session has no address yet, with nothing said", () => {
		const tray = standIn();
		const watcher = createSenseWatcher({
			cell: () => undefined,
			tray: tray.tray,
		});

		expect(watcher.watch(SAID, listener().heard)).toBe(
			"this session has no address on the mesh yet",
		);
		expect(tray.asked.reads).toBe(0);
	});

	it("is refused where the cell holds its most senses, or the line is none", () => {
		const full = cell(
			Array.from({ length: SENSES_MOST }, (_, at): Sense => {
				const since = new Date(Date.UTC(2026, 11, 5, 12, 0, at)).toISOString();
				return {
					id: `sense@${since}`,
					kind: "sense",
					since,
					said: `changes/github.com/shop/app/${at + 100}`,
				};
			}),
		);
		const { watcher, tray } = watching({ cell: full });

		expect(watcher.watch(SAID, listener().heard)).toMatch(/holds at most 16/);
		expect(watcher.watch("Changes/x", listener().heard)).toMatch(
			/opens with a source/,
		);
		expect(full.senses).toHaveLength(SENSES_MOST);
		expect(tray.asked.reads).toBe(0);
	});

	it("is lost at once, its sense lowered, where no tray answers from the first", async () => {
		const { watcher, tray, cell: mine, pauses } = watching();
		const { heard, lost } = listener();
		tray.reads({ unanswered: "no node answers here", noTray: true });

		taken(watcher, heard);
		await until("the watch is lost", () => lost.length === 1);

		expect(lost).toEqual(["no node answers here"]);
		expect(mine.senses).toEqual([]);
		expect([pauses, tray.asked.waits]).toEqual([[], []]);
	});

	it("is lost with the node's reason where the node refuses its sense", async () => {
		const { watcher, tray, cell: mine } = watching();
		const { heard, words, lost } = listener();

		taken(watcher, heard);
		tray.stands(
			record(mine.senses[0]?.id ?? "", 2, {
				state: "refused",
				why: "no receptor reads changes of that host",
				told: [],
			}),
		);
		await until("the watch is lost", () => lost.length === 1);

		expect(lost[0]).toBe(
			"the node refused it: no receptor reads changes of that host",
		);
		expect(words).toEqual([]);
		expect(mine.senses).toEqual([]);
		await until("no wait is held", () => tray.held.length === 0);
	});

	it("leaves standing a sense the session said itself, where the node refuses it", async () => {
		const own: Sense = {
			id: "sense@2026-12-05T13:00:00.000Z",
			kind: "sense",
			since: "2026-12-05T13:00:00.000Z",
			said: SAID,
		};
		const { watcher, tray, cell: mine } = watching({ cell: cell([own]) });
		const { heard, lost } = listener();

		taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(
			record(own.id, 4, { state: "refused", why: "no such table", told: [] }),
		);
		await until("the watch is lost", () => lost.length === 1);

		expect(mine.senses, "the session's own to lower").toEqual([own]);
	});

	it("leaves a later watch of the same line alone, when one already lost is stopped", async () => {
		// A clock that stands still, so both watches' senses go by one id.
		const { watcher, tray, cell: mine } = watching({ waitedMs: 0 });
		const first = listener();
		const second = listener();
		const stopFirst = taken(watcher, first.heard);
		const want = mine.senses[0]?.id ?? "";
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(want, 1, { state: "ended" }));
		await until("the first is lost", () => first.lost.length === 1);
		tray.stands(record(want, 2));

		taken(watcher, second.heard);
		expect(mine.senses.map((sense) => sense.id)).toEqual([want]);
		await until("the second is told", () => second.words.length === 1);
		stopFirst();

		expect(
			mine.senses.map((sense) => sense.id),
			"still said",
		).toEqual([want]);
		expect(second.lost).toEqual([]);
	});

	it("is told a unit's last word, then lost, once the node tells no more of it", async () => {
		const { watcher, tray, cell: mine } = watching();
		const told: string[] = [];

		taken(watcher, {
			word: () => told.push("word"),
			lost: (why) => told.push(why),
		});
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.moves(record(mine.senses[0]?.id ?? "", 8, { state: "ended" }));
		await until("the watch is lost", () => told.length === 2);

		expect(told).toEqual(["word", "the node tells no more of it"]);
	});

	it("is kept through a node that answers nothing for a while, and lost once that goes on", async () => {
		const { watcher, tray, pauses } = watching();
		const { heard, lost } = listener();

		taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.reads({ unanswered: "no node answers" });
		tray.answers({ unanswered: "no node answers" });
		await until("the watch is lost", () => lost.length === 1);

		expect(lost).toEqual(["no node answers"]);
		// The wait that failed, then each read after it.
		expect(pauses).toEqual(new Array(STUMBLES_MOST).fill(AWAY_MS));
		expect(tray.asked.reads).toBe(1 + STUMBLES_MOST);
	});

	it("counts afresh once the tray holds a wait again", async () => {
		const { watcher, tray, cell: mine, pauses } = watching();
		const { heard, words, lost } = listener();

		taken(watcher, heard);
		const want = mine.senses[0]?.id ?? "";
		for (let round = 1; round <= STUMBLES_MOST + 2; round++) {
			await until("the tray is waited on", () => tray.held.length === 1);
			tray.answers({ unanswered: "no node answers" });
			await until("it is waited on again", () => tray.held.length === 1);
			tray.moves(record(want, round));
			await until("the watch is told", () => words.length === round);
		}

		expect(lost).toEqual([]);
		expect(pauses).toHaveLength(STUMBLES_MOST + 2);
	});

	it("counts afresh once a wait is held to its end with nothing said", async () => {
		const { watcher, tray, pauses } = watching();
		const { heard, lost } = listener();

		taken(watcher, heard);
		for (let round = 1; round <= STUMBLES_MOST + 2; round++) {
			await until("the tray is waited on", () => tray.held.length === 1);
			tray.answers({ unanswered: "no node answers" });
			await until("it is waited on again", () => tray.held.length === 1);
			tray.passes();
		}
		await until("the tray is waited on", () => tray.held.length === 1);

		expect(lost).toEqual([]);
		expect(pauses).toHaveLength(STUMBLES_MOST + 2);
	});

	it("is kept a while, as through a node restarting, where a wait is refused and the tray then answers nothing", async () => {
		const { watcher, tray, pauses } = watching();
		const { heard, lost } = listener();

		taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.reads({ unanswered: "no node answers" });
		tray.answers({ unanswered: "this node can't wait yet", noTray: true });
		await until("the watch is lost", () => lost.length === 1);

		// Not at once: the read beside the refused wait answered nothing,
		// so nothing says this node keeps a tray it can't wait on.
		expect(pauses).toEqual(new Array(STUMBLES_MOST).fill(AWAY_MS));
	});

	it("is lost at once where the node keeps the tray and can't wait on it", async () => {
		const { watcher, tray, cell: mine, pauses } = watching();
		const { heard, lost } = listener();

		taken(watcher, heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		tray.answers({ unanswered: "this node can't wait yet", noTray: true });
		await until("the watch is lost", () => lost.length === 1);

		expect(lost).toEqual(["this node can't wait yet"]);
		expect(mine.senses).toEqual([]);
		expect(pauses).toEqual([]);
	});

	it("is lost at once where the node keeps records from the session, at a read or a wait", async () => {
		const heldBack = { count: 2, why: "it proves the reader by name" };
		const first = watching();
		const atRead = listener();
		first.tray.reads({ records: [], heldBack });
		taken(first.watcher, atRead.heard);
		await until("the first watch is lost", () => atRead.lost.length === 1);

		const second = watching();
		const atWait = listener();
		taken(second.watcher, atWait.heard);
		await until("the tray is waited on", () => second.tray.held.length === 1);
		second.tray.answers({ records: [], heldBack });
		await until("the second watch is lost", () => atWait.lost.length === 1);

		const why =
			/keeps this session from the records of 2 of its wants.*data only: it proves the reader by name/;
		expect(atRead.lost[0]).toMatch(why);
		expect(atWait.lost[0]).toMatch(why);
		expect([first.cell.senses, second.cell.senses]).toEqual([[], []]);
		expect([first.pauses, second.pauses]).toEqual([[], []]);
	});

	it("reads again a quarter minute on where a wait ends at once with nothing, and is lost once that goes on", async () => {
		const { watcher, tray, pauses } = watching({ waitedMs: 0 });
		const { heard, lost } = listener();

		taken(watcher, heard);
		for (let round = 0; round <= STUMBLES_MOST; round++) {
			await until("the tray is waited on", () => tray.held.length === 1);
			tray.passes();
		}
		await until("the watch is lost", () => lost.length === 1);

		expect(lost[0]).toMatch(/held no wait/);
		expect(pauses).toEqual(new Array(STUMBLES_MOST).fill(READ_AGAIN_MS));
	});

	it("waits again, with nothing lost, where a wait's time passes", async () => {
		const { watcher, tray, pauses } = watching();
		const { heard, lost } = listener();

		taken(watcher, heard);
		for (let round = 0; round <= STUMBLES_MOST + 1; round++) {
			await until("the tray is waited on", () => tray.held.length === 1);
			tray.passes();
		}
		await until("the tray is waited on", () => tray.held.length === 1);

		expect([lost, pauses, tray.asked.reads]).toEqual([[], [], 1]);
	});

	it("reads the tray whole again where a wait answers with records no later than asked past", async () => {
		const { watcher, tray, cell: mine, pauses } = watching();
		const { heard, words } = listener();

		taken(watcher, heard);
		const want = mine.senses[0]?.id ?? "";
		tray.stands(record(want, 40));
		await until("the watch is told", () => words.length === 1);
		await until("the tray is waited on", () => tray.held.length === 1);
		// A node that lost what it held counts again from the start.
		tray.moves(record(want, 2));
		await until("it is waited on again", () => tray.asked.waits.length === 2);

		expect(tray.asked.waits).toEqual([40, 2]);
		expect(pauses).toEqual([READ_AGAIN_MS]);
		expect(words).toHaveLength(2);
	});

	it("is lost where the session lowered the sense it went by", async () => {
		const { watcher, tray, cell: mine } = watching();
		const one = listener();
		const other = listener();

		taken(watcher, one.heard);
		await until("the tray is waited on", () => tray.held.length === 1);
		mine.unsense(mine.senses[0]?.id ?? "");
		// The next round, here one a second watch begins, finds it gone.
		taken(watcher, other.heard, "changes/github.com/shop/app/8 on=state");
		await until("the first is lost", () => one.lost.length === 1);

		expect(one.lost).toEqual(["this session lowered the sense it went by"]);
		expect(other.lost).toEqual([]);
		expect(mine.senses.map((sense) => sense.said)).toEqual([
			"changes/github.com/shop/app/8 on=state",
		]);
	});
});

describe("a watcher ended with its session's load", () => {
	it("loses every watch, lowers what it said, leaves the session's own and ends its wait", async () => {
		const own: Sense = {
			id: "sense@2026-12-05T13:00:00.000Z",
			kind: "sense",
			since: "2026-12-05T13:00:00.000Z",
			said: "changes/github.com/shop/app/8 on=review",
		};
		const { watcher, tray, cell: mine } = watching({ cell: cell([own]) });
		const one = listener();
		const other = listener();
		taken(watcher, one.heard);
		taken(watcher, other.heard, own.said);
		await until("the tray is waited on", () => tray.held.length === 1);
		const waited = tray.held[0];

		watcher.end("its load ended");

		expect([one.lost, other.lost]).toEqual([
			["its load ended"],
			["its load ended"],
		]);
		expect(mine.senses).toEqual([own]);
		expect(waited?.signal?.aborted, "its wait is stopped").toBe(true);
		await until("no wait is held", () => tray.held.length === 0);
	});

	it("watches no more, saying why, and says no sense", () => {
		const { watcher, cell: mine } = watching();
		watcher.end("its load ended");

		expect(watcher.watch(SAID, listener().heard)).toBe("its load ended");
		expect(mine.senses).toEqual([]);
	});
});

describe("finding the session's watcher", () => {
	it("finds the one its cell announces, and none where no cell answers", () => {
		const bus = createEventBus();
		const { watcher } = watching();
		let here: typeof watcher | undefined;

		expect(findSenseWatcher(bus)).toBeUndefined();
		const gone = announceSenseWatcher(bus, () => here);
		expect(findSenseWatcher(bus)).toBeUndefined();
		here = watcher;
		expect(findSenseWatcher(bus)).toBe(watcher);
		gone();
		expect(findSenseWatcher(bus)).toBeUndefined();
	});
});
