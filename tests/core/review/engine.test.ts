import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	clearReviewProviders,
	clearTargetBindings,
	createDraftStore,
	createGitHubProvider,
	createGitProvider,
	createReviewEngine,
	type ReviewEngine,
	registerReviewProvider,
} from "../../../lib/core/review/index.ts";
import { fakeExec, type Reply } from "../../support/fake-exec.ts";
import { stubProvider } from "../../support/stub-provider.ts";

const pullJson = JSON.stringify({
	number: 123,
	title: "A change",
	body: "",
	state: "open",
	draft: false,
	merged_at: null,
	user: { login: "someone" },
	base: { ref: "main" },
	head: { ref: "topic", sha: "abc" },
	html_url: "https://github.com/Shopify/world/pull/123",
});

/** What a checkout of the GitHub mirror answers. */
const inCheckout: Reply[] = [
	{ when: ["--show-toplevel"], stdout: "/src/world\n" },
	{
		when: ["remote.origin.url"],
		stdout: "git@github.com:Shopify/world.git\n",
	},
	{
		when: ["--get-regexp"],
		stdout: "remote.origin.url git@github.com:Shopify/world.git\n",
	},
];

let root: string;

function engineWith(replies: Reply[]): {
	engine: ReviewEngine;
	calls: ReturnType<typeof fakeExec>["calls"];
} {
	const { exec, calls } = fakeExec(replies);
	registerReviewProvider(createGitHubProvider({ exec }));
	registerReviewProvider(createGitProvider({ exec }));
	const engine = createReviewEngine({
		exec,
		store: createDraftStore(root),
	});
	return { engine, calls };
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "review-engine-"));
});

afterEach(async () => {
	clearReviewProviders();
	clearTargetBindings();
	await rm(root, { recursive: true, force: true });
});

describe("probing a checkout", () => {
	it("reads the repo root and its remotes", async () => {
		const { engine } = engineWith(inCheckout);
		const probe = await engine.probe("/src/world/sub/dir");
		expect(probe.repoRoot).toBe("/src/world");
		expect(probe.remoteUrls).toContain("git@github.com:Shopify/world.git");
		expect(probe.origin).toBe("git@github.com:Shopify/world.git");
	});

	it("reports nothing when the directory is not a repo", async () => {
		const { engine } = engineWith([
			{ when: ["--show-toplevel"], code: 128, stderr: "not a git repo" },
		]);
		const probe = await engine.probe("/tmp/elsewhere");
		expect(probe.repoRoot).toBeUndefined();
	});

	it("says why when the guard on git refused the folder", async () => {
		// 126, as the guard answers; git's own failures are 128.
		const { engine, calls } = engineWith([
			{
				when: ["--show-toplevel"],
				code: 126,
				stderr:
					"/world/trees/a/src is a repository the sandbox doesn't keep read-only\n",
			},
		]);
		const probe = await engine.probe("/world/trees/a/src");
		expect(probe, "the probe should carry the guard's reason").toEqual({
			refused:
				"/world/trees/a/src is a repository the sandbox doesn't keep read-only",
		});
		expect(
			calls,
			"no further git should be asked of a refused folder",
		).toHaveLength(1);
	});

	it("reports nothing for a git dir that is not bare", async () => {
		// Inside a work tree's .git there is no top level either, and that
		// is no repository to claim by its git dir.
		const { engine } = engineWith([
			{ when: ["--show-toplevel"], code: 128, stderr: "not a work tree" },
			{ when: ["--is-bare-repository"], stdout: "false\n/src/app/.git\n" },
			{ when: ["remote"], stdout: "origin\n" },
		]);
		const probe = await engine.probe("/src/app/.git");
		expect(probe).toEqual({});
	});

	it("reports nothing for a bare repository inside a work tree", async () => {
		// Its remotes are whoever wrote the clone's to choose, as a
		// fixture's or a planted one's would be.
		const { engine } = engineWith([
			{ when: ["--show-toplevel"], code: 128, stderr: "not a work tree" },
			{
				when: ["--is-bare-repository"],
				stdout: "true\n/src/app/fixtures/planted.git\n",
			},
			{
				when: ["/src/app/fixtures", "--is-inside-work-tree"],
				stdout: "true\n",
			},
			{ when: ["remote"], stdout: "origin\n" },
		]);
		const probe = await engine.probe("/src/app/fixtures/planted.git");
		expect(probe).toEqual({});
	});
});

describe("resolving a reference", () => {
	it("binds a pull request URL to the GitHub provider", async () => {
		const { engine } = engineWith([{ when: ["pulls/123"], stdout: pullJson }]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		expect(bound.provider.id).toBe("github");
		expect(bound.target.kind).toBe("change");
		expect(bound.capabilities.conversation).toMatchObject({
			anchoredBatchReview: true,
		});
	});

	it("reads a bare number against the checkout it was asked from", async () => {
		const { engine } = engineWith([
			...inCheckout,
			{ when: ["pulls/123"], stdout: pullJson },
		]);
		const bound = await engine.resolve("123", "/src/world");
		expect(bound.provider.id).toBe("github");
		expect(bound.target.kind === "change" && bound.target.change.id).toBe(
			"123",
		);
	});

	it("refuses with the guidance the resolver produced", async () => {
		const { engine } = engineWith([
			{ when: ["--show-toplevel"], code: 128, stderr: "nope" },
		]);
		await expect(engine.resolve("what is this")).rejects.toThrow(
			/review\.references/,
		);
	});

	it("says the guard's reason for a bare number where git was refused in the checkout", async () => {
		const { engine } = engineWith([
			{
				when: ["--show-toplevel"],
				code: 126,
				stderr: "/src/world is a repository the sandbox doesn't keep read-only",
			},
		]);
		const refused = engine.resolve("123", "/src/world");
		await expect(refused).rejects.toThrow(
			"because git wouldn't run there: /src/world is a repository the sandbox doesn't keep read-only",
		);
		// A shape of the person's own still needs its mapping, git or no git.
		await expect(refused).rejects.toThrow(/review\.references/);
	});

	it("blames no guard for a bare number outside any checkout", async () => {
		const { engine } = engineWith([
			{ when: ["--show-toplevel"], code: 128, stderr: "not a git repository" },
		]);
		const unclaimed = engine.resolve("123", "/src/elsewhere");
		await expect(unclaimed).rejects.toThrow(/review\.references/);
		await expect(unclaimed).rejects.not.toThrow(/wouldn't run there/);
	});
});

describe("a bound hosted change", () => {
	it("reads its proposal and its diff through the provider", async () => {
		const diff = "diff --git a/x.ts b/x.ts\n";
		const { engine } = engineWith([
			{ when: ["pulls/123"], stdout: pullJson },
			{ when: ["pr", "diff"], stdout: diff },
		]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		expect((await bound.proposal())?.title).toBe("A change");
		expect(await bound.diff()).toBe(diff);
	});

	it("parses its diff on request", async () => {
		const diff = `diff --git a/x.ts b/x.ts
index 1111111..2222222 100644
--- a/x.ts
+++ b/x.ts
@@ -1 +1 @@
-before
+after
`;
		const { engine } = engineWith([
			{ when: ["pulls/123"], stdout: pullJson },
			{ when: ["pr", "diff"], stdout: diff },
		]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		const model = await bound.diffModel();
		expect(model.files[0]?.newPath).toBe("x.ts");
	});

	it("offers the provider's conversation", async () => {
		const { engine } = engineWith([{ when: ["pulls/123"], stdout: pullJson }]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		expect(
			bound.conversation,
			"a pull request offers the provider's conversation",
		).toBeTruthy();
	});
});

describe("binding a change already known", () => {
	it("binds to the system the change names", async () => {
		// The caller resolved this once already. Re-resolving its name
		// can reach a different provider, because claiming depends on
		// which directory the question is asked from.
		const { exec } = fakeExec([{ when: ["api"], stdout: pullJson }]);
		registerReviewProvider(stubProvider({ id: "elsewhere", priority: 10 }));
		registerReviewProvider(createGitHubProvider({ exec }));
		const engine = createReviewEngine({ exec, store: createDraftStore(root) });

		const bound = await engine.bound({
			provider: "github",
			repo: { key: "github:Shopify/world" },
			id: "123",
			label: "Shopify/world#123",
		});

		expect(bound.provider.id).toBe("github");
	});

	it("does not consult any other provider's claim", async () => {
		// A provider registered at a keener priority would win a
		// resolution by name. It must not win here.
		const { exec } = fakeExec([{ when: ["api"], stdout: pullJson }]);
		registerReviewProvider(
			stubProvider({
				id: "greedy",
				priority: 1,
				claimReference: () => ({
					provider: "greedy",
					repo: { key: "greedy:Shopify/world" },
					id: "123",
					label: "Shopify/world#123",
				}),
			}),
		);
		registerReviewProvider(createGitHubProvider({ exec }));
		const engine = createReviewEngine({ exec, store: createDraftStore(root) });

		const bound = await engine.bound({
			provider: "github",
			repo: { key: "github:Shopify/world" },
			id: "123",
			label: "Shopify/world#123",
		});

		expect(bound.provider.id).toBe("github");
	});

	it("says which system is missing when it is not registered", async () => {
		// The likely cause is an extension that did not load, and
		// naming the system is what points at it.
		const { exec } = fakeExec([]);
		registerReviewProvider(createGitHubProvider({ exec }));
		const engine = createReviewEngine({ exec, store: createDraftStore(root) });

		await expect(
			engine.bound({
				provider: "meteorite",
				repo: { key: "meteorite:shop/world" },
				id: "7",
				label: "shop/world#7",
			}),
		).rejects.toThrow(/meteorite/);
	});

	it("reads the change through the provider it bound", async () => {
		const { exec } = fakeExec([{ when: ["api"], stdout: pullJson }]);
		registerReviewProvider(createGitHubProvider({ exec }));
		const engine = createReviewEngine({ exec, store: createDraftStore(root) });

		const bound = await engine.bound({
			provider: "github",
			repo: { key: "github:Shopify/world" },
			id: "123",
			label: "Shopify/world#123",
		});

		expect((await bound.proposal())?.title).toBe("A change");
	});
});

describe("a target with no host", () => {
	const localRepo: Reply[] = [
		{ when: ["--show-toplevel"], stdout: "/src/app\n" },
		{ when: ["--get-regexp"], stdout: "" },
	];

	it("reviews a range of commits in a plain checkout", async () => {
		const { engine } = engineWith([
			...localRepo,
			{ when: ["diff", "main...topic"], stdout: "diff --git a/y b/y\n" },
		]);
		const bound = await engine.fromLocal("/src/app", {
			base: "main",
			head: "topic",
		});
		expect(bound.provider.id).toBe("git");
		expect(bound.target.kind).toBe("range");
		expect(await bound.diff()).toContain("diff --git");
	});

	it("reads a base that has fallen behind its upstream at the upstream's tip, keeping its name", async () => {
		const { engine } = engineWith([
			...localRepo,
			{ when: ["refs/heads/main^{commit}"], stdout: "old\n" },
			// Before the name's rule, which its words would also match.
			{ when: ["main@{upstream}^{commit}"], stdout: "new\n" },
			{ when: ["main@{upstream}"], stdout: "origin/main\n" },
			{ when: ["--end-of-options", "main^{commit}"], stdout: "old\n" },
			{ when: ["--end-of-options", "topic^{commit}"], stdout: "head\n" },
			{ when: ["--is-ancestor", "old", "new"] },
			{ when: ["rev-list", "--count", "old..new"], stdout: "3\n" },
			{ when: ["diff", "new...topic"], stdout: "diff --git a/y b/y\n" },
		]);
		const bound = await engine.fromLocal("/src/app", {
			base: "main",
			head: "topic",
		});
		expect(bound.target).toMatchObject({
			kind: "range",
			base: "main",
			upstream: { ref: "origin/main", commit: "new", behind: 3 },
		});
		expect(await bound.diff()).toContain("diff --git a/y");
	});

	it("says the guard's reason when git was refused in the checkout", async () => {
		const { engine } = engineWith([
			{
				when: ["--show-toplevel"],
				code: 126,
				stderr: "/src/app is a repository the sandbox doesn't keep read-only",
			},
		]);
		await expect(
			engine.fromLocal("/src/app", { base: "main", head: "topic" }),
		).rejects.toThrow(
			"because git wouldn't run there: /src/app is a repository the sandbox doesn't keep read-only",
		);
	});

	it("has no conversation to offer", async () => {
		const { engine } = engineWith(localRepo);
		const bound = await engine.fromLocal("/src/app", {
			base: "main",
			head: "topic",
		});
		expect(bound.conversation).toBeNull();
	});

	it("reviews a stack of refs as one body of work", async () => {
		const { engine } = engineWith([
			...localRepo,
			{ when: ["diff", "one...two"], stdout: "diff --git a/z b/z\n" },
		]);
		const bound = await engine.fromLocal("/src/app", {
			refs: ["one", "two"],
		});
		expect(bound.target.kind).toBe("stack");
		expect(await bound.diff()).toContain("diff --git");
	});

	it("reads the stack its provider can derive", async () => {
		const { engine } = engineWith([
			...localRepo,
			{ when: ["branch.topic.merge"], stdout: "refs/heads/main\n" },
			{ when: ["branch.main.merge"], code: 1 },
			{ when: ["for-each-ref"], stdout: "" },
			{ when: ["rev-parse", "topic"], stdout: "head\n" },
			{ when: ["merge-base"], stdout: "fork\n" },
		]);
		const bound = await engine.fromLocal("/src/app", { refs: ["topic"] });
		const stack = await bound.stack();
		expect(stack?.provenance).toBe("derived");
		expect(stack?.nodes[0]?.ref).toBe("topic");
	});
});

describe("opening a draft on a bound target", () => {
	it("hands back a draft about that target", async () => {
		const { engine } = engineWith([{ when: ["pulls/123"], stdout: pullJson }]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		const draft = await engine.openDraft(bound.target);
		expect(draft.state.target).toEqual(bound.target);
	});

	it("plans against the bound provider's capabilities without being told", async () => {
		const { engine } = engineWith([{ when: ["pulls/123"], stdout: pullJson }]);
		const bound = await engine.resolve(
			"https://github.com/Shopify/world/pull/123",
		);
		const draft = await engine.openDraft(bound.target);
		await draft.addFinding({
			anchor: { subject: "file", path: "x.ts" },
			body: "note",
		});
		const plan = draft.plan({ capabilities: bound.capabilities });
		expect(plan.ops).toHaveLength(1);
	});
});
