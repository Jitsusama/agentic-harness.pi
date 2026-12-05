/**
 * What the review tool hands a round's start of the place its ask took:
 * the place itself, whom it is owed to, and how the start tells a late
 * promise and another round whose process ended (F113 of #2510's third
 * round: nothing reached this at the tool, so deleting it passed).
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { placeForWait } from "../../../../extensions/review-integration/tools/ask-place.ts";
import type {
	FailedStart,
	HeldPlace,
	Owed,
} from "../../../../lib/core/review/ask/start-spacing.ts";
import {
	type LineNotice,
	onLineNotice,
} from "../../../../lib/internal/session/line-notice.ts";

const held: HeldPlace = {
	id: "9347c5d7-19c7-4bb8-a4e9-b3414711dbfe",
	askedAt: "2026-12-01T01:59:29.291Z",
};
const owed: Owed = {
	asker: "CGFUHT",
	question: "cd3d8017",
	promisedBy: "2026-12-01T02:10:00.000Z",
};
const round = { by: "A2VLJN", change: "o/r#7", kind: "council", held, owed };

/** A bus, and every start-line notice said on it. */
function hearing(): {
	bus: ReturnType<typeof createEventBus>;
	heard: LineNotice[];
} {
	const bus = createEventBus();
	const heard: LineNotice[] = [];
	onLineNotice(bus, (notice) => heard.push(notice));
	return { bus, heard };
}

describe("the place a round's start is handed", () => {
	it("is the place its ask took, owed to whom the ask named", () => {
		const { bus } = hearing();

		const place = placeForWait(round, bus);

		expect(place.held).toEqual(held);
		expect(place.owed).toEqual(owed);
	});

	it("tells the asker its start comes past its promise, answering its question", async () => {
		const { bus, heard } = hearing();

		await placeForWait(round, bus).onLate?.(owed);

		expect(heard).toEqual([
			expect.objectContaining({
				asker: "CGFUHT",
				question: "cd3d8017",
				text: expect.stringMatching(
					/on o\/r#7 starts now, past .*, the time it was promised by\.$/,
				),
			}),
		]);
	});

	it("tells another round's asker that its process ended before it started", async () => {
		const { bus, heard } = hearing();
		const ended: FailedStart = {
			id: "2e64af00-bed5-4a3f-ad8f-db8e78c26216",
			by: "RTOIMQ",
			change: "o/r#9",
			askedAt: "2026-12-01T01:58:00.000Z",
			failedAt: "2026-12-01T02:01:00.000Z",
			said: "its session's process ended before it started",
			owed: { asker: "5UTLKM", question: "f3b2da68" },
		};

		await placeForWait(round, bus).onEnded?.(ended);

		expect(heard).toEqual([
			expect.objectContaining({
				asker: "5UTLKM",
				question: "f3b2da68",
				text: expect.stringContaining(
					"on o/r#9 failed before it opened: its session's process ended",
				),
			}),
		]);
	});

	it("tells nobody of an ended round owed to no one", async () => {
		const { bus, heard } = hearing();
		const ended: FailedStart = {
			id: "2e64af00-bed5-4a3f-ad8f-db8e78c26216",
			by: "RTOIMQ",
			change: "o/r#9",
			askedAt: "2026-12-01T01:58:00.000Z",
			failedAt: "2026-12-01T02:01:00.000Z",
			said: "its session's process ended before it started",
		};

		await placeForWait(round, bus).onEnded?.(ended);

		expect(heard).toEqual([]);
	});
});
