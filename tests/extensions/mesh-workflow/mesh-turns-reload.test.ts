/**
 * When a message's turn waits for the session's reload: put off while a
 * reload is asked for or waits its turn in the machine's line, owed to
 * the reload's landing, and owed no longer once a run begins.
 */

import { describe, expect, it, vi } from "vitest";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { fromElsewhere, startSession } from "./support/mesh.ts";

describe("a turn while the session's reload waits", () => {
	it("puts a question's turn off for a waiting reload, owing it to the landing", async () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		try {
			const { sent } = await startSession({}, { isIdle: () => true });

			fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });

			await vi.waitFor(() => expect(sent).toHaveLength(1));
			expect(sent[0]?.options).toEqual({ triggerTurn: false });
			expect(JSON.stringify(sent[0]?.message)).toContain("why?");
			expect(slot).toMatchObject({ turnOwed: true });
		} finally {
			slot.request = undefined;
			slot.turnOwed = undefined;
		}
	});

	it("puts a question's turn off while the session's reload waits its turn in the machine's line", async () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		try {
			const { sent } = await startSession({}, { isIdle: () => true });

			fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });

			await vi.waitFor(() => expect(sent).toHaveLength(1));
			expect(sent[0]?.options).toEqual({ triggerTurn: false });
			expect(slot).toMatchObject({ turnOwed: true });
		} finally {
			slot.awaitingTurn = undefined;
			slot.turnOwed = undefined;
		}
	});

	it("owes a put-off turn no longer once a run has begun some other way", async () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		try {
			const { sent, fire } = await startSession({}, { isIdle: () => true });
			fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });
			await vi.waitFor(() => expect(sent).toHaveLength(1));

			await fire("agent_start");

			expect(slot.turnOwed, "the run reads what was put off").toBeUndefined();
		} finally {
			slot.request = undefined;
			slot.turnOwed = undefined;
		}
	});
});
