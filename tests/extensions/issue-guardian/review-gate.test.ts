import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createIssueGuardian } from "../../../extensions/issue-guardian/review.ts";
import { fakePi } from "../../support/fake-pi.ts";

// Derive the context type from the factory, so it stays whatever the
// guardian's review step is handed.
type Guardian = ReturnType<typeof createIssueGuardian>;
type Ctx = Parameters<NonNullable<Guardian["review"]>>[1];

function fakeCtx(hasUI: boolean): Ctx {
	return {
		hasUI,
		sessionManager: { getEntries: () => [] },
	} as unknown as Ctx;
}

const VALID_BODY = [
	"### 🌐 Situation",
	"The thing is broken.",
	"",
	"### 🎯 Outcome",
	"The thing works.",
	"",
	"### ✅ Acceptance",
	"The test passes.",
].join("\n");

async function review(title: string, body: string, ctx: Ctx) {
	const guardian = createIssueGuardian(fakePi());
	if (!guardian.review) throw new Error("guardian has no review step");
	return guardian.review(
		{ action: "create", title, body, issueNumber: null },
		ctx,
	);
}

describe("issue guardian parse", () => {
	it("reads a body the command names by path, so the gates see it", () => {
		const cwd = mkdtempSync(join(tmpdir(), "issue-body-"));
		writeFileSync(join(cwd, "body.md"), `${VALID_BODY}\n`);

		const parsed = createIssueGuardian(fakePi()).parse(
			'gh issue create --title "Add Rate Limiting" --body-file body.md',
			{
				cwd,
				sessionManager: { getSessionId: () => "a-session" },
			} as unknown as Ctx,
		);

		expect(parsed?.body).toBe(VALID_BODY);
	});
});

describe("issue guardian review gate", () => {
	it("blocks a body missing the sanctioned sections", async () => {
		const result = await review(
			"Add Rate Limiting to Prevent API Abuse",
			"just plain text with no headings",
			fakeCtx(true),
		);

		expect(result).toMatchObject({ block: true });
	});

	it("blocks a prose violation once the sections pass", async () => {
		const result = await review(
			"Add Rate Limiting to Prevent API Abuse",
			VALID_BODY.replace("The thing works.", "The thing works \u2014 mostly."),
			fakeCtx(true),
		);

		expect(result).toMatchObject({ block: true });
	});

	it("allows a well-formed issue headlessly without stalling", async () => {
		const result = await review(
			"Add Rate Limiting to Prevent API Abuse",
			VALID_BODY,
			fakeCtx(false),
		);

		expect(result).toBeUndefined();
	});
});
