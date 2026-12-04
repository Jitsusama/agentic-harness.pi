/**
 * A review gate nobody answers is taken back, and nothing is posted.
 *
 * A remark goes out in the person's name, so its gate waits for them.
 * Left alone it waited without end, and the session behind it stood
 * still (lib/guardian/unanswered.ts says the whole of the cure).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	confirmBatch,
	confirmWrite,
	type GateItem,
} from "../../../../extensions/review-integration/gate.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../../lib/guardian/unanswered.ts";
import {
	goAway,
	heldCalls,
	resetAway,
} from "../../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../../lib/internal/guardian/guards.ts";

/** The guards every caller in the tree names, as a remark's and a merge's. */
const SAY = GUARDS.reviewSay.name;
const OFFER = GUARDS.reviewOffer.name;

let reports: GuardReport[];

/** A ctx whose panel nobody answers. */
const unanswered = {
	hasUI: true,
	ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
} as unknown as ExtensionContext;

/** Items that each carry the plain text of their own panel. */
function items(count: number): GateItem[] {
	return Array.from({ length: count }, (_, at) => ({
		label: "\u21b3",
		plain: `panel ${at + 1}: the body being sent`,
		views: [{ key: "1", label: "Reply", content: () => ["body"] }],
	}));
}

beforeAll(() => declareGuards(GUARDS.reviewSay, GUARDS.reviewOffer));

beforeEach(() => {
	vi.useFakeTimers();
	resetAway();
	resetUnanswered();
	// Switched to block, where each asks before it posts.
	setSessionMode(SAY, "block");
	setSessionMode(OFFER, "block");
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => {
	vi.useRealTimers();
	setGuardReportSink(undefined);
	restoreSessionModes({});
	resetAway();
	resetUnanswered();
});

describe("a review gate nobody answers", () => {
	it.each([1, 3])(
		"sends none of its %i remarks after ten minutes, and says why",
		async (count) => {
			const deciding = confirmBatch(
				unanswered,
				"Post Remarks",
				items(count),
				SAY,
			);
			await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

			const decision = await deciding;
			expect(decision).toMatchObject({
				proceed: false,
				accepted: [],
				rejected: items(count).map((_, at) => at),
			});
			expect(decision.redirect).toContain(
				"the review-say guard asked the person, and nobody answered its panel in ten minutes",
			);
			expect(reports.map((report) => [report.guard, report.kind])).toEqual([
				[SAY, "unanswered"],
			]);
		},
	);

	it("is taken back the same where its caller names no guard, reporting nothing", async () => {
		const deciding = confirmBatch(unanswered, "Post Remarks", items(2));
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await deciding).toMatchObject({ proceed: false, accepted: [] });
		expect(reports).toEqual([]);
	});

	it("still stands a minute before that", async () => {
		// Its turn is stopped at the end, so the panel left standing
		// gives the screen back to the next case's.
		const turn = new AbortController();
		const standing = { ...unanswered, signal: turn.signal };
		let settled = false;
		const deciding = confirmBatch(standing, "Post Remarks", items(2), SAY).then(
			(decision) => {
				settled = true;
				return decision;
			},
		);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS - 60_000);

		expect(settled, "taken back a minute early").toBe(false);
		turn.abort();
		expect(await deciding).toMatchObject({ proceed: false });
	});

	it("is taken back at once when the session goes away, and held for the return", async () => {
		const deciding = confirmBatch(unanswered, "Post Remarks", items(2), SAY);
		// A turn of the queue first, so the panel stands when they go.
		await vi.advanceTimersByTimeAsync(0);
		goAway("finish the plan");

		expect(await deciding).toMatchObject({
			proceed: false,
			accepted: [],
			rejected: [0, 1],
			redirect: expect.stringContaining("Held as #1 (Post Remarks)"),
		});
		expect(heldCalls().map((call) => [call.guard, call.title])).toEqual([
			[SAY, "Post Remarks"],
		]);
	});

	it("makes no single write either", async () => {
		const deciding = confirmWrite(
			unanswered,
			"Merge Change",
			"merge #1",
			OFFER,
		);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await deciding).toEqual({
			approved: false,
			redirect: expect.stringContaining(
				"the review-offer guard asked the person, and nobody answered its panel in ten minutes",
			),
		});
		expect(reports.map((report) => [report.guard, report.kind])).toEqual([
			[OFFER, "unanswered"],
		]);
	});
});
