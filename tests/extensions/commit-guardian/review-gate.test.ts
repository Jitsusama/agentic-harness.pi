import { afterEach, describe, expect, it, vi } from "vitest";
import { createCommitGuardian } from "../../../extensions/commit-guardian/review.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import {
	provideVerificationCheck,
	type VerificationScope,
} from "../../../lib/internal/verification/signal.ts";
import { fakePi } from "../../support/fake-pi.ts";

/** A verification check that finds `problems`, keeping each scope asked. */
function failingWith(problems: string[]): VerificationScope[] {
	const asked: VerificationScope[] = [];
	provideVerificationCheck(async (scope) => {
		asked.push(scope);
		return { problems };
	});
	return asked;
}

// Derive the context type from the factory, so it stays whatever the
// guardian's review step is handed.
type Guardian = ReturnType<typeof createCommitGuardian>;
type Ctx = Parameters<NonNullable<Guardian["review"]>>[1];

function fakeCtx(hasUI: boolean): Ctx {
	return {
		hasUI,
		sessionManager: { getEntries: () => [] },
	} as unknown as Ctx;
}

async function review(
	message: string,
	ctx: Ctx,
	mode: "redirect" | "block" = "block",
) {
	const guardian = createCommitGuardian(fakePi());
	if (!guardian.review) throw new Error("guardian has no review step");
	return guardian.review({ message, isAmend: false }, ctx, mode);
}

afterEach(() => {
	vi.useRealTimers();
	resetUnanswered();
	provideVerificationCheck(undefined);
	restoreSessionModes({});
	setGuardReportSink(undefined);
	forgetRedirects();
});

describe("commit guardian review gate", () => {
	it("blocks with the problems when verification is failing, even headless, and never sends the agent to the person", async () => {
		// Asking Joel to clear a guard by slash command once stopped him
		// in the middle of a publish; the way on is the guard mode's to say.
		failingWith(["/repo/a.ts:3:1 Cannot find name 'x'."]);

		const result = await review("feat: x\n\nbody", fakeCtx(false));

		expect(result).toMatchObject({ block: true });
		const reason = (result as { reason: string }).reason;
		expect(reason).toContain("- /repo/a.ts:3:1 Cannot find name 'x'.");
		expect(reason).not.toMatch(/ask the user|\/guards/);
	});

	it("asks about the tree the commit lands in", async () => {
		const asked: VerificationScope[] = [];
		provideVerificationCheck(async (scope) => {
			asked.push(scope);
			return undefined;
		});
		const guardian = createCommitGuardian(fakePi());
		const parsed = guardian.parse(
			"cd /work/tree && git commit -m 'fix: x' -m 'Because.'",
		);
		if (!parsed) throw new Error("not parsed");

		const result = await guardian.review(parsed, fakeCtx(false), "redirect");

		expect(result).toBeUndefined();
		expect(asked.map((s) => s.dir)).toEqual(["/work/tree"]);
	});

	it("does not ask at all while its guard is off", async () => {
		const asked = failingWith(["/repo/a.ts:1:0 broken"]);
		setSessionMode("commit-verification", "off");

		const result = await review("feat: x\n\nbody", fakeCtx(false), "redirect");

		expect(result).toBeUndefined();
		expect(asked).toEqual([]);
	});

	it("lets a failing verification through when the same commit comes back unchanged", async () => {
		// The errors it names are sometimes stale. The agent has heard them;
		// making the same commit again is it saying so, and the person sees.
		declareGuards(GUARDS.commitVerification);
		failingWith(["/repo/a.ts:1:0 broken"]);
		const seen: GuardReport[] = [];
		setGuardReportSink((r) => seen.push(r));
		const message = "docs: clarify setup\n\nThis explains the steps.";

		const first = await review(message, fakeCtx(false));
		const again = await review(message, fakeCtx(false));

		expect(first).toMatchObject({ block: true });
		expect((first as { reason: string }).reason).toMatch(/same call again/);
		expect(again).toBeUndefined();
		expect(
			seen.filter((r) => r.guard === "commit-verification").map((r) => r.kind),
		).toEqual(["refused", "overridden"]);
	});

	it("reports the message and its marks outside block", async () => {
		const seen: GuardReport[] = [];
		setGuardReportSink((r) => seen.push(r));

		const result = await review(
			"docs: clarify setup\n\nThis explains the steps.",
			fakeCtx(true),
			"redirect",
		);

		expect(result).toBeUndefined();
		expect(seen).toHaveLength(1);
		expect(seen[0]).toMatchObject({ guard: "commit", kind: "shown" });
		expect(seen[0]?.body).toContain("docs: clarify setup");
		expect(seen[0]?.notes).toContain("\u2713 conventional");
	});

	it("blocks a prose violation before the review panel", async () => {
		const result = await review(
			"feat: x\n\nthis body uses an emdash \u2014 which prose bans",
			fakeCtx(true),
		);

		expect(result).toMatchObject({ block: true });
	});

	it("makes no commit when nobody answers its panel in ten minutes, and says why", async () => {
		vi.useFakeTimers();
		declareGuards(GUARDS.commit);
		setSessionMode(GUARDS.commit.name, "block");
		const nobody = {
			...fakeCtx(true),
			ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
		} as unknown as Ctx;

		const reviewing = review(
			"docs: clarify setup\n\nThis explains the steps.",
			nobody,
		);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		const result = await reviewing;
		expect(result).toMatchObject({ block: true });
		expect((result as { reason: string }).reason).toContain(
			"nobody answered its panel in ten minutes",
		);
	});

	it("allows a clean commit headlessly without stalling", async () => {
		const result = await review(
			"docs: clarify setup\n\nThis explains the steps.",
			fakeCtx(false),
		);

		expect(result).toBeUndefined();
	});
});
