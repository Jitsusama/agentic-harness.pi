/**
 * mesh_sense waiting on a node that keeps the tray and can't yet wait
 * on it: the wait reads again and again in the node's place.
 */
import { describe, expect, it } from "vitest";
import type { TrayAnswer } from "../../../lib/mesh/sensed.ts";
import { until } from "../../support/until.ts";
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

// A node from mycelium ffbf1b37 up to 46f052e0 keeps the tray and
// refuses a wait, its command ending as where none is kept (J181AW).
describe("on a node that keeps the tray and can't wait on it", () => {
	const cantWait: TrayAnswer = {
		unanswered: "no node here keeps a tray yet",
		noTray: true,
	};
	const away: TrayAnswer = { unanswered: "no node answers", noTray: true };
	/** The reads before any is made in the node's place: the want's and the wait's first. */
	const BEFORE = [QUIET, QUIET];

	it("reads every record again each quarter minute, and says the word a read brings", async () => {
		const one = cell({
			// The read beside the wait it refused, then one each quarter minute.
			reads: [
				...BEFORE,
				holding(taken(2)),
				holding(taken(2)),
				holding(record({ seq: 3 })),
			],
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => one.finished.length > 0);

		expect(one.finished[0]?.summary).toContain("checks=passing");
		expect(
			one.finished[0]?.summary,
			"and that it read in the node's place",
		).toContain("read every quarter minute");
		expect(one.finished[0]?.failed, "no failure").toBeUndefined();
		expect(one.waited(), "asked to wait once").toHaveLength(1);
		expect(one.paused, "two reads a quarter minute apart").toEqual([
			15_000, 15_000,
		]);
		expect(
			one.asked.slice(-3),
			"each a plain read of all that stands, as a node of any build answers",
		).toEqual([
			["read", undefined],
			["read", undefined],
			["read", undefined],
		]);
	});

	it("says a record once, though every read holds it", async () => {
		const told = holding(record({ seq: 3 }));
		const one = cell({
			reads: [QUIET, told, told, told],
			// What stands from then on.
			read: holding(record({ seq: 4, unread: 1 })),
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 600 });
		await until("the first word", () => one.finished.length > 0);
		expect(one.waited(), "said by the wait's first read").toHaveLength(0);

		await one.call({ action: "wait", seconds: 600 });
		await until("the second word", () => one.finished.length > 1);

		expect(one.paused, "read past the record it had said").toEqual([15_000]);
		expect(one.finished[1]?.summary).toContain("checks=passing");

		// What a read in the node's place said is read, as any record said.
		await one.call({ action: "wait", seconds: 30 });
		await until("the third wait's end", () => one.finished.length > 2);
		expect(one.finished[2]?.summary).toMatch(/^No word in 30 seconds/);
	});

	it("ends with its time when no read brings word", async () => {
		const one = cell({ waits: [cantWait] });
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 40 });
		await until("the wait's end", () => one.finished.length > 0);

		expect(one.finished[0]?.summary).toMatch(
			/^No word in 40 seconds of what this cell wants.*read every quarter minute/,
		);
		expect(one.paused, "the last pause no longer than what is left").toEqual([
			15_000, 15_000, 10_000,
		]);
	});

	it("reads on for the whole of the longest wait", async () => {
		const one = cell({ waits: [cantWait] });
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 3600 });
		await until("the wait's end", () => one.finished.length > 0);

		expect(one.paused, "an hour of quarter minutes").toHaveLength(240);
		expect(one.finished[0]?.summary).toMatch(/^No word in 3600 seconds/);
	});

	it("asks the node once more in the session's next wait, which a node replaced since answers", async () => {
		const one = cell({ waits: [cantWait, holding(record({ seq: 3 }))] });
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 20 });
		await until("the first wait's end", () => one.finished.length > 0);
		await one.call({ action: "wait", seconds: 20 });
		await until("the second wait's end", () => one.finished.length > 1);

		expect(one.waited(), "one ask a wait").toHaveLength(2);
		expect(one.paused, "reads under the first alone").toEqual([15_000, 5_000]);
		expect(one.finished[1]?.summary).toContain("checks=passing");
		expect(one.finished[1]?.summary).not.toContain("quarter minute");
	});

	it("reads again a minute on when a read fails, and goes on once the node is back", async () => {
		const one = cell({
			reads: [...BEFORE, QUIET, away, holding(record({ seq: 3 }))],
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => one.finished.length > 0);

		expect(one.paused).toEqual([15_000, 60_000]);
		expect(one.finished[0]?.failed, "no failure").toBeUndefined();
		expect(one.finished[0]?.summary).toContain("checks=passing");
	});

	it("ends unread once five reads running have failed, however they failed", async () => {
		const slow: TrayAnswer = { unanswered: "mycelium didn't answer in time" };
		const one = cell({
			reads: [
				...BEFORE,
				QUIET,
				slow,
				QUIET,
				away,
				away,
				away,
				away,
				away,
				away,
			],
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 3600 });
		await until("the wait's end", () => one.finished.length > 0);

		expect(one.paused, "one slow read is no end; six running are").toEqual([
			15_000, 60_000, 15_000, 60_000, 60_000, 60_000, 60_000, 60_000,
		]);
		expect(one.finished[0]).toMatchObject({ failed: true });
		expect(one.finished[0]?.summary).toContain("no node answers");
	});

	it("says nothing of a wait its job stopped between two reads", async () => {
		const one = cell({ waits: [cantWait] });
		await one.call({ action: "want", said: UNIT });
		one.onPause(() => one.stop("j7"));
		await one.call({ action: "wait", seconds: 600 });
		await until("the stop", () => one.paused.length > 0);
		await one.settled();

		expect(one.finished, "nothing said").toEqual([]);
		expect(
			one.asked.filter(([what]) => what === "read"),
			"and no read after it: the want's, the wait's first, the one beside the refusal",
		).toHaveLength(3);
	});
});
