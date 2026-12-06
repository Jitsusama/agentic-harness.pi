/**
 * A want's own answer waiting for its node's word: what it says of a
 * want the node ended, of a tray that keeps moving, of a wait that
 * failed or can't be made, of a call that was stopped, and of a wait
 * already under way on the cell's other wants.
 */
import { describe, expect, it } from "vitest";
import type { TrayAnswer } from "../../../lib/mesh/sensed.ts";
import {
	cell,
	holding,
	QUIET,
	record,
	taken,
	UNIT,
	useCells,
} from "./support/sense.ts";

useCells();

/** A wait's answer a test gives when it chooses. */
function later() {
	let change: (answer: TrayAnswer) => void = () => {};
	const wait = new Promise<TrayAnswer>((resolve) => {
		change = resolve;
	});
	return { wait, change };
}

const refusal = (over: Parameters<typeof record>[0] = {}) =>
	record({ state: "refused", told: [], why: "not open here", ...over });

describe("a want's answer waiting for its node's word", () => {
	// #2889's round, F1: an ended want read as taken, and the cell told
	// to look at nothing for word that could never come.
	it("says a want the node ended as not taken, and lowers it", async () => {
		const { peer, call } = cell(
			{
				read: holding(
					record({ state: "ended", told: [], why: "the change merged" }),
				),
			},
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/^⊘ Not taken: the node has ended /);
		expect(said).toContain("the change merged");
		expect(said).not.toMatch(/The node took it|look at nothing meanwhile/);
		expect(said, "no spelling: it wasn't refused").not.toContain("NUMBER");
		expect(peer.senses, "lowered again").toEqual([]);
	});

	// F23: four asks were spent by any record at all, so a cell with a
	// moving watch gave up in seconds.
	it("asks past as many records of other wants as move in its time", async () => {
		const other = (seq: number) =>
			holding(record({ want: "sense@another", seq, told: [] }));
		const { call, waited } = cell(
			{
				read: other(2),
				waits: [3, 4, 5, 6, 7, 8]
					.map(other)
					.concat(holding(refusal({ seq: 9 }))),
			},
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/^⊘ Not taken: the node refused /);
		expect(waited()).toHaveLength(7);
		expect(waited().at(-1)).toEqual(["wait", 45, 8]);
	});

	it("asks no more of a tray that answers without moving on", async () => {
		const other = holding(record({ want: "sense@another", seq: 2, told: [] }));
		const { call, waited } = cell(
			{ read: other, waits: [other, other, other] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/hasn't yet said whether it takes it/);
		expect(waited()).toEqual([["wait", 45, 2]]);
	});

	// F22: why a wait went unanswered was thrown away, so a hung
	// mycelium read as a node given its time.
	it("says why the node's word wasn't waited for where the wait failed", async () => {
		const { peer, call, waited } = cell(
			{ waits: [{ unanswered: "mycelium didn't end its wait in time" }] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toContain(
			"wasn't waited for (mycelium didn't end its wait in time)",
		);
		expect(said).not.toMatch(/hasn't yet said|look at nothing meanwhile/);
		expect(peer.senses, "still wanted").toHaveLength(1);
		expect(waited()).toHaveLength(1);
	});

	it("reads in the wait's place where the node can't be waited on, and says the refusal it finds", async () => {
		const cant: TrayAnswer = {
			unanswered: "this node waits on no tray",
			noTray: true,
		};
		const { peer, call, paused, asked } = cell(
			{ reads: [QUIET, QUIET], read: holding(refusal()), waits: [cant] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/^⊘ Not taken: the node refused .*not open here/);
		expect(paused).toEqual([15_000, 15_000]);
		expect(asked.map(([what]) => what)).toEqual([
			"read",
			"wait",
			"read",
			"read",
		]);
		expect(peer.senses, "lowered again").toEqual([]);
	});

	it("reads for its time and no longer where such a node says nothing", async () => {
		const { call, paused } = cell(
			{ waits: [{ unanswered: "this node waits on no tray", noTray: true }] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/hasn't yet said whether it takes it/);
		expect(paused).toEqual([15_000, 15_000, 15_000]);
	});

	it("reads only for the time its wait left it", async () => {
		const { wait, change } = later();
		const { call, paused, pass, settled } = cell({ waits: [wait] }, {}, 45);

		const said = call({ action: "want", said: UNIT });
		await settled();
		pass(30);
		change({ unanswered: "this node waits on no tray", noTray: true });

		expect(await said).toMatch(/hasn't yet said whether it takes it/);
		expect(paused).toEqual([15_000]);
	});

	it("says a read in the wait's place that failed", async () => {
		const { call } = cell(
			{
				reads: [QUIET],
				read: { unanswered: "the node went away" },
				waits: [{ unanswered: "this node waits on no tray", noTray: true }],
			},
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toContain("wasn't waited for (the node went away)");
	});

	// F3 and F7: the wait is the call's, so stopping the call stops it.
	it("waits on the call's own signal, and stops with it", async () => {
		const { wait, change } = later();
		const stop = new AbortController();
		const { peer, call, signals, waited, settled } = cell(
			{ waits: [wait] },
			{},
			45,
		);

		const said = call({ action: "want", said: UNIT }, stop.signal);
		await settled();
		expect(signals).toEqual([stop.signal]);
		stop.abort();
		change({ unanswered: "the read was stopped" });

		expect(await said).toMatch(/hasn't yet said whether it takes it/);
		expect(peer.senses, "still wanted").toHaveLength(1);
		expect(waited()).toHaveLength(1);
	});

	it("waits for nothing in a call already stopped", async () => {
		const stop = new AbortController();
		stop.abort();
		const { call, waited } = cell({}, {}, 45);

		await call({ action: "want", said: UNIT }, stop.signal);

		expect(waited()).toEqual([]);
	});

	// F10 and F24: a wait under way woke on the same refusal, said it as
	// its own result and ended the wait on the cell's other wants.
	it("leaves a refusal to its want where a wait is under way, which waits on", async () => {
		const ofJob = later();
		const ofWant = later();
		const { peer, call, finished, waited, settled } = cell(
			{
				read: holding(taken(1)),
				waits: [ofJob.wait, ofWant.wait, later().wait],
			},
			{},
			45,
		);
		await call({ action: "want", said: UNIT });
		await call({ action: "wait", seconds: 600 });
		await settled();

		const said = call({
			action: "want",
			said: "changes/git.example/jsama/tern/13",
		});
		await settled();
		const second = peer.senses[1]?.id ?? "";
		const refused = holding(taken(1), refusal({ want: second, seq: 9 }));
		ofJob.change(refused);
		await settled();
		ofWant.change(refused);

		expect(await said).toMatch(/^⊘ Not taken: the node refused /);
		await settled();
		expect(finished, "the wait on the first want goes on").toEqual([]);
		expect(waited().at(-1), "asked past the refusal").toEqual(["wait", 600, 9]);
		expect(peer.senses.map((one) => one.said)).toEqual([UNIT]);
	});
});
