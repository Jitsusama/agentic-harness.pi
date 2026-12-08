import { describe, expect, it } from "vitest";
import {
	type ChangeRef,
	createGitHubProvider,
} from "../../../../../lib/core/review/index.ts";
import {
	callMatching,
	fakeExec,
	type Reply,
} from "../../../../support/fake-exec.ts";

const repo = { key: "github:Shopify/world" };
const ref: ChangeRef = {
	provider: "github",
	repo,
	id: "123",
	label: "Shopify/world#123",
};

const pullJson = JSON.stringify({
	number: 123,
	title: "Teach the widget to fly",
	body: "### 🌐 Situation\nIt cannot fly.",
	state: "open",
	draft: false,
	merged_at: null,
	user: { login: "someone" },
	base: { ref: "main" },
	head: { ref: "widget-flight", sha: "abc1234" },
	html_url: "https://github.com/Shopify/world/pull/123",
	created_at: "2026-07-01T00:00:00Z",
	updated_at: "2026-07-02T00:00:00Z",
});

function provider(replies: Reply[]) {
	const { exec, calls } = fakeExec(replies);
	return { provider: createGitHubProvider({ exec }), calls };
}

describe("how big the change is", () => {
	// Reported so a consumer can say "120 files, +13841 -11215"
	// without fetching and counting a whole diff to find out.
	it("reads the size from REST, which spells it changed_files", async () => {
		const { provider: gh } = provider([
			{
				when: ["repos/Shopify/world/pulls/123"],
				stdout: JSON.stringify({
					...JSON.parse(pullJson),
					additions: 13841,
					deletions: 11215,
					changed_files: 120,
				}),
			},
		]);

		const proposal = await gh.changes?.fetch(ref);

		expect(proposal?.additions).toBe(13841);
		expect(proposal?.deletions).toBe(11215);
		expect(proposal?.changedFiles).toBe(120);
	});

	it("attributes a deleted author to GitHub's ghost", async () => {
		// GitHub nulls the author once the account is gone and
		// reassigns the content to the ghost user, so reporting ghost
		// is repeating the forge rather than inventing a placeholder.
		const { provider: gh } = provider([
			{
				when: ["repos/Shopify/world/pulls/123"],
				stdout: JSON.stringify({ ...JSON.parse(pullJson), user: null }),
			},
		]);

		const proposal = await gh.changes?.fetch(ref);

		expect(proposal?.author.id).toBe("ghost");
	});

	it("says nothing about size when the answer carries none", async () => {
		// A count of zero and an unreported count are different
		// things, and one of them must not be printed as the other.
		const { provider: gh } = provider([
			{ when: ["repos/Shopify/world/pulls/123"], stdout: pullJson },
		]);

		const proposal = await gh.changes?.fetch(ref);

		expect(proposal?.additions).toBeUndefined();
		expect(proposal?.changedFiles).toBeUndefined();
	});
});

describe("reading a pull request", () => {
	it("asks gh for the pull request and maps it to a proposal", async () => {
		const { provider: gh, calls } = provider([
			{ when: ["repos/Shopify/world/pulls/123"], stdout: pullJson },
		]);
		const proposal = await gh.changes?.fetch(ref);
		expect(callMatching(calls, "api")?.command).toBe("gh");
		expect(proposal?.title).toBe("Teach the widget to fly");
		expect(proposal?.state).toBe("open");
		expect(proposal).toMatchObject({ draft: false });
		expect(proposal?.author.id).toBe("someone");
		expect(proposal?.base).toBe("main");
		expect(proposal?.head).toBe("widget-flight");
		expect(proposal?.headCommit).toBe("abc1234");
		expect(proposal?.url).toContain("/pull/123");
	});

	it("reads a merged pull request as merged, not closed", async () => {
		const merged = JSON.stringify({
			...JSON.parse(pullJson),
			state: "closed",
			merged_at: "2026-07-03T00:00:00Z",
		});
		const { provider: gh } = provider([
			{ when: ["pulls/123"], stdout: merged },
		]);
		expect((await gh.changes?.fetch(ref))?.state).toBe("merged");
	});

	it("names no merge commit for a pull request closed unmerged", async () => {
		const closed = JSON.stringify({
			...JSON.parse(pullJson),
			state: "closed",
			merge_commit_sha: "a7e1a1merge",
		});
		const { provider: gh } = provider([
			{ when: ["pulls/123"], stdout: closed },
		]);

		expect(await gh.changes?.fetch(ref)).not.toHaveProperty("mergeCommit");
	});

	it("names the commit a merged pull request landed as, and none for an open one", async () => {
		const merged = JSON.stringify({
			...JSON.parse(pullJson),
			state: "closed",
			merged_at: "2026-07-03T00:00:00Z",
			merge_commit_sha: "2fcf2d5d42df",
		});
		const open = JSON.stringify({
			...JSON.parse(pullJson),
			merge_commit_sha: "a7e1a1merge",
		});
		const { provider: gh } = provider([
			{ when: ["pulls/123"], stdout: merged },
		]);
		const { provider: openGh } = provider([
			{ when: ["pulls/123"], stdout: open },
		]);

		expect(await gh.changes?.fetch(ref)).toMatchObject({
			mergeCommit: "2fcf2d5d42df",
		});
		expect(await openGh.changes?.fetch(ref)).not.toHaveProperty("mergeCommit");
	});

	it("reads a closed pull request that never merged as closed", async () => {
		const closed = JSON.stringify({
			...JSON.parse(pullJson),
			state: "closed",
			merged_at: null,
		});
		const { provider: gh } = provider([
			{ when: ["pulls/123"], stdout: closed },
		]);
		expect((await gh.changes?.fetch(ref))?.state).toBe("closed");
	});

	it("keeps draft as a flag beside the state, not as a state", async () => {
		const draft = JSON.stringify({ ...JSON.parse(pullJson), draft: true });
		const { provider: gh } = provider([{ when: ["pulls/123"], stdout: draft }]);
		const proposal = await gh.changes?.fetch(ref);
		expect(proposal).toMatchObject({ draft: true });
		expect(proposal?.state).toBe("open");
	});

	it("explains itself when gh fails", async () => {
		const { provider: gh } = provider([
			{ when: ["pulls/123"], code: 1, stderr: "gh: not found" },
		]);
		await expect(gh.changes?.fetch(ref)).rejects.toThrow(/not found/);
	});
});

describe("reading the diff", () => {
	it("asks gh for a unified diff", async () => {
		const diff = "diff --git a/x b/x\n";
		const { provider: gh, calls } = provider([
			{ when: ["diff", "123"], stdout: diff },
		]);
		expect(await gh.changes?.diff(ref)).toBe(diff);
		expect(callMatching(calls, "diff")?.args).toContain("Shopify/world");
	});
});

describe("reading checks", () => {
	const rollup = JSON.stringify({
		statusCheckRollup: [
			{ name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
			{ name: "flaky", status: "COMPLETED", conclusion: "FAILURE" },
			{ name: "slow", status: "IN_PROGRESS", conclusion: null },
			{ context: "legacy", state: "SUCCESS" },
		],
	});

	it("reports each check and rolls them up", async () => {
		const { provider: gh } = provider([
			{ when: ["statusCheckRollup"], stdout: rollup },
		]);
		const checks = await gh.changes?.checks?.(ref);
		expect(checks?.checks.map((entry) => entry.name)).toEqual([
			"build",
			"flaky",
			"slow",
			"legacy",
		]);
		expect(checks?.checks[0]?.state).toBe("passing");
		expect(checks?.checks[1]?.state).toBe("failing");
		expect(checks?.checks[2]?.state).toBe("pending");
		expect(checks?.state).toBe("failing");
	});

	it("rolls up to pending while anything is still running", async () => {
		const running = JSON.stringify({
			statusCheckRollup: [
				{ name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
				{ name: "slow", status: "QUEUED", conclusion: null },
			],
		});
		const { provider: gh } = provider([
			{ when: ["statusCheckRollup"], stdout: running },
		]);
		expect((await gh.changes?.checks?.(ref))?.state).toBe("pending");
	});

	it("says nothing has reported rather than claiming success", async () => {
		const { provider: gh } = provider([
			{ when: ["statusCheckRollup"], stdout: '{"statusCheckRollup":[]}' },
		]);
		const checks = await gh.changes?.checks?.(ref);
		expect(checks?.state).toBe("unreported");
		expect(checks?.checks).toEqual([]);
	});
});

describe("listing changes", () => {
	const listJson = JSON.stringify([
		{
			number: 1,
			title: "One",
			body: "",
			state: "OPEN",
			isDraft: false,
			author: { login: "a" },
			baseRefName: "main",
			headRefName: "one",
			url: "https://github.com/Shopify/world/pull/1",
		},
	]);

	it("maps a listing onto proposals", async () => {
		const { provider: gh, calls } = provider([
			{ when: ["pr", "list"], stdout: listJson },
		]);
		const found = await gh.changes?.list?.(repo, { state: "open" });
		expect(found?.[0]?.title).toBe("One");
		expect(found?.[0]?.state).toBe("open");
		expect(found?.[0]?.ref.id).toBe("1");
		expect(callMatching(calls, "list")?.args).toContain("--state");
	});

	it("carries each change's head commit, as a stack round names it", async () => {
		const headed = JSON.stringify([
			{ ...JSON.parse(listJson)[0], headRefOid: "1d3e507e" },
		]);
		const { provider: gh, calls } = provider([
			{ when: ["pr", "list"], stdout: headed },
		]);
		const found = await gh.changes?.list?.(repo, { state: "open" });

		expect(found?.[0]?.headCommit).toBe("1d3e507e");
		expect(callMatching(calls, "list")?.args.join(" ")).toMatch(
			/\bheadRefOid\b/,
		);
	});

	it("passes a head filter through", async () => {
		const { provider: gh, calls } = provider([
			{ when: ["pr", "list"], stdout: "[]" },
		]);
		await gh.changes?.list?.(repo, { head: "topic", limit: 5 });
		const args = callMatching(calls, "list")?.args.join(" ");
		expect(args).toContain("topic");
		expect(args).toContain("5");
	});
});

describe("materializing a change locally", () => {
	it("fetches the pull ref and reports where it landed", async () => {
		const { provider: gh, calls } = provider([{ when: ["fetch"] }]);
		const landed = await gh.changes?.fetchAsRef?.(ref, "/src/world");
		expect(landed).toContain("123");
		const fetch = callMatching(calls, "fetch");
		expect(fetch?.command).toBe("git");
		expect(fetch?.args.join(" ")).toContain("pull/123/head");
		expect(fetch?.args.join(" ")).toContain("/src/world");
	});
});

describe("the commits a change holds, as its host lists them", () => {
	const ONE = "1".repeat(40);
	const TWO = "2".repeat(40);

	it("asks for every page of the pull request's commits, and gives each id", async () => {
		const { provider: gh, calls } = provider([
			{
				when: ["repos/Shopify/world/pulls/123/commits"],
				stdout: `${ONE}\n${TWO}\n`,
			},
		]);

		expect(await gh.changes?.commits?.(ref)).toEqual([ONE, TWO]);
		const asked = callMatching(calls, "commits");
		expect(asked?.command).toBe("gh");
		expect(asked?.args).toEqual([
			"api",
			"--paginate",
			"repos/Shopify/world/pulls/123/commits?per_page=100",
			"--jq",
			".[].sha",
		]);
	});

	it("gives nothing that is no commit's full id", async () => {
		const { provider: gh } = provider([
			{
				when: ["repos/Shopify/world/pulls/123/commits"],
				stdout: `${ONE}\nnull\n\nabc1234\n`,
			},
		]);

		expect(await gh.changes?.commits?.(ref)).toEqual([ONE]);
	});

	it("fails where the host can't be asked, rather than listing none", async () => {
		const { provider: gh } = provider([
			{
				when: ["repos/Shopify/world/pulls/123/commits"],
				code: 1,
				stderr: "gh: Not Found (HTTP 404)",
			},
		]);

		await expect(gh.changes?.commits?.(ref)).rejects.toThrow(/Not Found/);
	});
});

describe("what a node's receptors name a change", () => {
	it("is its host, owner, name and number, under changes", () => {
		const { provider: gh, calls } = provider([]);

		expect(gh.changes?.unit?.(ref)).toBe(
			"changes/github.com/Shopify/world/123",
		);
		expect(calls, "said from the reference alone").toEqual([]);
	});

	it("is nothing for a reference that names no pull request by number, or no owner", () => {
		const { provider: gh } = provider([]);

		expect(gh.changes?.unit?.({ ...ref, id: "widget-flight" })).toBeUndefined();
		expect(gh.changes?.unit?.({ ...ref, id: "12/3" })).toBeUndefined();
		expect(
			gh.changes?.unit?.({ ...ref, repo: { key: "git:/src/world" } }),
		).toBeUndefined();
	});
});
