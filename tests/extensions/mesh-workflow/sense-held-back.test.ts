/**
 * mesh_sense saying that the node keeps records of the cell's own
 * wants from it: once, and again only where the count changes, since
 * the node says it with every answer while it stands.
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

const WHY = "the node proves which session asks only by the name it gives";

/** `answer`, ending as the node ends one it holds `count` wants' records from. */
const keeping = (answer: TrayAnswer, count: number): TrayAnswer => ({
	...answer,
	heldBack: { count, why: WHY },
});

/** What is said of records held back, as a pattern for `count` wants. */
const said = (count: number): RegExp =>
	new RegExp(
		`keeps this session from the records of ${count} of its wants.*data only: ${WHY}`,
	);

describe("saying what the node holds back", () => {
	it("says how many wants and the node's reason when the tray is read", async () => {
		const { call } = cell({
			reads: [holding(taken(7))],
			read: keeping(holding(taken(7)), 1),
		});
		// The want's own answer reads the tray once, before any is held back.
		await call({ action: "want", said: UNIT });

		const read = await call({ action: "read" });

		expect(read).toContain(`${UNIT}: taken`);
		expect(read).toMatch(said(1));
	});

	it("says it once, and again only when the count changes or it comes back", async () => {
		const { call } = cell({
			reads: [
				holding(taken(7)),
				keeping(holding(taken(7)), 2),
				keeping(holding(taken(7)), 2),
				keeping(holding(taken(7)), 3),
				holding(taken(7)),
				keeping(holding(taken(7)), 3),
			],
		});
		// The want's own answer reads the tray once, before any is held back.
		await call({ action: "want", said: UNIT });
		const reads: string[] = [];
		for (let at = 0; at < 5; at++) reads.push(await call({ action: "read" }));

		expect(
			reads.map((read) => /keeps this session from/.test(read)),
			"said at the count's first reading, at its change and at its return",
		).toEqual([true, false, true, false, true]);
		expect(reads[0]).toMatch(said(2));
		expect(reads[2]).toMatch(said(3));
	});

	it("says nothing of it, and forgets nothing, where the tray wasn't read", async () => {
		const { call } = cell({
			reads: [
				holding(taken(7)),
				keeping(holding(taken(7)), 2),
				{ unanswered: "mycelium didn't answer in time" },
				keeping(holding(taken(7)), 2),
			],
		});
		await call({ action: "want", said: UNIT });

		const first = await call({ action: "read" });
		const unread = await call({ action: "read" });
		const again = await call({ action: "read" });

		expect(first).toMatch(said(2));
		expect(unread).toMatch(/The tray wasn't read/);
		expect(unread).not.toMatch(/keeps this session from/);
		expect(
			again,
			"the same count, said before the read that failed",
		).not.toMatch(/keeps this session from/);
	});

	it("says it at the want, which promises no word of a wait", async () => {
		const { call } = cell({ read: keeping(QUIET, 1) });

		const want = await call({ action: "want", said: UNIT });

		expect(want).toMatch(said(1));
		expect(want).not.toMatch(/hands this session the word/);
		expect(want).toMatch(/look/);
	});

	it("says when the node keeps nothing from the session any more", async () => {
		const { call } = cell({
			reads: [
				holding(taken(7)),
				keeping(holding(taken(7)), 2),
				holding(taken(7)),
				holding(taken(7)),
			],
		});
		await call({ action: "want", said: UNIT });

		const kept = await call({ action: "read" });
		const freed = await call({ action: "read" });
		const after = await call({ action: "read" });

		expect(kept).toMatch(said(2));
		expect(freed).toMatch(/no longer keeps any/);
		expect(after).not.toMatch(/no longer keeps any/);
	});

	it("ends a wait as it begins to say it, and waits the next one out", async () => {
		const { call, finished } = cell({
			reads: [holding(taken(7))],
			read: keeping(holding(taken(7)), 1),
			waits: [keeping(QUIET, 1)],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the first wait's end", () => finished.length > 0);
		await call({ action: "wait", seconds: 60 });
		await until("the second wait's end", () => finished.length > 1);

		expect(finished[0]?.summary).toMatch(/^Not waited/);
		expect(finished[0]?.summary).toMatch(said(1));
		expect(finished[0]?.failed, "said, not failed").toBe(undefined);
		expect(finished[1]?.summary).toMatch(/^No word in 60 seconds/);
		expect(finished[1]?.summary).not.toMatch(/keeps this session from/);
	});

	it("says it with a wait's end where the time passed with no word", async () => {
		const { call, finished } = cell({
			read: holding(taken(7)),
			waits: [keeping(QUIET, 1)],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(finished[0]?.summary).toMatch(/^No word in 60 seconds/);
		expect(finished[0]?.summary).toMatch(said(1));
		expect(finished[0]?.failed, "a wait kept from records did not fail").toBe(
			undefined,
		);
	});

	it("says it with a wait's word, and not again at the read after", async () => {
		const { call, finished } = cell({
			reads: [holding(taken(7)), holding(taken(7))],
			read: keeping(holding(record({ seq: 9 })), 2),
			waits: [keeping(holding(record({ seq: 9 })), 2)],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);
		const read = await call({ action: "read" });

		expect(finished[0]?.summary).toContain("checks=passing");
		expect(finished[0]?.summary).toMatch(said(2));
		expect(read).not.toMatch(/keeps this session from/);
	});
});
