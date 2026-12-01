/**
 * Asking one reviewer of a round again: what its answer replaces, how it
 * settles a round left unfinished, and when a retry is refused for a
 * change that moved on.
 */

import { describe, expect, it } from "vitest";
import type {
	AskRun,
	ParticipantIdentity,
} from "../../../../lib/core/review/index.ts";
import {
	retryHeadMoved,
	runSummary,
	substituteOutcome,
} from "../../../../lib/core/review/index.ts";

const hawk: ParticipantIdentity = {
	id: "hawk",
	role: "reviewer",
	model: "opus",
};
const owl: ParticipantIdentity = {
	id: "owl",
	role: "reviewer",
	model: "sonnet",
};
function run(over: Partial<AskRun> = {}): AskRun {
	return {
		id: "council-20260730-000001",
		round: "council",
		startedAt: "2026-07-30T00:00:00.000Z",
		participants: [hawk, owl],
		outcomes: [
			{ participantId: "hawk", findingIds: [1, 2] },
			{ participantId: "owl", findingIds: [3] },
		],
		...over,
	};
}

describe("substituting one outcome", () => {
	it("replaces that participant's outcome and leaves the rest", () => {
		const next = substituteOutcome(
			run(),
			{ participantId: "owl", findingIds: [7, 8] },
			{},
		);

		expect(next.outcomes).toEqual([
			{ participantId: "hawk", findingIds: [1, 2] },
			{ participantId: "owl", findingIds: [7, 8] },
		]);
	});

	it("keeps the outcome where it was, so the roster order holds", () => {
		// A retry that moved a reviewer to the end would reorder every
		// report of the run for no reason a reader could see.
		const next = substituteOutcome(
			run(),
			{ participantId: "hawk", findingIds: [9] },
			{},
		);

		expect(next.outcomes.map((o) => o.participantId)).toEqual(["hawk", "owl"]);
	});

	it("clears a failure when the retry succeeds", () => {
		const failed = run({
			outcomes: [
				{ participantId: "hawk", findingIds: [] },
				{ participantId: "owl", findingIds: [], failure: "timed out" },
			],
		});

		const next = substituteOutcome(
			failed,
			{ participantId: "owl", findingIds: [5] },
			{},
		);

		expect(next.outcomes[1]).toEqual({
			participantId: "owl",
			findingIds: [5],
		});
		expect(runSummary(next).failed).toBe(0);
	});

	it("leaves the original untouched", () => {
		// A run is a record of what happened. Editing one in place
		// would rewrite history that something else may already hold.
		const before = run();
		substituteOutcome(before, { participantId: "owl", findingIds: [7] }, {});

		expect(before.outcomes[1]).toEqual({
			participantId: "owl",
			findingIds: [3],
		});
	});

	it("adds an outcome for someone asked who had none", () => {
		const partial = run({
			outcomes: [{ participantId: "hawk", findingIds: [1] }],
		});

		const next = substituteOutcome(
			partial,
			{ participantId: "owl", findingIds: [4] },
			{},
		);

		expect(next.outcomes).toHaveLength(2);
		expect(runSummary(next)).toEqual({
			asked: 2,
			answered: 2,
			failed: 0,
			pending: 0,
			findings: 2,
		});
	});

	// Y2YBTS, 22 November: a round stopped after a reload and then retried
	// stayed closed, so merge-net's gate passed over the answer.
	// A stopped round holds no outcomes, as stopRound writes it, so one
	// retry of several must not stand as the council at its head.
	it("counts a stopped round once retries have answered every reviewer", () => {
		const closed = run({ closed: true, open: true, outcomes: [] });

		const one = substituteOutcome(
			closed,
			{ participantId: "hawk", findingIds: [1] },
			{},
		);
		const both = substituteOutcome(
			one,
			{ participantId: "owl", findingIds: [4] },
			{},
		);
		const failedAgain = substituteOutcome(
			one,
			{ participantId: "owl", findingIds: [], failure: "timed out" },
			{},
		);

		expect(one.closed, "one reviewer of two answered").toBe(true);
		expect(both.closed, "every reviewer answered").toBeUndefined();
		expect(both.open, "and it is not left open").toBeUndefined();
		expect(failedAgain.closed, "the last retry failed again").toBe(true);

		// The same outcomes the other way round: a failed retry first, then
		// one that answers, still leaves a reviewer failed.
		const failedFirst = substituteOutcome(
			closed,
			{ participantId: "owl", findingIds: [], failure: "timed out" },
			{},
		);
		const thenAnswered = substituteOutcome(
			failedFirst,
			{ participantId: "hawk", findingIds: [1] },
			{},
		);
		expect(thenAnswered.closed, "a failure retried earlier").toBe(true);
		expect(
			substituteOutcome(
				thenAnswered,
				{ participantId: "owl", findingIds: [4] },
				{},
			).closed,
			"the failed one retried until it answered",
		).toBeUndefined();
	});

	it("refuses to invent a participant nobody asked", () => {
		// Substituting an outcome for someone outside the roster would
		// make the run claim it asked somebody it never did.
		expect(() =>
			substituteOutcome(run(), { participantId: "wren", findingIds: [1] }, {}),
		).toThrow(/wren/);
	});
});

describe("retrying into a round the change has moved past", () => {
	// A retry reads the change as it stands and substitutes into a round
	// whose ledger names what its reviewers read. On core.nix#7308 the
	// change moved between the two, and the round went on claiming its
	// reviewers read a commit the retried one never saw.
	const A = "a".repeat(40);
	const B = "b".repeat(40);

	it("refuses a round witnessed at another head, naming both", () => {
		const refusal = retryHeadMoved(run({ witness: A }), B);

		expect(refusal).toContain(`moved from ${A} to ${B}`);
		expect(refusal).toContain("council-20260730-000001");
		expect(refusal).toContain("fresh council");
	});

	it("lets a round witnessed at the head it is at now retry", () => {
		expect(retryHeadMoved(run({ witness: A }), A)).toBeUndefined();
	});

	it("lets a stack round retry while the head is one it read", () => {
		expect(retryHeadMoved(run({ witnesses: [A, B] }), B)).toBeUndefined();
	});

	it("refuses a stack round none of whose reads is the head", () => {
		const C = "c".repeat(40);

		expect(retryHeadMoved(run({ witnesses: [A, B] }), C)).toContain(
			`moved from ${A}, ${B} to ${C}`,
		);
	});

	it("reads a round's own head past witnesses that aren't a list", () => {
		// As a hand or an older writer may leave it on disk.
		const torn = {
			witness: A,
			witnesses: { torn: true } as unknown as string[],
		};

		expect(retryHeadMoved(run(torn), B)).toContain(`moved from ${A} to ${B}`);
	});

	it("lets a round that recorded no read retry, claiming nothing", () => {
		expect(retryHeadMoved(run(), B)).toBeUndefined();
	});

	it("lets a retry whose head could not be told go on", () => {
		expect(retryHeadMoved(run({ witness: A }), undefined)).toBeUndefined();
	});
});
