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
import type { Sense } from "../../../lib/mesh/sense.ts";
import type { Sensed, TrayAnswer } from "../../../lib/mesh/sensed.ts";
import { until } from "../../support/until.ts";
import {
	cell,
	FIRST,
	holding,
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
		expect(byLine).toMatch(/^⊘ .*stop that watch's job/);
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
	it("tells every record to a carried wait that says none are its own, and reads a bad list as none", async () => {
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
});
