/**
 * A question the machine's node signed starts its cell's turn and owes
 * no answer: nobody reads one sent back to the node, so the cell is
 * never asked it again. J181AW, 6 December: a desk cell's turn is
 * started this way, in words that say no answer is owed.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fromElsewhere, startSession } from "./support/mesh.ts";

type Session = Awaited<ReturnType<typeof startSession>>;

/** Past the time a question is asked again. */
const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
afterEach(() => vi.useRealTimers());

/** A session looking at what it owes every 20 ms. */
const start = () =>
	startSession(
		{},
		{ isIdle: () => true },
		[],
		undefined,
		undefined,
		undefined,
		20,
	);

/** What was handed over with a turn of its own. */
const turns = (sent: Session["sent"]) =>
	sent.filter((one) => JSON.stringify(one.options) === '{"triggerTurn":true}');

const said = (sent: Session["sent"]) =>
	sent.map((one) => String(one.message.content)).join("\n");

/** The same words put to this session, signed by `from`. */
const asked = (from: string) =>
	fromElsewhere({
		from,
		intent: "question",
		to: ["@7M6JKG"],
		text: "an item waits at your desk: take it or pass it on",
	});

describe("a question put to a cell, by who signed it", () => {
	it("starts its turn and is never asked again, signed by the machine's node", async () => {
		const { sent } = await start();

		asked("mycelium@optimus");
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// any time: several looks, none of which may ask it again.
		await new Promise((done) => setTimeout(done, 100));

		expect(said(sent)).not.toContain("Asked again");
	});

	it("is asked again unanswered, signed by a peer", async () => {
		const { sent } = await start();

		asked("WCJQSG");
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() =>
			expect(said(sent)).toContain("Asked again: this question was"),
		);
	});
});
