/**
 * An amend as the commit guardian shows it. Since 8 December an amend
 * is no longer refused, so what the person reads of one is this report
 * alone: it says the commit amends the one before, and it says so of an
 * amend that carries no message too, which once reached no review.
 */

import { afterEach, describe, expect, it } from "vitest";
import { createCommitGuardian } from "../../../extensions/commit-guardian/review.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import { restoreSessionModes } from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Guardian = ReturnType<typeof createCommitGuardian>;
type Ctx = Parameters<NonNullable<Guardian["review"]>>[1];

const ctx = {
	hasUI: true,
	cwd: "/nowhere",
	sessionManager: { getEntries: () => [] },
} as unknown as Ctx;

/** What the guardian reports of `command`, read as it reads a call. */
async function shown(command: string): Promise<GuardReport[]> {
	const seen: GuardReport[] = [];
	setGuardReportSink((report) => seen.push(report));
	const guardian = createCommitGuardian(fakePi());
	const parsed = guardian.parse(command, ctx);
	if (parsed === null) return seen;
	await guardian.review?.(parsed, ctx, "redirect");
	return seen;
}

afterEach(() => {
	restoreSessionModes({});
	setGuardReportSink(undefined);
	forgetRedirects();
});

describe("an amend in the commit guardian", () => {
	it("is shown as an amend, with its new message", async () => {
		const seen = await shown('git commit --amend -m "docs: clarify setup"');

		expect(seen).toMatchObject([
			{ guard: "commit", kind: "shown", title: "Amend Commit" },
		]);
		expect(seen[0]?.body).toContain("docs: clarify setup");
		expect(seen[0]?.body).toMatch(/Amends the previous commit\.$/);
	});

	it("is shown though it carries no message, saying the old one is kept", async () => {
		const seen = await shown("git commit --amend --no-edit");

		expect(seen).toMatchObject([
			{
				guard: "commit",
				kind: "shown",
				title: "Amend Commit",
				body: "Amends the previous commit, keeping its message.",
				notes: [],
			},
		]);
	});

	it("says nothing of amending for a plain commit", async () => {
		const seen = await shown('git commit -m "docs: clarify setup"');

		expect(seen).toMatchObject([{ kind: "shown", title: "Commit" }]);
		expect(seen[0]?.body).not.toContain("Amends");
	});

	it("leaves a commit with no message it can read to git, as before", async () => {
		expect(await shown("git commit")).toEqual([]);
	});
});
