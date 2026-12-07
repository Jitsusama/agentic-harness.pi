/**
 * Deciding many findings in one call. A cell that had cured some 250
 * findings marked each with a call of its own, three minutes apiece
 * (7 December): one call now takes a list, each entry with its own
 * verdict and words, and a finding already fixed is queued and
 * recorded against its commit in the same step.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	decisionDir,
	findingDir,
	fixDir,
} from "../../../extensions/review-integration/engine.ts";
import { decideFinding } from "../../../extensions/review-integration/tools/draft-decide.ts";
import {
	type BoundTarget,
	type ChangeRef,
	createDecisionLedger,
	createFindingStore,
	createFixQueue,
	type ReviewDraft,
} from "../../../lib/core/review/index.ts";

let number = 300;
let change: ChangeRef;
let bound: BoundTarget;
/** What was promoted into the draft, in order. */
let promoted: string[];
let draft: ReviewDraft;

/** Raise `subjects` as findings on the change, numbered from 1. */
async function raised(...subjects: string[]): Promise<void> {
	await createFindingStore(findingDir()).record(
		change,
		subjects.map((subject) => ({
			anchor: { subject: "change" as const },
			label: "issue" as const,
			subject,
			discussion: `Why ${subject} matters.`,
			origin: { kind: "hand" as const },
		})),
	);
}

/** Decide as the tool does, with what a call may pass. */
const decide = (params: Record<string, unknown>) =>
	decideFinding(bound, draft, params as Parameters<typeof decideFinding>[2]);

const said = (answer: Awaited<ReturnType<typeof decideFinding>>): string =>
	answer.content.map((part) => ("text" in part ? part.text : "")).join("\n");

const decisions = async () =>
	(await createDecisionLedger(decisionDir()).list(change)).map(
		({ findingId, verdict, note }) => ({ findingId, verdict, note }),
	);

const fixes = async () =>
	(await createFixQueue(fixDir()).list(change)).map(
		({ findingId, outcome }) => ({ findingId, outcome }),
	);

beforeEach(() => {
	// A change of its own each case: the stores outlive a case.
	number += 1;
	change = {
		provider: "github",
		repo: { key: "github:acme/widget" },
		id: String(number),
		label: `acme/widget#${number}`,
	};
	bound = {
		repo: change.repo,
		target: { kind: "change", change },
		provider: { id: "github" },
	} as unknown as BoundTarget;
	promoted = [];
	draft = {
		id: "draft-1",
		addFinding: async ({ body }: { body: string }) => {
			promoted.push(body);
			return String(promoted.length);
		},
	} as unknown as ReviewDraft;
});

afterEach(() => {
	promoted = [];
});

describe("review_draft decide with a list of findings", () => {
	it("settles each as its entry says, in one call, and says a line for each", async () => {
		await raised("the lock is held too long", "a typo", "the retry never ends");

		const answer = await decide({
			findings: [
				{ finding: 1, settle: "fix", body: "narrow it" },
				{ finding: 2, settle: "dismiss", body: "already gone" },
				{ finding: 3, settle: "promote" },
			],
		});

		expect(await decisions()).toEqual([
			{ findingId: 1, verdict: "fix", note: "narrow it" },
			{ findingId: 2, verdict: "dismiss", note: "already gone" },
			{ findingId: 3, verdict: "promote", note: undefined },
		]);
		expect(promoted).toEqual([
			"the retry never ends\n\nWhy the retry never ends matters.",
		]);
		expect(said(answer).split("\n")).toEqual([
			`Decided 3 findings on ${change.label}: 1 queued to fix, 1 dismissed, 1 promoted.`,
			"   F1 queued to fix: the lock is held too long",
			"   F2 dismissed: a typo",
			"   F3 promoted into draft draft-1 as #1: the retry never ends",
			"   1 waiting to fix. review_draft fix-next takes the first.",
		]);
		expect(answer.details).toMatchObject({ ok: true, decided: 3, refused: 0 });
	});

	it("queues a finding already fixed and records its commit in the same step", async () => {
		await raised("the lock is held too long", "the retry never ends");

		const answer = await decide({
			findings: [
				{ finding: 1, settle: "fix", commit: "abc1234" },
				{ finding: 2, settle: "fix", commit: "def5678", body: "capped at 5" },
			],
		});

		expect(await fixes()).toEqual([
			{ findingId: 1, outcome: { kind: "committed", commit: "abc1234" } },
			{ findingId: 2, outcome: { kind: "committed", commit: "def5678" } },
		]);
		expect(said(answer).split("\n")).toEqual([
			`Decided 2 findings on ${change.label}: 2 fixed.`,
			"   F1 fixed in abc1234: the lock is held too long",
			"   F2 fixed in def5678: the retry never ends",
		]);
	});

	it("records the commit of a finding queued earlier and still waiting", async () => {
		await raised("the lock is held too long");
		await decide({ finding: 1, settle: "fix" });

		await decide({
			findings: [{ finding: 1, settle: "fix", commit: "abc1234" }],
		});

		expect(await fixes()).toEqual([
			{ findingId: 1, outcome: { kind: "committed", commit: "abc1234" } },
		]);
	});

	it("settles the rest where one entry can't be, saying why on its line", async () => {
		await raised("the lock is held too long", "a typo");

		const answer = await decide({
			findings: [
				{ finding: 9, settle: "dismiss" },
				{ finding: 2, settle: "dismiss" },
				{ finding: 1, settle: "dismiss", commit: "abc1234" },
			],
		});

		expect(await decisions()).toEqual([
			{ findingId: 2, verdict: "dismiss", note: undefined },
		]);
		expect(said(answer).split("\n")).toEqual([
			`Decided 1 finding on ${change.label}: 1 dismissed. 2 were not decided.`,
			`   F9 not decided: there is no F9 on ${change.label}`,
			"   F2 dismissed: a typo",
			"   F1 not decided: a commit goes only with fix, which records the finding as fixed in it",
		]);
		expect(answer.details).toMatchObject({ ok: true, decided: 1, refused: 2 });
	});

	it("refuses a list none of whose findings could be decided", async () => {
		await raised("a typo");

		const answer = await decide({
			findings: [{ finding: 7, settle: "dismiss" }],
		});

		expect(answer.details, "a refusal").toHaveProperty("error");
		expect(said(answer)).toContain(`there is no F7 on ${change.label}`);
	});

	it("refuses a list beside a single finding, deciding nothing", async () => {
		await raised("a typo");

		const answer = await decide({
			finding: 1,
			settle: "dismiss",
			findings: [{ finding: 1, settle: "dismiss" }],
		});

		expect(answer.details, "a refusal").toHaveProperty("error");
		expect(await decisions()).toEqual([]);
	});

	it("refuses an empty list, and one past what a call decides", async () => {
		await raised("a typo");
		const many = Array.from({ length: 301 }, () => ({
			finding: 1,
			settle: "dismiss",
		}));

		const none = await decide({ findings: [] });
		const over = await decide({ findings: many });
		const most = await decide({ findings: many.slice(1) });

		expect(none.details, "an empty list").toHaveProperty("error");
		expect(said(none)).toContain("is empty");
		expect(over.details, "301 entries").toHaveProperty("error");
		expect(said(over)).toContain("at most 300");
		expect(most.details, "300 entries").toMatchObject({ decided: 1 });
	});

	it("leaves a finding whose fix was recorded as it stands, and says how", async () => {
		await raised("the lock is held too long", "a typo");
		await decide({ finding: 1, settle: "fix", commit: "abc1234" });
		await decide({ finding: 2, settle: "fix" });

		const answer = await decide({
			findings: [
				{ finding: 1, settle: "fix", commit: "def5678" },
				{ finding: 2, settle: "fix" },
				{ finding: 2, settle: "fix", commit: " " },
			],
		});

		expect(said(answer).split("\n")).toEqual([
			`⊘ None of the 3 findings named could be decided on ${change.label}:`,
			"   F1 not decided: it was already recorded as committed",
			"   F2 not decided: it is already queued to fix; name its commit to record it fixed",
			"   F2 not decided: it is named earlier in this list",
		]);
		expect(await fixes()).toEqual([
			{ findingId: 1, outcome: { kind: "committed", commit: "abc1234" } },
			{ findingId: 2, outcome: undefined },
		]);
	});

	it("refuses a commit of blanks alone", async () => {
		await raised("a typo");

		const answer = await decide({ finding: 1, settle: "fix", commit: " " });

		expect(said(answer)).toBe(
			"⊘ F1 was not decided: the commit it names is empty.",
		);
		expect(await fixes()).toEqual([]);
	});

	it("decides a finding named twice once, by its first entry", async () => {
		await raised("a typo");

		const answer = await decide({
			findings: [
				{ finding: 1, settle: "dismiss", body: "first" },
				{ finding: 1, settle: "promote" },
			],
		});

		expect(await decisions()).toEqual([
			{ findingId: 1, verdict: "dismiss", note: "first" },
		]);
		expect(said(answer)).toContain(
			"   F1 not decided: it is named earlier in this list",
		);
	});
});

describe("review_draft decide with one finding", () => {
	it("answers as it did", async () => {
		await raised("a typo");

		const answer = await decide({
			finding: 1,
			settle: "dismiss",
		});

		expect(said(answer)).toContain("F1 dismissed, and left out of the draft.");
		expect(answer.details).toMatchObject({
			ok: true,
			finding: 1,
			settled: "dismiss",
		});
	});

	it("records a fix's commit with it", async () => {
		await raised("the lock is held too long");

		const answer = await decide({
			finding: 1,
			settle: "fix",
			commit: "abc1234",
		});

		expect(await fixes()).toEqual([
			{ findingId: 1, outcome: { kind: "committed", commit: "abc1234" } },
		]);
		expect(said(answer)).toContain("F1 fixed in abc1234");
	});
});
