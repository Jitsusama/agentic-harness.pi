/**
 * mesh_sense beside the senses this harness says for its own watches:
 * it lists, waits on and drops the conversation's own alone, and takes
 * as its own a line a watch holds.
 */
import { describe, expect, it } from "vitest";
import type { Local } from "../../../extensions/mesh-workflow/tools/local.ts";
import {
	sense,
	takeUpWait,
} from "../../../extensions/mesh-workflow/tools/sense.ts";
import { SENSES_MOST, type Sense } from "../../../lib/mesh/sense.ts";
import {
	createSenseWatcher,
	type Heard,
} from "../../../lib/mesh/sense-watch.ts";
import type { Sensed, Tray, TrayAnswer } from "../../../lib/mesh/sensed.ts";
import { until } from "../../support/until.ts";
import {
	cell,
	FIRST,
	holding,
	QUIET,
	record,
	taken,
	UNIT,
	useCells,
} from "./support/sense.ts";

useCells();

/** The unit a watch of the harness's wants word of. */
const WATCHED = "changes/git.example/jsama/tern/13";

/** The sense a watch said for it, before the tests' clock. */
const WATCH: Sense = {
	id: "sense@2026-12-04T23:30:00.000Z",
	kind: "sense",
	since: "2026-12-04T23:30:00.000Z",
	said: `${WATCHED} on=checks,state,queue`,
	watch: true,
};

/** A record of the watch's sense, telling that its change's checks run. */
const watchRecord = (seq: number): Sensed => ({
	want: WATCH.id,
	said: WATCH.said,
	state: "taken",
	seq,
	told: [
		{
			unit: WATCHED,
			at: "2026-12-04T23:51:00Z",
			changed: ["checks"],
			fields: { checks: ["pending"] },
		},
	],
	unread: 0,
});

/** A wait's answer a test gives when it chooses. */
function later() {
	let change: (answer: TrayAnswer) => void = () => {};
	const wait = new Promise<TrayAnswer>((resolve) => {
		change = resolve;
	});
	return { wait, change };
}

/**
 * The session's own watcher over `peer`, its tray holding nothing and
 * its wait never answering, and the tool called with that watcher to ask.
 */
function watched(
	{ peer, sensing }: ReturnType<typeof cell>,
	records: Sensed[] = [],
) {
	const tray: Tray = {
		read: async () => (records.length > 0 ? holding(...records) : { records }),
		wait: (_seconds, _after, signal) =>
			new Promise<TrayAnswer>((resolve) => {
				signal?.addEventListener("abort", () => resolve({ records: [] }));
			}),
	};
	const watcher = createSenseWatcher({ cell: () => peer, tray });
	const lost: string[] = [];
	const heard: Heard = {
		word: () => {},
		lost: (why) => {
			lost.push(why);
		},
	};
	const call = async (params: Parameters<typeof sense>[1]) => {
		const answered = await sense({ peer } as unknown as Local, params, {
			...sensing,
			watched: (id) => watcher.reads(id),
		});
		return answered.content[0]?.text ?? "";
	};
	return { watcher, heard, lost, call };
}

/** Let what is already settled run on, as a wait's own callbacks. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe("mesh_sense beside a watch's senses", () => {
	it("reads no tray and waits on nothing where a watch's senses are all the cell holds", async () => {
		const { peer, call, asked, labels } = cell({
			read: holding(watchRecord(5)),
		});
		peer.sense(WATCH);

		const read = await call({ action: "read" });
		const waited = await call({ action: "wait" });

		expect(read).toMatch(/^This cell wants word of nothing from outside\./);
		expect(read).toContain(
			"This harness holds 1 more sense for watches of its own, each told by its own job.",
		);
		expect(read).not.toContain(WATCHED);
		expect(waited).toMatch(/nothing to wait on.*1 more sense for watches/);
		expect(asked).toEqual([]);
		expect(labels).toEqual([]);
	});

	it("shows the conversation's own senses and records, and counts the watches' beside them", async () => {
		const { peer, call } = cell({
			read: holding(record(), watchRecord(9)),
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "read" });

		expect(said).toContain(`${FIRST}: ${UNIT}: taken`);
		expect(said).not.toContain(WATCHED);
		expect(said).toContain("1 more sense for watches of its own");
	});

	it("hands back the conversation's own senses and records alone as a read's details", async () => {
		const { peer, call, sensing } = cell({
			read: holding(record(), watchRecord(9)),
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		const answered = await sense(
			{ peer } as unknown as Local,
			{ action: "read" },
			sensing,
		);

		expect(answered.details).toMatchObject({
			senses: [{ id: FIRST }],
			records: [{ want: FIRST }],
		});
	});

	it("refuses a line the conversation holds already, as before", async () => {
		const { peer, call } = cell();
		await call({ action: "want", said: UNIT });

		const again = await call({ action: "want", said: UNIT });

		expect(again).toMatch(/^⊘ Not wanted: it is wanted already/);
		expect(peer.senses).toHaveLength(1);
	});

	it("tells a wait under way of a sense wanted since it began, and nothing of one dropped since", async () => {
		const first = later();
		const second = later();
		const other = "changes/git.example/jsama/tern/14";
		const { peer, call, finished, waited, pass } = cell({
			read: holding(taken(7)),
			waits: [first.wait, second.wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "wait", seconds: 120 });
		await settled();
		pass(1);
		await call({ action: "want", said: other });
		const [, added] = peer.senses;
		if (added === undefined) throw new Error("no second sense");
		await call({ action: "drop", id: FIRST });

		first.change(holding(record({ seq: 9 })));
		await until("the wait asks again", () => waited().length === 2);
		expect(finished, "the dropped want's record is no word").toEqual([]);
		second.change(holding(record({ want: added.id, said: other, seq: 11 })));
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain(`${added.id}: ${other}: taken`);
	});

	it("tells a wait under way of a sense wanted as the last thing said", async () => {
		const { wait, change } = later();
		const other = "changes/git.example/jsama/tern/14";
		const { peer, call, finished, pass } = cell({
			read: holding(taken(7)),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "wait", seconds: 120 });
		await settled();
		pass(1);
		await call({ action: "want", said: other });
		const [, added] = peer.senses;
		if (added === undefined) throw new Error("no second sense");

		change(holding(record({ want: added.id, said: other, seq: 11 })));
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain(`${added.id}: ${other}: taken`);
	});

	// A queued change's place moves many times: each move is its watch's
	// to judge, and none is word the conversation asked for.
	it("ends no wait on a record of a watch's sense, and asks past it", async () => {
		const first = later();
		const second = later();
		const { peer, call, waited, finished, labels } = cell({
			read: holding(taken(7), watchRecord(5)),
			waits: [first.wait, second.wait],
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 120 });
		await settled();
		expect(finished, "a watch's record standing is no word").toEqual([]);
		first.change(holding(watchRecord(9)));
		await until("the wait asks again", () => waited().length === 2);
		expect(finished, "nor is one that changes").toEqual([]);
		second.change(holding(record({ seq: 11 })));
		await until("the wait's word", () => finished.length > 0);

		expect(labels).toEqual(["word of 1 sense"]);
		expect(waited()).toEqual([
			["wait", 120, 7],
			["wait", 120, 9],
		]);
		expect(finished[0]?.summary).toContain(`${FIRST}: ${UNIT}: taken`);
		expect(finished[0]?.summary).not.toContain(WATCHED);
	});

	// A session's first call after a reload finds senses it said before.
	it("knows the conversation's own senses from the cell as each call finds it", async () => {
		const { wait } = later();
		const { peer, call, finished, waited } = cell({
			read: holding(taken(7), watchRecord(5)),
			waits: [wait],
		});
		peer.sense({
			id: FIRST,
			kind: "sense",
			since: "2026-12-04T23:40:00.000Z",
			said: UNIT,
		});
		peer.sense(WATCH);

		await call({ action: "wait", seconds: 60 });
		await until("the node is asked to wait", () => waited().length === 1);

		expect(finished).toEqual([]);
	});

	// A node that keeps the tray and can't wait on it is read in its place.
	it("passes over a watch's record where the tray is read in the node's place", async () => {
		const one = cell({
			reads: [
				{ records: [] },
				{ records: [] },
				holding(taken(2), watchRecord(3)),
				holding(record({ seq: 4 }), watchRecord(3)),
			],
			waits: [{ unanswered: "no node here keeps a tray yet", noTray: true }],
		});
		one.peer.sense(WATCH);
		await one.call({ action: "want", said: UNIT });

		await one.call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => one.finished.length > 0);

		expect(one.finished[0]?.summary).toContain("checks=passing");
		expect(one.finished[0]?.summary).not.toContain(WATCHED);
		expect(one.paused).toEqual([15_000]);
	});

	it("drops no sense a watch holds, and says whose it is", async () => {
		const { peer, call } = cell();
		peer.sense(WATCH);

		const byId = await call({ action: "drop", id: WATCH.id });
		const byLine = await call({ action: "drop", said: WATCH.said });

		expect(byId).toMatch(
			/^⊘ sense@2026-12-04T23:30:00\.000Z .* is held by a watch this harness runs for the session/,
		);
		expect(byLine).toMatch(/^⊘ .*goes as that watch ends/);
		expect(peer.senses).toEqual([WATCH]);
	});

	it("ends the wait under way when the conversation's last sense is dropped, though a watch's stands", async () => {
		const { wait } = later();
		const { peer, call, finished } = cell({ waits: [wait] });
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });
		await call({ action: "wait" });
		await settled();

		const dropped = await call({ action: "drop", id: FIRST });

		expect(dropped).toMatch(/The wait under way as j7 ends with it/);
		expect(dropped).toMatch(
			/This cell wants word of nothing\. This harness holds 1 more sense/,
		);
		expect(finished.map((one) => one.summary)).toEqual([
			"The wait ended: its cell lowered what it wanted.",
		]);
		expect(peer.senses).toEqual([WATCH]);
	});

	// Refused as wanted already, the line went when its watch ended, and
	// the conversation was left wanting word of nothing.
	it("takes a line a watch holds as the conversation's own, under the id it has", async () => {
		const { peer, call, labels } = cell();
		peer.sense(WATCH);

		const said = await call({ action: "want", said: `  ${WATCH.said}  ` });

		expect(said).toContain(`Wanted as ${WATCH.id}: ${WATCH.said}.`);
		expect(peer.senses).toEqual([
			{ id: WATCH.id, kind: "sense", since: WATCH.since, said: WATCH.said },
		]);
		await call({ action: "wait" });
		expect(labels).toEqual(["word of 1 sense"]);
	});

	it("carries which senses are the conversation's own, and waits on by them where it is taken up", async () => {
		const { wait } = later();
		const from = cell({ read: holding(taken(7)), waits: [wait] });
		from.peer.sense(WATCH);
		await from.call({ action: "want", said: UNIT });
		await from.call({ action: "wait", seconds: 120 });
		await settled();
		const work = from.carries[0]?.what();
		const to = cell({
			read: holding(taken(7), watchRecord(9)),
			waits: [holding(watchRecord(10)), holding(record({ seq: 12 }))],
		});

		expect(work).toMatchObject({ own: [FIRST] });
		if (work === undefined) throw new Error("nothing was carried");
		takeUpWait(work, to.sensing)?.start(to.start());
		await until("the carried wait's word", () => to.finished.length > 0);

		expect(to.waited().map(([, , after]) => after)).toEqual([9, 10]);
		expect(to.finished[0]?.summary).toContain(`${FIRST}: ${UNIT}: taken`);
		expect(to.finished[0]?.summary).not.toContain(WATCHED);
	});

	// A wait a version before this carried in names no senses as its own.
	it("tells every record to a carried wait that says none are its own, and takes from a list only the ids it can read", async () => {
		const older = cell({ read: holding(watchRecord(9)) });
		const bad = cell({
			read: holding(watchRecord(9)),
			waits: [holding(record({ seq: 12 }))],
		});
		const work = {
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:41:30.000Z"),
			cell: "7M6JKG",
			seen: {},
		};

		takeUpWait(work, older.sensing)?.start(older.start());
		takeUpWait({ ...work, own: [FIRST, 12, "not a want"] }, bad.sensing)?.start(
			bad.start(),
		);
		await until("the older wait's word", () => older.finished.length > 0);
		await until("the other's word", () => bad.finished.length > 0);

		expect(older.finished[0]?.summary).toContain(WATCHED);
		expect(bad.finished[0]?.summary).not.toContain(WATCHED);
		expect(bad.finished[0]?.summary).toContain(UNIT);
	});

	// A wait is begun only on a sense of its conversation's own.
	it.each([
		["nothing it can read", [12, "not a want", null]],
		["nothing", []],
	])(
		"tells every record to a carried wait whose list names %s",
		async (_, own) => {
			const spoiled = cell({ read: holding(watchRecord(9)) });

			takeUpWait(
				{
					kind: "mesh-sense-wait",
					until: Date.parse("2026-12-04T23:41:30.000Z"),
					cell: "7M6JKG",
					seen: {},
					own,
				},
				spoiled.sensing,
			)?.start(spoiled.start());
			await until("the wait's word", () => spoiled.finished.length > 0);

			expect(spoiled.finished[0]?.summary).toContain(WATCHED);
		},
	);
});

describe("mesh_sense and a watch on one line", () => {
	it("gives a sense it took from a watch back to that watch on a drop, which hears on", async () => {
		const one = cell();
		const { watcher, heard, lost, call } = watched(one);
		const stop = watcher.watch(WATCH.said, heard);
		if (typeof stop === "string") throw new Error(stop);
		const [said] = one.peer.senses;
		if (said === undefined) throw new Error("the watch said no sense");

		const wanted = await call({ action: "want", said: WATCH.said });
		const mine = one.peer.senses.map((sense) => sense.watch);
		const dropped = await call({ action: "drop", id: said.id });

		expect(wanted).toContain(`Wanted as ${said.id}`);
		expect(mine).toEqual([undefined]);
		expect(dropped).toContain(
			"A watch of this harness still goes by it, so it stands as that watch's until the watch ends.",
		);
		expect(dropped).toContain("This cell wants word of nothing.");
		expect(one.peer.senses).toEqual([{ ...said, watch: true }]);
		expect(lost).toEqual([]);
		stop();
		expect(one.peer.senses).toEqual([]);
	});

	it("gives a sense a watch joined to that watch when the conversation drops it", async () => {
		const one = cell();
		const { watcher, heard, lost, call } = watched(one);
		await call({ action: "want", said: UNIT });
		const stop = watcher.watch(UNIT, heard);
		if (typeof stop === "string") throw new Error(stop);

		await call({ action: "drop", id: FIRST });

		expect(one.peer.senses).toMatchObject([{ id: FIRST, watch: true }]);
		expect(lost).toEqual([]);
		stop();
		expect(one.peer.senses).toEqual([]);
	});

	it("lowers a sense of the conversation's no watch goes by, with a watcher there to ask", async () => {
		const one = cell();
		const { call } = watched(one);
		await call({ action: "want", said: UNIT });

		const dropped = await call({ action: "drop", id: FIRST });

		expect(dropped).not.toContain("still goes by it");
		expect(one.peer.senses).toEqual([]);
	});

	it("leaves a sense the conversation took standing when its watch ends", async () => {
		const one = cell();
		const { watcher, heard, call } = watched(one);
		const stop = watcher.watch(WATCH.said, heard);
		if (typeof stop === "string") throw new Error(stop);
		await call({ action: "want", said: WATCH.said });

		stop();

		expect(one.peer.senses).toMatchObject([{ said: WATCH.said }]);
		expect(one.peer.senses[0]?.watch).toBeUndefined();
	});

	// A wait under way has asked past the record its watch was told.
	it("says how a line it takes from a watch stands, and counts that as read", async () => {
		const { wait } = later();
		const { peer, call, finished, waited } = cell({
			read: holding(watchRecord(5)),
			waits: [wait],
		});
		peer.sense(WATCH);

		const wanted = await call({ action: "want", said: WATCH.said });
		await call({ action: "wait", seconds: 60 });
		await until("the node is asked to wait", () => waited().length === 1);

		expect(wanted).toContain("A watch of this harness already held it");
		expect(wanted).toContain("As it stands:");
		expect(wanted).toContain("checks=pending");
		expect(finished, "what the want said is no fresh word").toEqual([]);
	});
});

describe("mesh_sense taking a line beside a want of its own", () => {
	it("counts as read only the record of the line it takes", async () => {
		const { peer, call, finished } = cell({
			reads: [holding(taken(7))],
			read: holding(record({ seq: 9 }), watchRecord(5)),
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		await call({ action: "want", said: WATCH.said });
		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain(`${FIRST}: ${UNIT}: taken`);
		expect(finished[0]?.summary).toContain("checks=passing");
	});
});

describe("mesh_sense where watches' senses crowd the cell", () => {
	it("says at the cap how many senses are watches', which it doesn't drop", async () => {
		const { peer, call } = cell();
		for (let at = 0; at < SENSES_MOST; at++) {
			const since = new Date(Date.UTC(2026, 11, 4, 22, at)).toISOString();
			peer.sense({
				id: `sense@${since}`,
				kind: "sense",
				since,
				said: `changes/git.example/jsama/tern/${100 + at} on=checks`,
				...(at < 6 ? { watch: true as const } : {}),
			});
		}

		const wanted = await call({ action: "want", said: UNIT });

		expect(wanted).toMatch(/^⊘ Not wanted: a cell holds at most 16 senses/);
		expect(wanted).toContain(
			"This harness holds 6 more senses for watches of its own, which this tool doesn't drop: each goes as its watch ends.",
		);
	});

	it("says nothing of watches where a want is refused for another reason", async () => {
		const { peer, call } = cell();
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		const again = await call({ action: "want", said: UNIT });

		expect(again).not.toContain("watches of its own");
	});

	// A queued change's place can move more often than a wait may ask.
	it("spends none of a wait's asks on answers holding only watches' records", async () => {
		const moves = Array.from({ length: 70 }, (_, at) =>
			holding(watchRecord(10 + at)),
		);
		const { peer, call, finished, waited } = cell({
			read: holding(taken(7)),
			waits: [...moves, holding(record({ seq: 90 }))],
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 3600 });
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toHaveLength(71);
		expect(finished[0]?.failed).not.toBe(true);
		expect(finished[0]?.summary).toContain(`${FIRST}: ${UNIT}: taken`);
	});

	it("still ends a wait answered sixty-four times with its own records that say nothing", async () => {
		const quiet = Array.from({ length: 70 }, (_, at) =>
			holding(taken(10 + at), watchRecord(200 + at)),
		);
		const { peer, call, finished, waited } = cell({
			read: holding(taken(7)),
			waits: quiet,
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 3600 });
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toHaveLength(64);
		expect(finished[0]).toMatchObject({ failed: true });
	});

	it("ends a wait at once where its own wants can change no more, whatever a watch's record says", async () => {
		const { peer, call, finished } = cell({
			// Refused after the want was said, as a node judging late does.
			reads: [QUIET],
			read: holding(
				record({ state: "refused", told: [], why: "no such unit" }),
				watchRecord(5),
			),
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });

		await call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain(
			"Nothing this cell wants word of can change any more",
		);
		expect(finished[0]?.summary).not.toContain(WATCHED);
	});

	it("waits on where only a watch's want can change no more", async () => {
		const { wait } = later();
		const { peer, call, finished, waited } = cell({
			read: holding({ ...watchRecord(5), state: "ended", told: [] }),
			waits: [wait],
		});
		peer.sense(WATCH);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 600 });
		await until("the node is asked to wait", () => waited().length === 1);

		expect(finished).toEqual([]);
	});
});
