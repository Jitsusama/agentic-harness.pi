/**
 * A push goes by its checkout's road where one is named.
 *
 * The road stands in for git's own push and for nothing else: the
 * push check still runs first, the upstream is still set and the
 * tracking ref still written. Where the road fails, git's own push is
 * tried and the answer says so. Git and the road are both faked; what
 * a road is run with and how its endings are read is
 * `push-road.test.ts`'s.
 */

import { describe, expect, it } from "vitest";
import { createGitPublisher } from "../../../lib/core/work/publish.ts";
import type { PushCheck } from "../../../lib/core/work/push-checks.ts";
import type {
	RoadOutcome,
	RoadPush,
} from "../../../lib/core/work/push-road.ts";
import { fakeExec, type Reply } from "../../support/fake-exec.ts";

const TREE = "/trees/topic";

const HEAD = "1111111111111111111111111111111111111111";

const OLD = "2222222222222222222222222222222222222222";

const RUN = "/opt/rooms/push-from-room";

/**
 * A tree on `topic` at `HEAD` whose remote ref holds `OLD`, following
 * `origin/topic` unless `follows` is false. The replies naming a ref
 * come before `remote`, since the fake matches fragments as substrings.
 */
function tree(follows = true, push: Reply = { when: ["push"] }): Reply[] {
	return [
		{ when: ["rev-parse", "--abbrev-ref", "HEAD"], stdout: "topic\n" },
		{ when: ["--git-common-dir"], stdout: "/repos/world/.git\n" },
		{ when: ["rev-parse", "refs/heads/topic"], stdout: `${HEAD}\n` },
		{ when: ["rev-parse", "refs/remotes/origin/topic"], stdout: `${OLD}\n` },
		...(follows
			? [
					{
						when: ["config", "--get", "branch.topic.remote"],
						stdout: "origin\n",
					},
					{
						when: ["config", "--get", "branch.topic.merge"],
						stdout: "refs/heads/topic\n",
					},
				]
			: [
					{ when: ["config", "--local", "--get"], code: 1 },
					{ when: ["config", "--get", "branch.topic."], code: 1 },
					{ when: ["config", "branch.topic."] },
				]),
		{
			when: ["remote.origin.fetch"],
			stdout: "+refs/heads/*:refs/remotes/origin/*\n",
		},
		{ when: ["update-ref"] },
		{ when: ["remote"], stdout: "origin\n" },
		push,
	];
}

/** A road that fares as `fared`, recording each push it was asked to carry. */
function roadFaring(fared: RoadOutcome | undefined) {
	const asked: RoadPush[] = [];
	return {
		asked,
		road: async (push: RoadPush) => {
			asked.push(push);
			return fared;
		},
	};
}

/** Whether git was asked to push. */
function gitPushed(calls: { args: string[] }[]): boolean {
	return calls.some((call) => call.args.includes("push"));
}

describe("a push whose checkout names a road", () => {
	it("goes by the road, and git's own push isn't run", async () => {
		const { exec, calls } = fakeExec(tree());
		const { asked, road } = roadFaring({ kind: "sent", road: RUN });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "published",
			branch: "topic",
			remote: "origin",
			tracked: false,
			replaced: false,
			byRoad: RUN,
		});
		expect(asked).toEqual([
			{
				treePath: TREE,
				remote: "origin",
				branch: "topic",
				pushing: HEAD,
				replace: false,
				lease: undefined,
			},
		]);
		expect(gitPushed(calls), "git pushed").toBe(false);
	});

	it("writes what the remote now holds, as git's own push would", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring({ kind: "sent", road: RUN });

		await createGitPublisher({ exec, road }).push(TREE);

		expect(
			calls.some(
				(call) =>
					call.args.includes("update-ref") &&
					call.args.includes("refs/remotes/origin/topic") &&
					call.args.includes(HEAD),
			),
			"the tracking ref was written",
		).toBe(true);
	});

	it("gives a branch that followed none its upstream", async () => {
		const { exec, calls } = fakeExec(tree(false));
		const { road } = roadFaring({ kind: "sent", road: RUN });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toMatchObject({ kind: "published", tracked: true });
		expect(
			calls.some((call) =>
				call.args.join(" ").endsWith("branch.topic.merge refs/heads/topic"),
			),
			"the upstream was set",
		).toBe(true);
	});

	it("hands the road the lease a replace was read with", async () => {
		const { exec } = fakeExec(tree());
		const { asked, road } = roadFaring({ kind: "sent", road: RUN });

		const outcome = await createGitPublisher({ exec, road }).push(TREE, {
			replace: true,
		});

		expect(asked[0]).toMatchObject({ replace: true, lease: OLD });
		expect(outcome).toMatchObject({ kind: "published", replaced: true });
	});

	it("is refused as the road says the remote refused it, with no push of git's", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring({
			kind: "refused",
			reason: "topic was not pushed: origin refused it.",
		});

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "refused",
			branch: "topic",
			reason: "topic was not pushed: origin refused it.",
		});
		expect(gitPushed(calls), "git pushed").toBe(false);
	});

	it("says the remote already has it where the road found it held", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring({ kind: "held" });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "already-there",
			branch: "topic",
			remote: "origin",
		});
		expect(gitPushed(calls), "git pushed").toBe(false);
	});

	it("falls back to git's own push where the road failed, saying why", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring({ kind: "failed", why: "its road exited 9." });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "published",
			branch: "topic",
			remote: "origin",
			tracked: false,
			replaced: false,
			roadFailed: "its road exited 9.",
		});
		expect(gitPushed(calls), "git pushed").toBe(true);
	});

	it("says both where the road failed and git's own push was refused", async () => {
		const { exec } = fakeExec(
			tree(true, {
				when: ["push"],
				code: 128,
				stderr: "fatal: could not read Username\n",
			}),
		);
		// A road's why ends on its own last lines, so what follows starts
		// a paragraph of its own rather than running on from them.
		const why = "its road exited 9. Its last lines:\n\nno carrier";
		const { road } = roadFaring({ kind: "failed", why });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "refused",
			branch: "topic",
			reason: `topic was not pushed. First ${why}\n\nThen git's own push was tried:\n\nfatal: could not read Username`,
		});
	});

	it("says the road failed where git then finds the remote holding it", async () => {
		// A road stopped once the remote had answered, or a read back
		// that lagged: the push was made, and not by git.
		const { exec } = fakeExec(
			tree(true, { when: ["push"], stderr: "Everything up-to-date\n" }),
		);
		const { road } = roadFaring({ kind: "failed", why: "its road exited 9." });

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "already-there",
			branch: "topic",
			remote: "origin",
			roadFailed: "its road exited 9.",
		});
	});

	it("leases git's push by what was read before a road that failed", async () => {
		// A bare lease is read when git runs, after a road that may have
		// run for minutes and fetched: it would lease what arrived since.
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring({ kind: "failed", why: "its road exited 9." });

		await createGitPublisher({ exec, road }).push(TREE, { replace: true });

		const pushed = calls.find((call) => call.args.includes("push"));
		expect(pushed?.args).toContain(
			`--force-with-lease=refs/heads/topic:${OLD}`,
		);
		expect(pushed?.args).not.toContain("--force-with-lease");
	});

	// With none read before it, a bare lease would be read when git
	// runs, after a road that may have fetched: git would then replace
	// what this tree never saw. Leased as absent, git replaces nothing
	// the remote holds, and a first push with replace still goes.
	it("leases git's push as absent where a road failed and a replace knew no lease", async () => {
		const unknown = tree().map((reply) =>
			reply.when.includes("refs/remotes/origin/topic")
				? { when: reply.when, code: 1 }
				: reply,
		);
		const { exec, calls } = fakeExec(unknown);
		const { road } = roadFaring({ kind: "failed", why: "its road exited 9." });

		const outcome = await createGitPublisher({ exec, road }).push(TREE, {
			replace: true,
		});

		expect(outcome.kind).toBe("published");
		const pushed = calls.find((call) => call.args.includes("push"));
		expect(pushed?.args).toContain("--force-with-lease=refs/heads/topic:");
		expect(pushed?.args).not.toContain("--force-with-lease");
	});

	it("leases it as absent where the road was never taken, as for one that ran", async () => {
		const unknown = tree().map((reply) =>
			reply.when.includes("refs/remotes/origin/topic")
				? { when: reply.when, code: 1 }
				: reply,
		);
		const { exec, calls } = fakeExec(unknown);
		const { road } = roadFaring({
			kind: "failed",
			why: "its push road (/opt/rooms/push-from-room) was not taken: fenced.",
		});

		const outcome = await createGitPublisher({
			exec,
			road,
			unrunnable: "fenced",
		}).push(TREE, { replace: true });

		expect(outcome.kind).toBe("published");
		const pushed = calls.find((call) => call.args.includes("push"));
		expect(pushed?.args).toContain("--force-with-lease=refs/heads/topic:");
	});

	it("leases a replace as git always did where the checkout names no road", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring(undefined);

		await createGitPublisher({ exec, road }).push(TREE, { replace: true });

		const pushed = calls.find((call) => call.args.includes("push"));
		expect(pushed?.args).toContain("--force-with-lease");
	});

	it("hands the road the commit its check passed", async () => {
		const check: PushCheck = { run: "make fast", seconds: 300 };
		const { exec } = fakeExec([
			{ when: ["--dry-run"], code: 1 },
			{ when: ["status"], stdout: "" },
			...tree(),
		]);
		const { asked, road } = roadFaring({ kind: "sent", road: RUN });

		const outcome = await createGitPublisher({
			exec,
			road,
			checks: async () => check,
			runCheck: async () => ({ code: 0, stdout: "", stderr: "" }),
		}).push(TREE);

		expect(asked[0]?.pushing).toBe(HEAD);
		expect(outcome).toMatchObject({
			kind: "published",
			checked: "make fast",
			byRoad: RUN,
		});
	});

	it("pushes with git as it always did where the checkout names no road", async () => {
		const { exec, calls } = fakeExec(tree());
		const { road } = roadFaring(undefined);

		const outcome = await createGitPublisher({ exec, road }).push(TREE);

		expect(outcome).toEqual({
			kind: "published",
			branch: "topic",
			remote: "origin",
			tracked: false,
			replaced: false,
		});
		expect(gitPushed(calls), "git pushed").toBe(true);
	});

	it("asks no road of a push its check refused", async () => {
		const check: PushCheck = { run: "make fast", seconds: 300 };
		const { exec } = fakeExec([
			{ when: ["--dry-run"], code: 1 },
			{ when: ["status"], stdout: "" },
			...tree(),
		]);
		const { asked, road } = roadFaring({ kind: "sent", road: RUN });

		const outcome = await createGitPublisher({
			exec,
			road,
			checks: async () => check,
			runCheck: async () => ({ code: 1, stdout: "", stderr: "failed\n" }),
		}).push(TREE);

		expect(outcome.kind).toBe("refused");
		expect(asked).toEqual([]);
	});
});
