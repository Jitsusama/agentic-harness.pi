/**
 * The hold a compaction workflow keeps on a still moment something
 * took: one wait at a time, ended by a return, by its own end, or by
 * the runtime's.
 */

import {
	createEventBus,
	type EventBus,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerStillMoments } from "../../../extensions/compaction-workflow/still.ts";
import { ASKED_ENTRY } from "../../../lib/compaction/resume.ts";
import {
	isStillMoment,
	STILL_HELD_MS,
	STILL_MOMENT,
	STILL_RETURNED,
} from "../../../lib/internal/session/still.ts";

const at = (ms: number) => new Date(ms).toISOString();

/** A log whose last compaction stopped a run going on, just now. */
const owing = (now = Date.now()) => [
	{
		type: "custom",
		customType: ASKED_ENTRY,
		timestamp: at(now - 300),
		data: { at: now - 300, resume: true },
	},
	{
		type: "message",
		timestamp: at(now - 200),
		message: { role: "assistant", stopReason: "aborted", content: [] },
	},
	{ type: "compaction", timestamp: at(now - 100) },
];

let bus: EventBus;
let resumed: string[];

/** The hold on `bus`, where a listener takes every moment said. */
function holding() {
	bus.on(STILL_MOMENT, (data) => {
		if (isStillMoment(data)) data.taken = "a rollover";
	});
	const pi = { events: bus };
	const moments = registerStillMoments(pi as unknown as ExtensionAPI, (by) =>
		resumed.push(by),
	);
	const ctx = {
		hasPendingMessages: () => false,
		sessionManager: {
			getSessionId: () => "s1",
			getBranch: () => owing(),
		},
	} as unknown as ExtensionContext;
	return { moments, ctx };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
	bus = createEventBus();
	resumed = [];
});

afterEach(() => {
	vi.useRealTimers();
});

describe("a still moment something took", () => {
	it("taken again after a return, is waited on in full", async () => {
		const { moments, ctx } = holding();
		moments.offer(ctx);
		await vi.advanceTimersByTimeAsync(STILL_HELD_MS / 2);
		bus.emit(STILL_RETURNED, { session: "s1" });
		moments.offer(ctx);

		await vi.advanceTimersByTimeAsync(STILL_HELD_MS / 2);
		expect(resumed, "the first wait's end is not the second's").toEqual([
			"asker",
		]);
		await vi.advanceTimersByTimeAsync(STILL_HELD_MS / 2);

		expect(resumed).toEqual(["asker", "unreturned"]);
	});

	it("is let go at shutdown: the wait's end sends nothing", async () => {
		const { moments, ctx } = holding();
		moments.offer(ctx);
		moments.stop();

		await vi.advanceTimersByTimeAsync(STILL_HELD_MS);

		expect(resumed).toEqual([]);
	});

	it("is not heard back after shutdown", () => {
		const { moments, ctx } = holding();
		moments.offer(ctx);
		moments.stop();

		bus.emit(STILL_RETURNED, { session: "s1" });

		expect(resumed).toEqual([]);
	});
});
