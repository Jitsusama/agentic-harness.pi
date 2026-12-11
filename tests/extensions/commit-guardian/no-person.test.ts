/**
 * A commit in a session started with no person: refused where a panel
 * would wait on nobody, and gated, not stalled, where there is no
 * screen to wait at, as any headless commit is.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCommitGuardian } from "../../../extensions/commit-guardian/review.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import {
	forgetNoPerson,
	learnNoPerson,
} from "../../../lib/internal/session/no-person.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Guardian = ReturnType<typeof createCommitGuardian>;
type Ctx = Parameters<NonNullable<Guardian["review"]>>[1];

/** What the commit guardian answers a clean commit, with a screen or none. */
async function reviewed(hasUI: boolean) {
	const guardian = createCommitGuardian(fakePi());
	if (!guardian.review) throw new Error("guardian has no review step");
	// The fake implements only what the review step reads.
	const ctx = {
		hasUI,
		sessionManager: { getEntries: () => [] },
	} as unknown as Ctx;
	return guardian.review(
		{
			message: "docs: clarify setup\n\nThis explains the steps.",
			isAmend: false,
		},
		ctx,
		"block",
	);
}

beforeEach(async () => {
	setGuardReportSink(() => undefined);
	declareGuards(GUARDS.commit);
	setSessionMode(GUARDS.commit.name, "block");
	forgetNoPerson();
	await learnNoPerson(
		{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
		async () => true,
	);
});

afterEach(() => {
	forgetNoPerson();
	restoreSessionModes({});
	setGuardReportSink(undefined);
	forgetRedirects();
});

describe("a commit under a blocking guard where there is no person", () => {
	it("goes ahead with no screen, gated and not stalled, as it did", async () => {
		expect(await reviewed(false)).toBeUndefined();
	});

	it("is refused where a panel would wait on nobody", async () => {
		const result = await reviewed(true);

		expect(result).toMatchObject({ block: true });
		expect((result as { reason: string }).reason).toContain(
			"there is no person here",
		);
	});
});
