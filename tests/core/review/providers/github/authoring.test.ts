/**
 * GitHub's authoring, every write it makes to a change, each read back
 * from what a fake gh was asked. Long because each write (propose, edit,
 * close, merge, reviewers, rerun) answers to the same pull and the same
 * fake, and a merge alone has as many message settings as cases.
 */

import { describe, expect, it } from "vitest";
import type { Exec } from "../../../../../lib/core/exec/index.ts";
import type {
	ChangeRef,
	RepoLocator,
} from "../../../../../lib/core/review/index.ts";
import { githubAuthoring } from "../../../../../lib/core/review/index.ts";
import { fakeExec } from "../../../../support/fake-exec.ts";

const repo: RepoLocator = { key: "github:o/r" };

const ref: ChangeRef = {
	provider: "github",
	repo,
	id: "7",
	label: "o/r#7",
};

/** What the REST API answers with for a pull request. */
const pull = JSON.stringify({
	number: 7,
	title: "Do the thing",
	body: "because",
	state: "open",
	draft: false,
	user: { login: "wren" },
	base: { ref: "main" },
	head: { ref: "topic", sha: "abc123" },
	html_url: "https://github.com/o/r/pull/7",
});

describe("proposing a change", () => {
	it("sends the base, head, title and body", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls"], stdout: pull }]);

		await githubAuthoring(exec).propose({
			repo,
			base: "main",
			head: "topic",
			title: "Do the thing",
			body: "because",
			draft: false,
		});

		const sent: unknown = JSON.parse(calls[0]?.input ?? "{}");
		expect(sent).toMatchObject({
			base: "main",
			head: "topic",
			title: "Do the thing",
			body: "because",
		});
	});

	it("always says whether it is a draft, even when it is not", async () => {
		// The measured hazard: this backend defaults to ready and another
		// defaults to draft, so an omitted flag means two different
		// things. Sending it always is what makes the same call mean the
		// same thing everywhere.
		const { exec, calls } = fakeExec([{ when: ["pulls"], stdout: pull }]);

		await githubAuthoring(exec).propose({
			repo,
			base: "main",
			head: "topic",
			title: "t",
			body: "b",
			draft: false,
		});

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toMatchObject({ draft: false });
	});

	it("forwards a draft request as a draft", async () => {
		// The other half of the same rule: the flag is passed through as
		// given, never interpreted.
		const { exec, calls } = fakeExec([{ when: ["pulls"], stdout: pull }]);

		await githubAuthoring(exec).propose({
			repo,
			base: "main",
			head: "topic",
			title: "t",
			body: "b",
			draft: true,
		});

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toMatchObject({ draft: true });
	});

	it("posts to the repo's own pulls route", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls"], stdout: pull }]);

		await githubAuthoring(exec).propose({
			repo,
			base: "main",
			head: "topic",
			title: "t",
			body: "b",
			draft: true,
		});

		expect(calls[0]?.args).toContain("repos/o/r/pulls");
		expect(calls[0]?.args).toContain("POST");
	});

	it("returns the change it made, not just an id", async () => {
		// So a caller can go straight on to reviewing it without another
		// round trip to learn what it just created.
		const { exec } = fakeExec([{ when: ["pulls"], stdout: pull }]);

		const made = await githubAuthoring(exec).propose({
			repo,
			base: "main",
			head: "topic",
			title: "Do the thing",
			body: "because",
			draft: false,
		});

		expect(made.ref.id).toBe("7");
		expect(made.title).toBe("Do the thing");
		expect(made.head).toBe("topic");
	});
});

/**
 * An exec whose creates answer in turn from `creates`, and whose
 * listing of open pull requests answers `open`, recording each call.
 */
function answering(creates: string[], open: string) {
	const calls: string[][] = [];
	const exec: Exec = async (_command, args) => {
		calls.push(args);
		const stdout = args.includes("POST") ? (creates.shift() ?? "") : open;
		return { code: 0, stdout, stderr: "" };
	};
	const posts = () => calls.filter((args) => args.includes("POST")).length;
	return { exec, calls, posts };
}

const topic = {
	repo,
	base: "main",
	head: "topic",
	title: "Do the thing",
	body: "because",
	draft: false,
};

describe("a create that answers with nothing", () => {
	it("takes the open pull request from its head, creating nothing more", async () => {
		const { exec, calls, posts } = answering([""], `[${pull}]`);

		const made = await githubAuthoring(exec).propose(topic);

		expect(made.ref.id).toBe("7");
		expect(posts()).toBe(1);
		expect(calls[1]?.join(" ")).toContain(
			"repos/o/r/pulls?head=o%3Atopic&base=main&state=open",
		);
	});

	it("creates once more when none is open, since nothing was made", async () => {
		const { exec, posts } = answering(["", pull], "[]");

		const made = await githubAuthoring(exec).propose(topic);

		expect(made.ref.id).toBe("7");
		expect(posts()).toBe(2);
	});

	it("says so when the second create answers with nothing too", async () => {
		const { exec, posts } = answering(["", ""], "[]");

		await expect(githubAuthoring(exec).propose(topic)).rejects.toThrow(
			"GitHub answered proposing topic onto main with nothing, twice, and no pull request from topic is open.",
		);
		expect(posts()).toBe(2);
	});
});

describe("editing a change", () => {
	it("sends only the fields being set", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await githubAuthoring(exec).edit(ref, {
			title: { action: "set", value: "Better title" },
		});

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({ title: "Better title" });
	});

	it("clears a field by sending it empty", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await githubAuthoring(exec).edit(ref, { body: { action: "clear" } });

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({ body: "" });
	});

	it("retargets by setting the base", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await githubAuthoring(exec).edit(ref, {
			base: { action: "set", value: "release" },
		});

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent.base).toBe("release");
	});

	it("refuses to clear the base, since a change must target something", async () => {
		const { exec } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await expect(
			githubAuthoring(exec).edit(ref, { base: { action: "clear" } }),
		).rejects.toThrow(/base/i);
	});
});

describe("closing, reopening and drafting", () => {
	it("closes by setting the state", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await githubAuthoring(exec).close(ref);

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent.state).toBe("closed");
	});

	it("says why when closing with a comment", async () => {
		// A close with no reason reads as abandonment. The comment goes
		// first, so a close that fails still leaves the reason behind
		// rather than a silently shut change.
		const { exec, calls } = fakeExec([
			{ when: ["issues/7/comments"], stdout: "{}" },
			{ when: ["pulls/7"], stdout: pull },
		]);

		await githubAuthoring(exec).close(ref, "superseded by #9");

		expect(calls[0]?.args.join(" ")).toContain("issues/7/comments");
		expect(calls[1]?.args.join(" ")).toContain("pulls/7");
	});

	it("reopens by setting the state back", async () => {
		const { exec, calls } = fakeExec([{ when: ["pulls/7"], stdout: pull }]);

		await githubAuthoring(exec).reopen?.(ref);

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent.state).toBe("open");
	});

	it("names the ref a pull request's head is kept under, whatever becomes of its branch", () => {
		const { exec } = fakeExec([]);
		const kept = githubAuthoring(exec).keptHead;

		expect(kept?.(ref)).toBe("refs/pull/7/head");
		// An id that is no number names no ref: it would go to git as given.
		expect(kept?.({ ...ref, id: "7/../../heads/main" })).toBeUndefined();
		expect(kept?.({ ...ref, id: "0" })).toBeUndefined();
	});

	it("moves a change to ready through its own route", async () => {
		// Not a field on the pull request: GitHub only flips this through
		// GraphQL, which is why setDraft is not part of edit. GraphQL wants
		// a node id, which REST does not carry, so it costs a lookup first.
		const { exec, calls } = fakeExec([
			{ when: ["--jq", ".node_id"], stdout: "PR_abc\n" },
			{ when: ["graphql"], stdout: "{}" },
		]);

		await githubAuthoring(exec).setDraft?.(ref, false);

		expect(calls[1]?.args.join(" ")).toMatch(/markPullRequestReadyForReview/);
	});

	it("sends the node id GraphQL needs, trimmed", async () => {
		// The lookup answers with a trailing newline, and a node id with a
		// newline in it is not a node id.
		const { exec, calls } = fakeExec([
			{ when: ["--jq", ".node_id"], stdout: "PR_abc\n" },
			{ when: ["graphql"], stdout: "{}" },
		]);

		await githubAuthoring(exec).setDraft?.(ref, true);

		expect(calls[1]?.args).toContain("id=PR_abc");
	});

	it("returns a ready change to draft through the other mutation", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["--jq", ".node_id"], stdout: "PR_abc\n" },
			{ when: ["graphql"], stdout: "{}" },
		]);

		await githubAuthoring(exec).setDraft?.(ref, true);

		expect(calls[1]?.args.join(" ")).toMatch(/convertPullRequestToDraft/);
	});
});

describe("merging", () => {
	it("reports that it merged, and the commit it produced", async () => {
		// GitHub's merge endpoint lands the change then and there, so it can
		// say so. The point of the outcome is the backends that cannot: a
		// caller told `merged` will go and prune the branch.
		const { exec } = fakeExec([
			{ when: ["merge"], stdout: '{"merged":true,"sha":"f00dcafe1234"}' },
		]);

		const outcome = await githubAuthoring(exec).merge(ref, {});

		expect(outcome.kind).toBe("merged");
		expect(outcome.kind === "merged" && outcome.commit).toBe("f00dcafe1234");
	});

	it("reports the merge without a commit when the backend named none", async () => {
		// Absent means unreported, not zero: inventing a commit here would be
		// worse than saying it landed and leaving the sha out.
		const { exec } = fakeExec([{ when: ["merge"], stdout: "{}" }]);

		const outcome = await githubAuthoring(exec).merge(ref, {});

		expect(outcome).toEqual({ kind: "merged" });
	});

	it("guards on the commit it was told to expect", async () => {
		// The only protection against merging work nobody looked at.
		const { exec, calls } = fakeExec([{ when: ["merge"], stdout: "{}" }]);

		await githubAuthoring(exec).merge(ref, { expectedHead: "abc123" });

		const merged = calls.find((call) => call.args.join(" ").includes("merge"));
		const sent = JSON.parse(merged?.input ?? "{}") as Record<string, unknown>;
		expect(sent.sha).toBe("abc123");
	});

	it("passes the method when one is named", async () => {
		const { exec, calls } = fakeExec([{ when: ["merge"], stdout: "{}" }]);

		await githubAuthoring(exec).merge(ref, { method: "squash" });

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent.merge_method).toBe("squash");
	});

	it("sends no method when none is named and the repo takes merge commits", async () => {
		// Leaving it out asks GitHub for a merge commit, which is what a
		// repo that allows them has always had from here.
		const { exec, calls } = fakeExec([
			{ when: ["merge"], stdout: "{}" },
			{ when: ["repos/o/r"], stdout: '{"allow_merge_commit":true}' },
		]);

		await githubAuthoring(exec).merge(ref, {});

		const merged = calls.find((call) => call.args.join(" ").includes("merge"));
		const sent = JSON.parse(merged?.input ?? "{}") as Record<string, unknown>;
		expect(sent).not.toHaveProperty("merge_method");
	});

	it("ends a merge commit's message in the trailer, under its title", async () => {
		// GitHub's own message for a merge commit is the pull's title; the
		// trailer goes beneath it rather than in its place.
		const trailer = "Co-Authored-By: AI via Pi <noreply@pi.dev>";
		const { exec, calls } = fakeExec([
			{ when: ["pulls/7/merge"], stdout: "{}" },
			{ when: ["repos/o/r/pulls/7"], stdout: '{"title":"Fix It"}' },
			{ when: ["repos/o/r"], stdout: '{"allow_merge_commit":true}' },
		]);

		await githubAuthoring(exec).merge(ref, { trailer });

		const merged = calls.find((call) => call.args.join(" ").includes("merge"));
		const sent = JSON.parse(merged?.input ?? "{}") as Record<string, unknown>;
		expect(sent.commit_message).toBe(`Fix It\n\n${trailer}`);
	});

	/** What the merge's PUT sent, from a fake that answers these. */
	async function mergeSent(
		request: { method?: string; trailer?: string },
		answers: { when: string[]; stdout: string }[],
	): Promise<Record<string, unknown>> {
		const { exec, calls } = fakeExec([
			{ when: ["pulls/7/merge"], stdout: "{}" },
			...answers,
		]);
		await githubAuthoring(exec).merge(ref, request);
		const merged = calls.find((call) =>
			call.args.join(" ").includes("pulls/7/merge"),
		);
		return JSON.parse(merged?.input ?? "{}") as Record<string, unknown>;
	}

	const trailer = "Co-Authored-By: AI via Pi <noreply@pi.dev>";
	const titled = {
		when: ["repos/o/r/pulls/7"],
		stdout: '{"title":"Fix It","body":"Why it was broken."}',
	};

	it("leaves a squash of the branch's commits to GitHub, which keeps their lines", async () => {
		for (const setting of ["COMMIT_MESSAGES", undefined]) {
			const settings = JSON.stringify({
				squash_merge_commit_message: setting,
			});
			const sent = await mergeSent({ method: "squash", trailer }, [
				titled,
				{ when: ["repos/o/r"], stdout: settings },
			]);
			expect(sent, String(setting)).not.toHaveProperty("commit_message");
		}
	});

	// 1OGSE7's round 000003 B: a repo's own message setting can drop the
	// branch's lines from a squash, or put the body in a merge commit.
	it("keeps the repo's own message setting, ending it in the trailer", async () => {
		const cases = [
			[
				"squash",
				'{"squash_merge_commit_message":"PR_BODY"}',
				"Why it was broken.",
			],
			["squash", '{"squash_merge_commit_message":"BLANK"}', ""],
			["merge", '{"merge_commit_message":"PR_BODY"}', "Why it was broken."],
			["merge", '{"merge_commit_message":"BLANK"}', ""],
			["merge", '{"merge_commit_message":"PR_TITLE"}', "Fix It"],
		] as const;
		for (const [method, settings, kept] of cases) {
			const sent = await mergeSent({ method, trailer }, [
				titled,
				{ when: ["repos/o/r"], stdout: settings },
			]);
			expect(sent.commit_message, `${method} ${settings}`).toBe(
				kept === "" ? trailer : `${kept}\n\n${trailer}`,
			);
		}
	});

	it("ends the message in the trailer alone when the pull can't be read", async () => {
		const sent = await mergeSent({ method: "merge", trailer }, [
			{ when: ["repos/o/r/pulls/7"], stdout: "not json" },
			{ when: ["repos/o/r"], stdout: "{}" },
		]);
		expect(sent.commit_message).toBe(trailer);
	});

	it("sends a rebase no message, since it writes no commit of its own", async () => {
		const sent = await mergeSent({ method: "rebase", trailer }, [titled]);
		expect(sent).not.toHaveProperty("commit_message");
	});

	it("merges the way the repo allows when none is named", async () => {
		// Leaving the method out is not neutral: GitHub reads it as a merge
		// commit, and five merges in a week failed on repos that forbid
		// them. The repo's own settings say which ways it takes.
		const { exec, calls } = fakeExec([
			{ when: ["merge"], stdout: "{}" },
			{
				when: ["repos/o/r"],
				stdout:
					'{"allow_merge_commit":false,"allow_squash_merge":true,"allow_rebase_merge":true}',
			},
		]);

		await githubAuthoring(exec).merge(ref, {});

		const merged = calls.find((call) => call.args.join(" ").includes("merge"));
		const sent = JSON.parse(merged?.input ?? "{}") as Record<string, unknown>;
		expect(sent.merge_method).toBe("squash");
	});

	it("joins the merge queue where the repo requires one", async () => {
		// GitHub refuses the merge endpoint outright on a queued branch,
		// and the agent was left to find the queue by hand.
		const { exec, calls } = fakeExec([
			{
				when: ["pulls/7/merge"],
				code: 1,
				stderr: "gh: Changes must be made through the merge queue (HTTP 405)",
			},
			{ when: ["repos/o/r/pulls/7"], stdout: '{"node_id":"PR_kw7"}' },
			{ when: ["enqueuePullRequest"], stdout: "{}" },
		]);

		const outcome = await githubAuthoring(exec).merge(ref, {
			expectedHead: "abc123",
		});

		expect(outcome.kind).toBe("enqueued");
		const queued = calls.find((call) =>
			call.args.join(" ").includes("enqueuePullRequest"),
		);
		expect(queued?.args.join(" ")).toContain("id=PR_kw7");
		expect(queued?.args.join(" ")).toContain("head=abc123");
	});

	it("says a change already in the queue is queued, not failed", async () => {
		const { exec } = fakeExec([
			{
				when: ["pulls/7/merge"],
				code: 1,
				stderr: "gh: Pull Request is in the merge queue. (HTTP 405)",
			},
		]);

		const outcome = await githubAuthoring(exec).merge(ref, {});

		expect(outcome).toEqual({
			kind: "enqueued",
			detail: "already in the merge queue",
		});
	});
});

/**
 * The request's answer, then the pull request's list read again. The
 * request answers with nothing of a pull request's shape unless one is
 * given, so the list is read again.
 */
function reviewerAnswers(listed: unknown, requested: unknown = {}) {
	return [
		{
			when: ["--method", "POST", "requested_reviewers"],
			stdout: JSON.stringify(requested),
		},
		{ when: ["requested_reviewers"], stdout: JSON.stringify(listed) },
	];
}

describe("requesting reviewers", () => {
	it("sends the people asked for, and believes it once they're listed", async () => {
		const { exec, calls } = fakeExec(
			reviewerAnswers({
				users: [{ login: "Wren" }, { login: "finch" }],
				teams: [],
			}),
		);

		await githubAuthoring(exec).requestReviewers?.(ref, ["wren", "finch"]);

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({ reviewers: ["wren", "finch"] });
		expect(calls[1]?.args).toEqual([
			"api",
			"repos/o/r/pulls/7/requested_reviewers",
		]);
	});

	it("sends a team of the repo's organization as a team, by its slug", async () => {
		// The 1 December miss: a team named with its organization went as a login, and
		// GitHub added nobody.
		const { exec, calls } = fakeExec(
			reviewerAnswers({
				users: [{ login: "wren" }],
				teams: [{ slug: "wharfinger" }],
			}),
		);

		await githubAuthoring(exec).requestReviewers?.(ref, [
			"@wren",
			"O/wharfinger",
		]);

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({
			reviewers: ["wren"],
			team_reviewers: ["wharfinger"],
		});
	});

	it("says who wasn't added when the pull request doesn't list them", async () => {
		const { exec } = fakeExec(
			reviewerAnswers({ users: [{ login: "wren" }], teams: [] }),
		);

		const asking = githubAuthoring(exec).requestReviewers?.(ref, [
			"wren",
			"o/wharfinger",
		]);

		await expect(asking).rejects.toThrow(
			/^asked wren; o\/r doesn't list o\/wharfinger as requested/,
		);
	});

	it("believes the request's own answer, which still lists a team that hands its reviews to members", async () => {
		// A team with code review assignment swaps itself for members after
		// the request, so the list read later doesn't name it.
		const { exec, calls } = fakeExec(
			reviewerAnswers(
				{ users: [{ login: "heron" }], teams: [] },
				{
					number: 7,
					requested_reviewers: [{ login: "wren" }],
					requested_teams: [{ slug: "Wharfinger" }],
				},
			),
		);

		await githubAuthoring(exec).requestReviewers?.(ref, [
			"wren",
			"o/wharfinger",
		]);

		expect(calls).toHaveLength(1);
	});

	// Council 000112, A: a team that swapped itself for members before
	// GitHub answered was blamed on its access.
	it("says a team missing beside people the request didn't name may have been handed to them, or lack access", async () => {
		const { exec } = fakeExec(
			reviewerAnswers(
				{ users: [], teams: [] },
				{
					number: 7,
					requested_reviewers: [{ login: "wren" }, { login: "Heron" }],
					requested_teams: [],
				},
			),
		);

		const asking = githubAuthoring(exec).requestReviewers?.(ref, [
			"wren",
			"o/wharfinger",
			"finch",
		]);

		await expect(asking).rejects.toThrow(
			"asked wren; o/r lists heron, whom this request didn't name, and not o/wharfinger: a team that assigns its reviews to members reads so once it has, and a team without access to the repository reads so too; o/r doesn't list finch as requested",
		);
	});

	it("says who wasn't added when the request's own answer leaves them out", async () => {
		const { exec, calls } = fakeExec(
			reviewerAnswers(
				{ users: [{ login: "wren" }], teams: [] },
				{ number: 7, requested_reviewers: [], requested_teams: [] },
			),
		);

		await expect(
			githubAuthoring(exec).requestReviewers?.(ref, ["wren"]),
		).rejects.toThrow(/^asked nobody; o\/r doesn't list wren/);
		expect(calls).toHaveLength(1);
	});

	it.each([
		["users as a string", { users: "wren", teams: [] }],
		["teams missing", { users: [{ login: "wren" }] }],
		["a list", [{ login: "wren" }]],
	])(
		"reads a list of another shape, %s, as listing nobody",
		async (_shape, listed) => {
			const { exec } = fakeExec(reviewerAnswers(listed));

			await expect(
				githubAuthoring(exec).requestReviewers?.(ref, ["wren"]),
			).rejects.toThrow(/^asked nobody; o\/r doesn't list wren/);
		},
	);

	it("says the request went when only reading its list again fails", async () => {
		const { exec } = fakeExec([
			{ when: ["--method", "POST", "requested_reviewers"], stdout: "" },
			{ when: ["requested_reviewers"], code: 1, stderr: "HTTP 502" },
		]);

		await expect(
			githubAuthoring(exec).requestReviewers?.(ref, ["wren"]),
		).rejects.toThrow(
			/^GitHub took the request for wren without saying whom it reached, and reading the pull request's list failed, so whether they were asked isn't known: .*HTTP 502/,
		);
	});

	it("asks a name given twice, in any case, once", async () => {
		const { exec, calls } = fakeExec(
			reviewerAnswers({ users: [{ login: "wren" }], teams: [] }),
		);

		await githubAuthoring(exec).requestReviewers?.(ref, [
			"wren",
			"Wren",
			"@wren",
		]);

		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({ reviewers: ["wren"] });
	});

	it("asks no team of another organization, and says so", async () => {
		const { exec, calls } = fakeExec(
			reviewerAnswers({ users: [{ login: "wren" }], teams: [] }),
		);

		const asking = githubAuthoring(exec).requestReviewers?.(ref, [
			"wren",
			"elsewhere/owls",
		]);

		await expect(asking).rejects.toThrow(
			/^asked wren; elsewhere\/owls is a team of another organization/,
		);
		const sent = JSON.parse(calls[0]?.input ?? "{}") as Record<string, unknown>;
		expect(sent).toEqual({ reviewers: ["wren"] });
	});

	it("sends nothing when every team named is another organization's", async () => {
		const { exec, calls } = fakeExec(reviewerAnswers({}));

		await expect(
			githubAuthoring(exec).requestReviewers?.(ref, ["elsewhere/owls"]),
		).rejects.toThrow(/^asked nobody; elsewhere\/owls is a team/);
		expect(calls).toEqual([]);
	});

	it("says what GitHub said when it refuses the request", async () => {
		// The list read again would name the team, so only the request's
		// own refusal can fail this.
		const { exec, calls } = fakeExec([
			{
				when: ["--method", "POST", "requested_reviewers"],
				code: 1,
				stderr:
					"gh: Reviews may only be requested from collaborators. (HTTP 422)",
			},
			{
				when: ["requested_reviewers"],
				stdout: JSON.stringify({ users: [], teams: [{ slug: "wharfinger" }] }),
			},
		]);

		await expect(
			githubAuthoring(exec).requestReviewers?.(ref, ["o/wharfinger"]),
		).rejects.toThrow(/Reviews may only be requested from collaborators/);
		expect(calls).toHaveLength(1);
	});

	it("asks nobody when the list is empty", async () => {
		// An empty request is a request GitHub accepts and does nothing
		// with, and spending a call on it makes a caller think it worked.
		const { exec, calls } = fakeExec([
			{ when: ["requested_reviewers"], stdout: "{}" },
		]);

		await githubAuthoring(exec).requestReviewers?.(ref, []);

		expect(calls).toEqual([]);
	});
});

/** Which rerun routes were POSTed, in order. */
function routesRerun(calls: { args: string[] }[]): string[] {
	return calls.flatMap((call) => {
		const route = call.args.find((arg) => arg.endsWith("/rerun"));
		return route ? [route] : [];
	});
}

describe("asking CI to run again", () => {
	/** The head read, then the runs listed for it. */
	function ciAnswers(runs: string) {
		return [
			{ when: ["pr", "view", "headRefOid"], stdout: "abc123\n" },
			{ when: ["actions/runs?head_sha=abc123"], stdout: runs },
			// The POST answers empty, which is what the API does. Listed
			// after the query above because a reply matches on fragments
			// and `/rerun` is what tells the two apart.
			{ when: ["/rerun"], stdout: "" },
		];
	}

	it("reruns every run on the head commit", async () => {
		const { exec, calls } = fakeExec(ciAnswers("11\tCI\n12\tLint\n"));

		const outcome = await githubAuthoring(exec).rerun?.(ref);

		expect(outcome).toEqual({ kind: "started" });
		// Found by shape rather than by position: `send` appends
		// `--input <tempfile>`, so the last argument is never the route.
		expect(routesRerun(calls)).toEqual([
			"repos/o/r/actions/runs/11/rerun",
			"repos/o/r/actions/runs/12/rerun",
		]);
	});

	it("reruns only the pipeline named", async () => {
		const { exec, calls } = fakeExec(ciAnswers("11\tCI\n12\tLint\n"));

		const outcome = await githubAuthoring(exec).rerun?.(ref, "Lint");

		expect(outcome).toEqual({ kind: "started", which: "Lint" });
		expect(routesRerun(calls)).toEqual(["repos/o/r/actions/runs/12/rerun"]);
	});

	// The case that decides whether this feature is honest. A check can be
	// reported by an app that has no Actions run behind it, and answering
	// "started" there leaves somebody waiting on a build nobody queued.
	it("declines rather than reporting a start, when nothing can be rerun", async () => {
		const { exec, calls } = fakeExec(ciAnswers(""));

		const outcome = await githubAuthoring(exec).rerun?.(ref);

		expect(outcome?.kind).toBe("declined");
		expect(outcome).toMatchObject({
			reason: expect.stringContaining("no GitHub Actions run exists"),
		});
		expect(routesRerun(calls)).toEqual([]);
	});

	it("declines by name when the pipeline asked for is not there", async () => {
		const { exec } = fakeExec(ciAnswers("11\tCI\n"));

		const outcome = await githubAuthoring(exec).rerun?.(ref, "Nightly");

		expect(outcome).toMatchObject({
			kind: "declined",
			reason: expect.stringContaining("Nightly"),
		});
	});
});

describe("when the API refuses", () => {
	it("says what GitHub said", async () => {
		const { exec } = fakeExec([
			{ when: ["pulls"], code: 1, stderr: "No commits between main and topic" },
		]);

		await expect(
			githubAuthoring(exec).propose({
				repo,
				base: "main",
				head: "topic",
				title: "t",
				body: "b",
				draft: false,
			}),
		).rejects.toThrow(/No commits between main and topic/);
	});
});
