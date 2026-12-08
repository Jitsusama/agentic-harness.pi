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
	it("blocks with the problems when verification is failing and its guard is set to block, even headless, and never sends the agent to the person", async () => {
		// Asking Joel to clear a guard by slash command once stopped him
		// in the middle of a publish; the way on is the guard mode's to say.
		failingWith(["/repo/a.ts:3:1 Cannot find name 'x'."]);
		setSessionMode("commit-verification", "block");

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

	// The commit was refused once and went through when sent again
	// unchanged. On 7 December the person said a guard may not hold
	// their work for a second word, and "commit what we have" is work
	// they ask for. So it is made, and its result names the errors.
	it("makes a commit the first time while verification is failing, and has its result name the errors", async () => {
		declareGuards(GUARDS.commitVerification);
		failingWith(["/repo/a.ts:1:0 broken"]);
		const seen: GuardReport[] = [];
		setGuardReportSink((r) => seen.push(r));
		const guardian = createCommitGuardian(fakePi());
		const parsed = {
			message: "docs: clarify setup\n\nThis explains the steps.",
			isAmend: false,
		};

		const result = await guardian.review(parsed, fakeCtx(false), "redirect");
		const said = guardian.said?.(parsed);

		expect(result, "the commit goes").toBeUndefined();
		expect(said).toBe(
			[
				"Verification finds errors in the trees this session changed, checked just before this commit ran:",
				"- /repo/a.ts:1:0 broken",
				"The command was not held for them. Fix them, in a commit after this one if it was made, or say they are known.",
			].join("\n"),
		);
		expect(
			seen.filter((r) => r.guard === "commit-verification").map((r) => r.kind),
		).toEqual(["said"]);
		expect(guardian.said?.(parsed), "said once").toBeUndefined();
	});

	it("names ten of the errors and counts the rest, so the line stays short", async () => {
		declareGuards(GUARDS.commitVerification);
		failingWith(
			Array.from({ length: 12 }, (_, n) => `/repo/a.ts:${n + 1}:0 broken`),
		);
		const guardian = createCommitGuardian(fakePi());
		const parsed = { message: "docs: clarify setup", isAmend: false };

		await guardian.review(parsed, fakeCtx(false), "redirect");
		const lines = guardian.said?.(parsed)?.split("\n") ?? [];

		expect(lines).toHaveLength(13);
		expect(lines[10]).toBe("- /repo/a.ts:10:0 broken");
		expect(lines[11]).toBe("- and 2 more");
	});

	it("says nothing of errors in a commit a later check refuses", async () => {
		declareGuards(GUARDS.commitVerification);
		failingWith(["/repo/a.ts:1:0 broken"]);
		const seen: GuardReport[] = [];
		setGuardReportSink((r) => seen.push(r));

		const result = await review(
			"feat: x\n\nthis body uses an emdash \u2014 which prose bans",
			fakeCtx(false),
			"redirect",
		);

		expect(result).toMatchObject({ block: true });
		expect(
			seen.filter((r) => r.guard === "commit-verification"),
			"not reported as a commit that was made",
		).toEqual([]);
	});

	it("has nothing to say of a commit from a tree that passes", async () => {
		declareGuards(GUARDS.commitVerification);
		provideVerificationCheck(async () => undefined);
		const guardian = createCommitGuardian(fakePi());
		const parsed = { message: "docs: x\n\nThis explains.", isAmend: false };

		await guardian.review(parsed, fakeCtx(false), "redirect");

		expect(guardian.said?.(parsed)).toBeUndefined();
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
