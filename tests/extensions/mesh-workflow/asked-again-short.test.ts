/**
 * A question asked again comes short. It was handed whole when it was
 * first put, so handing it whole again only spends its reader's turn:
 * on 7 December a cell was handed some forty-five long questions again
 * in one message, sixty thousand characters it had already read.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { search } from "../../../lib/internal/logs/recall.ts";
import { shortId } from "../../../lib/mesh/message.ts";
import { quietFor } from "../../support/until.ts";
import { fromElsewhere, startSession } from "./support/mesh.ts";

type Session = Awaited<ReturnType<typeof startSession>>;

/** Past the time a question is asked again. */
const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
afterEach(() => vi.useRealTimers());

/** A session looking at what it owes every 20 ms. */
const start = (settling?: { settleMs: number; spreadMs: number }) =>
	startSession(
		{},
		{ isIdle: () => true },
		[],
		settling,
		undefined,
		undefined,
		20,
	);

/** What was handed over with a turn of its own. */
const turns = (sent: Session["sent"]) =>
	sent.filter((one) => JSON.stringify(one.options) === '{"triggerTurn":true}');

/** Each such turn as the words its model reads. */
const read = (sent: Session["sent"]) =>
	turns(sent).map((one) => String(one.message.content));

const LONG = `OPENING ${"and more of the same ".repeat(200)}THE-END?`;

/** A long question put, handed over, left unanswered and asked again. */
async function askedAgain() {
	const { sent } = await start();
	const put = fromElsewhere({
		intent: "question",
		to: ["@7M6JKG"],
		text: LONG,
	});
	await vi.waitFor(() => expect(turns(sent)).toHaveLength(1));
	vi.useFakeTimers({ toFake: ["Date"] });
	later();
	await vi.waitFor(() => expect(turns(sent)).toHaveLength(2));
	const [first = "", again = ""] = read(sent);
	return { put, sent, first, again };
}

describe("a long question nobody answered", () => {
	it("is handed whole at first, and asked again by its opening and its end", async () => {
		const { first, again } = await askedAgain();

		expect(first).toContain(LONG);
		expect(again).toMatch(/^Asked again: this question/);
		expect(again).toContain("OPENING and more of the same");
		expect(again).toContain("of the same THE-END?");
		expect(again).toContain("characters cut here.");
		expect(again.length).toBeLessThan(LONG.length / 2);
	});

	it("stays whole in what the turn records beside its words", async () => {
		const { sent } = await askedAgain();

		expect(turns(sent)[1]?.message.details).toMatchObject({
			messages: [{ text: LONG }],
		});
	});

	it("is found by its id where it was first put, as its cut says", async () => {
		const { put, first, again } = await askedAgain();
		const log = [
			{ id: "first", text: first },
			{ id: "again", text: again },
		];

		const [found] = search(log, shortId(put));

		expect(found?.id).toBe("first");
	});
});

describe("a long message that waited to act, riding a turn that asks again", () => {
	it("is handed whole, since it was never handed before", async () => {
		// Longer than the case: the second message waits to act throughout.
		const { sent } = await start({ settleMs: 60_000, spreadMs: 0 });
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "ready?" });
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(1));
		const riding = `7M6JKG: ${"a line it never read ".repeat(100)}ITS-END?`;
		fromElsewhere({ intent: "question", text: riding });
		// Nothing says a line was queued to act on: ten looks' worth.
		await quietFor(20, 10);
		expect(turns(sent), "still waiting to act").toHaveLength(1);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(2));

		expect(read(sent)[1]).toContain(riding);
	});
});
