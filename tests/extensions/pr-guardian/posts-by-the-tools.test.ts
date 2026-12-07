/**
 * A shell gh or dt that posts on a change goes to the review tools,
 * which know whose change it is and whether the person asked; one that
 * only reads goes through.
 *
 * The review tools post in the person's name only on their own change,
 * a listed author's, or a review they asked for. The shell had the same
 * doors beside them and knew none of that. Each case runs through the
 * gate as pi runs it: the quoted data stripped for detection, the
 * fail-closed check, then the reading and the refusal.
 */

import { afterEach, describe, expect, it } from "vitest";
import { postsByTheToolsGuardian } from "../../../extensions/pr-guardian/posts-by-the-tools.ts";
import { registerGuardian } from "../../../lib/guardian/index.ts";
import { restoreSessionModes } from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Verdict = { block?: boolean; reason?: string } | undefined;
type ToolCall = (event: unknown, ctx: unknown) => Promise<Verdict>;

/** The guard as pi runs it, headless. */
function gate(): (command: string) => Promise<Verdict> {
	const pi = fakePi();
	registerGuardian(pi, postsByTheToolsGuardian, {
		declaration: GUARDS.postsByTheTools,
		enforceWithoutUI: true,
	});
	const [handler] = (pi.recorded.handlers.get("tool_call") ?? []) as ToolCall[];
	if (!handler) throw new Error("no tool_call handler registered");
	return (command) =>
		handler(
			{
				type: "tool_call",
				toolCallId: "t1",
				toolName: "bash",
				input: { command },
			},
			{ hasUI: false },
		);
}

afterEach(() => {
	restoreSessionModes({});
	setGuardReportSink(undefined);
});

describe("a shell command that posts on a change", () => {
	const posting: [command: string, move: string, instead: string][] = [
		["gh pr review 12 --approve", "gh pr review", "review_draft"],
		["gh pr review 12 -c -b nice", "gh pr review", "review_draft"],
		["gh pr comment 12 --body hi", "gh pr comment", "review_say comment"],
		["gh pr -R morgan/widgets comment 12 -b hi", "gh pr comment", "review_say"],
		["dt pr review 12 --approve", "dt pr review", "review_draft"],
		["dt pr -R shop/world comment 12 --body hi", "dt pr comment", "review_say"],
		["dt pr --json review 12 --approve", "dt pr review", "review_draft"],
		["dt pr resolve 12 --thread T1", "dt pr resolve", "review_say resolve"],
		[
			"dt pr unresolve 12 --thread T1",
			"dt pr unresolve",
			"review_say unresolve",
		],
		["timeout 60 gh pr review 12 --approve", "gh pr review", "review_draft"],
		[
			"env WGH_REPO=shop/world dt pr comment 1 -b x",
			"dt pr comment",
			"review_say",
		],
		["/usr/bin/gh pr review 1 --approve", "gh pr review", "review_draft"],
		["gh pr review 12 --approve # as asked", "gh pr review", "review_draft"],
		[
			"gh api repos/morgan/widgets/pulls/12/reviews --method POST --input review.json",
			"gh api to repos/morgan/widgets/pulls/12/reviews",
			"review_draft",
		],
		[
			"gh api -X POST repos/morgan/widgets/issues/12/comments -f body=hi",
			"gh api to repos/morgan/widgets/issues/12/comments",
			"review_say",
		],
		[
			"gh api repos/morgan/widgets/issues/12/comments -f body=hi",
			"gh api to",
			"review_say",
		],
		[
			"gh api repos/morgan/widgets/pulls/12/comments -F body=@note.md",
			"gh api to",
			"review_say",
		],
		[
			"gh api -XPOST repos/morgan/widgets/pulls/12/comments",
			"gh api to",
			"review_say",
		],
		[
			"gh api --method=PUT repos/morgan/widgets/pulls/12/reviews/5/events -f event=APPROVE",
			"gh api to",
			"review_draft",
		],
		[
			"gh api repos/morgan/widgets/pulls/comments/9/replies -f body=x",
			"gh api to",
			"review_say",
		],
		[
			"gh api -X POST repos/morgan/widgets/issues/comments/9/reactions -f content=+1",
			"gh api to",
			"review_say",
		],
		[
			"dt api pulls/12/reviews --method POST --input review.json",
			"dt api to pulls/12/reviews",
			"review_draft",
		],
		[
			"dt api -R shop/world repos/shop/world/pulls/12/reviews --input review.json",
			"dt api to repos/shop/world/pulls/12/reviews",
			"review_draft",
		],
		[
			"gh api graphql -f query='mutation { addPullRequestReview(input: {}) { clientMutationId } }'",
			"gh api graphql with a mutation",
			"review_draft",
		],
		[
			"gh api --method=DELETE repos/morgan/widgets/pulls/comments/9/reactions/3",
			"gh api to",
			"review_say",
		],
		["git fetch && gh pr review 12 --approve", "gh pr review", "review_draft"],
	];

	it.each(posting)("is refused: %s", async (command, move, instead) => {
		const verdict = await gate()(command);

		expect(verdict?.block, command).toBe(true);
		expect(verdict?.reason).toContain(move);
		expect(verdict?.reason).toContain(instead);
		expect(verdict?.reason).toContain(
			"posts on a change in the person's name, and the shell can't tell whose change it is or whether they asked.",
		);
	});

	it("is refused inside a subshell too, where it can't be read, asking for a simpler form", async () => {
		const verdict = await gate()("(gh pr review 12 --approve)");

		expect(verdict?.block, "held").toBe(true);
	});

	it("is counted as refused under its own guard", async () => {
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => void reports.push(report));

		await gate()("dt pr review 12 --approve");

		expect(reports.map((report) => [report.guard, report.kind])).toEqual([
			["posts-by-the-tools", "refused"],
		]);
	});
});

describe("a shell gh or dt that posts nothing on a change", () => {
	it.each([
		"gh pr view 12",
		"gh pr diff 12",
		"gh pr checks 12 --watch",
		"gh pr list --search review",
		"gh pr review --help",
		"gh pr comment -h",
		"dt pr view 12 --json",
		"dt pr diff 12",
		"dt pr merge 12 --sha abc1234",
		"gh api repos/morgan/widgets/pulls/12/reviews",
		"gh api repos/morgan/widgets/pulls/12/comments --method GET -f per_page=5",
		"gh api repos/morgan/widgets/issues/12/comments --jq '.[].body'",
		"dt api pulls/12/reviews",
		"gh api --method=GET repos/morgan/widgets/pulls/12/comments -f per_page=5",
		"gh api repos/morgan/widgets/pulls/12/reviews # --method POST comes next",
		"gh api repos/morgan/widgets/pulls/12/comments -f body=x --help",
		"gh api -X POST repos/morgan/widgets/pulls -f title=T -f head=topic -f base=main",
		"gh api repos/morgan/widgets/pulls/12/merge -X PUT",
		"gh api graphql -f query='query { viewer { login } }'",
		"gh issue list",
		"echo gh pr review 12 --approve",
		"git commit -m 'gh pr review 12 --approve'",
		"rg 'dt pr comment' docs",
	])("goes through: %s", async (command) => {
		expect(await gate()(command), command).toBeUndefined();
	});
});
