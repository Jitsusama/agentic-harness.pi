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

	it("reads again every quarter minute, and says the word a read brings", async () => {
		const one = cell({
			// The want's read, the wait's first, the one beside the wait
			// it refused, then one each quarter minute.
			reads: [
				QUIET,
				QUIET,
				holding(taken(2)),
				QUIET,
				holding(record({ seq: 3 })),
			],
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => one.finished.length > 0);

		expect(one.finished[0]?.summary).toContain("checks=passing");
		expect(one.finished[0]?.failed, "no failure").toBeUndefined();
		expect(one.waited(), "asked to wait once").toHaveLength(1);
		expect(one.paused, "two reads a quarter minute apart").toEqual([
			15_000, 15_000,
		]);
		expect(one.asked.slice(-3), "each read past the last number").toEqual([
			["read", 0],
			["read", 2],
			["read", 2],
		]);
	});

	it("ends with its time when no read brings word", async () => {
		const one = cell({ waits: [cantWait] });
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 40 });
		await until("the wait's end", () => one.finished.length > 0);

		expect(one.finished[0]?.summary).toMatch(
			/^No word in 40 seconds of what this cell wants/,
		);
		expect(one.paused, "the last pause no longer than what is left").toEqual([
			15_000, 15_000, 10_000,
		]);
	});

	it("asks it once more in the session's next wait, in case it has been replaced", async () => {
		const one = cell({ waits: [cantWait, cantWait] });
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 20 });
		await until("the first wait's end", () => one.finished.length > 0);
		await one.call({ action: "wait", seconds: 20 });
		await until("the second wait's end", () => one.finished.length > 1);

		expect(one.waited(), "one ask a wait").toHaveLength(2);
		expect(one.paused, "and reads between").toEqual([
			15_000, 5_000, 15_000, 5_000,
		]);
	});

	it("says a read that stops answering as a node that went away", async () => {
		const away: TrayAnswer = { unanswered: "no node answers" };
		const one = cell({
			reads: [QUIET, QUIET, QUIET, away],
			waits: [cantWait],
		});
		await one.call({ action: "want", said: UNIT });
		await one.call({ action: "wait", seconds: 600 });
		await until("the wait's end", () => one.finished.length > 0);

		expect(one.finished[0]).toMatchObject({ failed: true });
		expect(one.finished[0]?.summary).toContain("no node answers");
	});
});
