/**
 * When a message's turn waits for the session's reload: put off while a
 * reload is asked for or waits its turn in the machine's line, owed to
 * the reload's landing, and owed no longer once a run begins.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/peer/handing.ts";
import {
	HOLD_FOR_RELOAD_MS,
	HOLD_FOR_TURN_MS,
} from "../../../lib/internal/reload/hold.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { fromElsewhere, startSession } from "./support/mesh.ts";

afterEach(() => {
	vi.useRealTimers();
});

/** Fake the clock and the timers a put-off turn is armed on. */
function fakeClock(): void {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
}

describe("a turn while the session's reload waits", () => {
	it("starts the put-off turn itself once the hold has passed with no reload", async () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		try {
			const { sent } = await startSession({}, { isIdle: () => true });
			fakeClock();
			fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });
			await vi.waitFor(() => expect(sent).toHaveLength(1));

			await vi.advanceTimersByTimeAsync(HOLD_FOR_TURN_MS + HOLD_FOR_RELOAD_MS);

			expect(sent, "what the session was handed").toHaveLength(2);
			expect(sent[1]?.options).toEqual({ triggerTurn: true });
			expect(sent[1]?.message).toMatchObject({ customType: NOTED });
			expect(slot.turnOwed, "the turn it started").toBeUndefined();
		} finally {
			slot.awaitingTurn = undefined;
			slot.turnOwed = undefined;
		}
	});

	it("starts nothing from a session whose context went stale, leaving the turn to the landing", async () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		let stale = false;
		try {
			const { sent } = await startSession(
				{},
				{
					isIdle: () => {
						if (stale) throw new Error("this context is stale");
						return true;
					},
				},
			);
			fakeClock();
			fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });
			await vi.waitFor(() => expect(sent).toHaveLength(1));

			stale = true;
			await vi.advanceTimersByTimeAsync(HOLD_FOR_TURN_MS + HOLD_FOR_RELOAD_MS);

			expect(sent, "what the session was handed").toHaveLength(1);
			expect(slot).toMatchObject({ turnOwed: true });
		} finally {
			slot.awaitingTurn = undefined;
			slot.turnOwed = undefined;
		}
	});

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
