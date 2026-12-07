/**
 * A question asked again comes short. It was handed whole when it was
 * first put, so handing it whole again only spends its reader's turn:
 * on 7 December a cell was handed some forty-five long questions again
 * in one message, sixty thousand characters it had already read.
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

/** What was handed over with a turn of its own, as its words. */
const turns = (sent: Session["sent"]) =>
	sent
		.filter((one) => JSON.stringify(one.options) === '{"triggerTurn":true}')
		.map((one) => String(one.message.content));

describe("a long question nobody answered", () => {
	it("is handed whole at first, and asked again by its opening alone", async () => {
		const { sent } = await start();
		const long = `OPENING ${"and more of the same ".repeat(200)}THE-END`;

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: long });
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() => expect(turns(sent)).toHaveLength(2));

		const [first, again] = turns(sent);
		expect(first).toContain("THE-END");
		expect(again).toMatch(/^Asked again: this question/);
		expect(again).toContain("OPENING and more of the same");
		expect(again).not.toContain("THE-END");
		expect(again).toContain("session_recall finds them by this message's id");
	});
});
