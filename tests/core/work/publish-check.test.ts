/**
 * A push runs its checkout's push check first.
 *
 * A check found failing only at the gate costs a push and a gate's
 * wait. So a
 * checkout whose owner names a check has it run before the push, and a
 * check that fails stops the push saying what to do. These are about
 * what runs and what is said, with the check faked, as `publish.test.ts`
 * fakes git.
 */

import { describe, expect, it } from "vitest";
import {
	EXIT_TIMED_OUT,
	type ExecResult,
} from "../../../lib/core/exec/index.ts";
import {
	createGitPublisher,
	type PushOptions,
} from "../../../lib/core/work/publish.ts";
import type { PushCheck } from "../../../lib/core/work/push-checks.ts";
import { fakeExec, type Reply } from "../../support/fake-exec.ts";

const TREE = "/trees/topic";

const GIT_DIR = "/repos/world/.git";

const HEAD = "1111111111111111111111111111111111111111";

const CHECK: PushCheck = { run: "bash tools/fast-rules.sh", seconds: 300 };

/**
 * A tree on `topic`, tracking `origin/topic`, whose remote ref holds
 * `held`, and whose remote holds `remoteHeld`, the same unless named.
 * The replies naming a ref come before `remote`, since the fake
 * matches fragments as substrings and `refs/remotes/` holds one; the
 * dry run comes first, before `push` would answer it.
 */
function treeHolding(held: string, remoteHeld: string = held): Reply[] {
	return [
		{ when: ["--dry-run"], stdout: dryRun(remoteHeld === HEAD) },
		{ when: ["rev-parse", "--abbrev-ref", "HEAD"], stdout: "topic\n" },
		{ when: ["--git-common-dir"], stdout: `${GIT_DIR}\n` },
		{ when: ["rev-parse", "refs/heads/topic"], stdout: `${HEAD}\n` },
		{
			when: ["rev-parse", "refs/remotes/origin/topic"],
			stdout: `${held}\n`,
		},
		{
			when: ["config", "--get", "branch.topic.remote"],
			stdout: "origin\n",
		},
		{
			when: ["config", "--get", "branch.topic.merge"],
			stdout: "refs/heads/topic\n",
		},
		{
			when: ["remote.origin.fetch"],
			stdout: "+refs/heads/*:refs/remotes/origin/*\n",
		},
		{ when: ["remote"], stdout: "origin\n" },
		{ when: ["push"], stderr: "To github.com\n" },
	];
}

/** A tree with a commit its remote doesn't hold yet. */
const ahead = treeHolding("2222222222222222222222222222222222222222");

/** Checks that name `check` for the one git folder, recording what was asked. */
function checksOf(check: PushCheck | undefined) {
	const asked: string[] = [];
	return {
		asked,
		checks: async (gitDir: string) => {
			asked.push(gitDir);
			return gitDir === GIT_DIR ? check : undefined;
		},
	};
}

/** A check run that ends as `result` does, recording where it ran. */
function runEnding(result: Partial<ExecResult>) {
	const ran: { tree: string; check: PushCheck }[] = [];
	return {
		ran,
		runCheck: async (tree: string, check: PushCheck) => {
			ran.push({ tree, check });
			return { code: 0, stdout: "", stderr: "", ...result };
		},
	};
}

/**
 * An ahead tree whose upstream's remote writes and merge git refuses,
 * its own `config` replies first, then an unset that works.
 */
function upstreamFailing(config: Reply[], push?: Reply) {
	return fakeExec([
		...config,
		{ when: ["branch.topic.remote origin"] },
		{
			when: ["branch.topic.merge refs/heads/topic"],
			code: 255,
			stderr: "error: could not lock config file .git/config\n",
		},
		{ when: ["--unset"] },
		...(push !== undefined ? [push] : []),
		...ahead.filter((reply) => !reply.when.includes("config")),
	]);
}

/** A push whose check passes. */
function checkedPush(
	exec: ReturnType<typeof fakeExec>["exec"],
	options?: PushOptions,
) {
	return createGitPublisher({
		exec,
		checks: checksOf(CHECK).checks,
		runCheck: runEnding({ code: 0 }).runCheck,
	}).push(TREE, options);
}

/** Whether git was asked to push. */
function pushed(calls: { args: string[] }[]): boolean {
	return calls.some(isPush);
}

/** Whether `call` pushes, rather than asking the remote with a dry run. */
function isPush(call: { args: string[] }): boolean {
	return call.args.includes("push") && !call.args.includes("--dry-run");
}

/** A dry run's porcelain, saying the remote holds the head or lacks it. */
function dryRun(holds: boolean): string {
	const line = holds
		? `=\t${HEAD}:refs/heads/topic\t[up to date]`
		: `*\t${HEAD}:refs/heads/topic\t[new branch]`;
	return `To github.com\n${line}\nDone\n`;
}

describe("a push with a push check", () => {
	it("pushes once the check passes, and says which check passed", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks, asked } = checksOf(CHECK);
		const { runCheck, ran } = runEnding({ code: 0 });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(asked).toEqual([GIT_DIR]);
		expect(ran).toEqual([{ tree: TREE, check: CHECK }]);
		expect(pushed(calls), "it pushed once the check passed").toBe(true);
		expect(outcome).toMatchObject({
			kind: "published",
			checked: "bash tools/fast-rules.sh",
		});
	});

	it("refuses when the check fails, runs no push, and says how to rerun it", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);
		const said = Array.from({ length: 50 }, (_, at) => `line ${at + 1}`);
		const { runCheck } = runEnding({
			code: 2,
			stdout: `${said.slice(0, 45).join("\n")}\n`,
			stderr: `${said.slice(45).join("\n")}\n`,
		});

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(pushed(calls), "a failed check runs no push").toBe(false);
		expect(outcome).toMatchObject({ kind: "refused", branch: "topic" });
		if (outcome.kind !== "refused") return;
		expect(outcome.reason).toContain("bash tools/fast-rules.sh");
		expect(outcome.reason).toContain("exited 2");
		expect(outcome.reason).toContain(
			"cd /trees/topic && bash tools/fast-rules.sh",
		);
		expect(outcome.reason, "its last 40 lines, stderr's too").toContain(
			said.slice(10).join("\n"),
		);
		expect(outcome.reason, "and none before them").not.toContain("line 10\n");
	});

	it("refuses when the check runs past its time, saying so", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks } = checksOf({ run: "sleep 999", seconds: 5 });
		const { runCheck } = runEnding({ code: EXIT_TIMED_OUT });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(pushed(calls), "a check past its time runs no push").toBe(false);
		expect(outcome).toMatchObject({ kind: "refused" });
		if (outcome.kind !== "refused") return;
		expect(outcome.reason).toContain("ran past its 5 seconds");
		expect(outcome.reason).not.toContain(`exited ${EXIT_TIMED_OUT}`);
	});

	it("pushes as it always did when the checkout names no check", async () => {
		const unchecked = fakeExec(ahead);
		const { checks } = checksOf(undefined);
		const { runCheck, ran } = runEnding({ code: 1 });
		const plain = fakeExec(ahead);

		const outcome = await createGitPublisher({
			exec: unchecked.exec,
			checks,
			runCheck,
		}).push(TREE);
		await createGitPublisher({ exec: plain.exec }).push(TREE);

		const push = (calls: { args: string[] }[]) => calls.find(isPush)?.args;
		expect(ran).toEqual([]);
		expect(push(unchecked.calls)).toEqual(push(plain.calls));
		expect(outcome).toMatchObject({ kind: "published" });
		expect(outcome).not.toHaveProperty("checked");
	});

	it("cuts a failed check's tail to its most, however long its lines", async () => {
		// One line can be a whole report, as a minified bundle's error is.
		const { exec } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);
		const { runCheck } = runEnding({
			code: 1,
			stdout: `${"x".repeat(100_000)}\n`.repeat(40),
		});

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(outcome).toMatchObject({ kind: "refused" });
		if (outcome.kind !== "refused") return;
		expect(outcome.reason.length).toBeLessThan(10_000);
		expect(outcome.reason).toContain("(99600 more characters)");
	});

	it("cuts no character in half", async () => {
		// A lone surrogate in a tool's answer can make a provider refuse
		// every later request.
		const { exec } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);
		const { runCheck } = runEnding({
			code: 1,
			stdout: `${"x".repeat(399)}\u{1F525}${"y".repeat(10)}\n`,
		});

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(outcome).toMatchObject({ kind: "refused" });
		if (outcome.kind !== "refused") return;
		expect(outcome.reason).not.toMatch(
			/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
		);
		expect(outcome.reason).toContain(`${"x".repeat(399)}... (12 more`);
	});

	it("pushes the commit its check passed, not whatever the branch then names", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);
		const { runCheck } = runEnding({ code: 0 });

		await createGitPublisher({ exec, checks, runCheck }).push(TREE);

		const push = calls.find(isPush)?.args;
		expect(push?.slice(-2)).toEqual(["origin", `${HEAD}:refs/heads/topic`]);
	});

	it("leases what the remote held before its check, not after", async () => {
		// A fetch during a check of up to 900 seconds would move a lease
		// read at the push onto someone else's new work.
		const replies = treeHolding("2222222222222222222222222222222222222222");
		const { exec, calls } = fakeExec(replies);
		const { checks } = checksOf(CHECK);
		// The check fetches, moving the tracking ref to another's commit.
		const runCheck = async () => {
			const held = replies.find((reply) =>
				reply.when.includes("refs/remotes/origin/topic"),
			);
			if (held !== undefined) {
				held.stdout = "3333333333333333333333333333333333333333\n";
			}
			return { code: 0, stdout: "", stderr: "" };
		};

		await createGitPublisher({ exec, checks, runCheck }).push(TREE, {
			replace: true,
		});

		const push = calls.find(isPush)?.args;
		expect(push).toContain(
			"--force-with-lease=refs/heads/topic:2222222222222222222222222222222222222222",
		);
	});

	it("leases the branch as absent when this tree never saw it on the remote", async () => {
		// Left bare, the lease would read the ref a fetching check made,
		// naming another's commit, and push over it.
		const { exec, calls } = fakeExec(
			ahead.map((reply) =>
				reply.when.includes("refs/remotes/origin/topic")
					? { when: reply.when, code: 1 }
					: reply,
			),
		);
		const { checks } = checksOf(CHECK);
		const { runCheck } = runEnding({ code: 0 });

		await createGitPublisher({ exec, checks, runCheck }).push(TREE, {
			replace: true,
		});

		const push = calls.find(isPush)?.args;
		expect(push).toContain("--force-with-lease=refs/heads/topic:");
	});

	it("says a checked first push could not be tracked when git refuses", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["branch.topic.remote origin"] },
			{
				when: ["branch.topic.merge refs/heads/topic"],
				code: 255,
				stderr: "error: could not lock config file .git/config\n",
			},
			{ when: ["--unset"] },
			{ when: ["config", "--get", "branch.topic.remote"], code: 1 },
			{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
			...ahead.filter((reply) => !reply.when.includes("config")),
		]);
		const { checks } = checksOf(CHECK);
		const { runCheck } = runEnding({ code: 0 });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(outcome).toMatchObject({
			kind: "published",
			tracked: false,
			untracked: "error: could not lock config file .git/config",
		});
		// The remote it wrote is put back, or the next push would go there.
		expect(
			calls.some((call) =>
				call.args
					.join(" ")
					.endsWith("config --local --unset branch.topic.remote"),
			),
			"the remote setting it wrote is unset again",
		).toBe(true);
	});

	it("puts back the upstream a branch had, read before writing, only where it wrote", async () => {
		// A branch cut from a fork's main tracks main: not its own, so the
		// checked push to origin writes its upstream.
		const { exec, calls } = upstreamFailing([
			{ when: ["/trees/topic remote"], stdout: "origin\nfork\n" },
			{
				when: ["config", "--get", "branch.topic.remote"],
				stdout: "fork\n",
			},
			{
				when: ["config", "--get", "branch.topic.merge"],
				stdout: "refs/heads/main\n",
			},
		]);

		const outcome = await checkedPush(exec, { remote: "origin" });

		expect(outcome).toMatchObject({
			kind: "published",
			untracked: "error: could not lock config file .git/config",
		});
		const said = calls.map((call) => call.args.join(" "));
		const restored = said.findIndex((line) =>
			line.endsWith("config --local branch.topic.remote fork"),
		);
		const read = said.findIndex((line) =>
			line.endsWith("config --local --get branch.topic.merge"),
		);
		const wrote = said.findIndex((line) =>
			line.endsWith("config branch.topic.remote origin"),
		);
		expect(restored).toBeGreaterThan(wrote);
		expect(read).toBeGreaterThanOrEqual(0);
		expect(read).toBeLessThan(wrote);
		// The merge git refused was never written, so nothing puts it back.
		expect(
			said.some((line) => line.includes("--local branch.topic.merge")),
			"it puts back no merge setting it never wrote",
		).toBe(false);
	});

	it("counts an unset that found nothing as put back", async () => {
		const { exec } = upstreamFailing([
			{ when: ["--unset"], code: 5 },
			{ when: ["config", "--get", "branch.topic.remote"], code: 1 },
			{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
		]);

		const outcome = await checkedPush(exec);

		expect(outcome).toMatchObject({
			untracked: "error: could not lock config file .git/config",
		});
	});

	it("names the old upstream when it could not be put back", async () => {
		const { exec } = upstreamFailing([
			{ when: ["/trees/topic remote"], stdout: "origin\nfork\n" },
			{ when: ["--local branch.topic.remote fork"], code: 255 },
			{
				when: ["config", "--get", "branch.topic.remote"],
				stdout: "fork\n",
			},
			{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
		]);

		const outcome = await checkedPush(exec, { remote: "origin" });

		expect(outcome).toMatchObject({
			untracked:
				"error: could not lock config file .git/config; its old upstream settings could not be put back: branch.topic.remote=fork",
		});
	});

	it("names an upstream it could not unset again", async () => {
		const { exec } = upstreamFailing([
			{ when: ["--unset"], code: 255 },
			{ when: ["config", "--get", "branch.topic.remote"], code: 1 },
			{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
		]);

		const outcome = await checkedPush(exec);

		expect(outcome).toMatchObject({
			untracked:
				"error: could not lock config file .git/config; its old upstream settings could not be put back: branch.topic.remote unset",
		});
	});

	it("writes no upstream over one it could not read", async () => {
		// Taken as unset, a branch's real remote would be written over and
		// then unset when the merge failed, with nothing saying what it was.
		const { exec, calls } = upstreamFailing([
			{ when: ["/trees/topic remote"], stdout: "origin\nfork\n" },
			{
				when: ["--local --get branch.topic.remote"],
				code: 128,
				stderr: "fatal: bad config line 3 in file .git/config\n",
			},
			{
				when: ["config", "--get", "branch.topic.remote"],
				stdout: "fork\n",
			},
			{
				when: ["config", "--get", "branch.topic.merge"],
				stdout: "refs/heads/main\n",
			},
		]);

		const outcome = await checkedPush(exec, { remote: "origin" });

		expect(outcome).toMatchObject({
			kind: "published",
			tracked: false,
			untracked:
				"could not read branch.topic.remote: fatal: bad config line 3 in file .git/config",
		});
		const said = calls.map((call) => call.args.join(" "));
		expect(
			said.some((line) => line.endsWith("config branch.topic.remote origin")),
			"it writes no remote over one it could not read",
		).toBe(false);
		expect(
			said.some((line) => line.includes("--unset")),
			"it unsets nothing it could not read",
		).toBe(false);
	});

	it("puts back an upstream setting that was empty as empty", async () => {
		const { exec, calls } = upstreamFailing([
			{ when: ["config", "--get", "branch.topic.remote"], stdout: "\n" },
			{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
		]);

		await checkedPush(exec);

		const restored = calls.find((call) =>
			call.args.join(" ").includes("config --local branch.topic.remote"),
		)?.args;
		expect(restored?.slice(-2)).toEqual(["branch.topic.remote", ""]);
		expect(
			calls.some((call) =>
				call.args.join(" ").endsWith("--unset branch.topic.remote"),
			),
			"an empty remote setting is not unset",
		).toBe(false);
	});

	it("says a checked push that changed nothing could not be tracked", async () => {
		const { exec } = upstreamFailing(
			[
				{ when: ["config", "--get", "branch.topic.remote"], code: 1 },
				{ when: ["config", "--get", "branch.topic.merge"], code: 1 },
			],
			{ when: ["push"], stderr: "Everything up-to-date\n" },
		);

		const outcome = await checkedPush(exec);

		expect(outcome).toEqual({
			kind: "already-there",
			branch: "topic",
			remote: "origin",
			untracked: "error: could not lock config file .git/config",
		});
	});

	it("refuses when the branch moved while its check ran", async () => {
		// A check that commits, as a formatter can, leaves a head nothing
		// judged; pushing the branch then would publish it unchecked.
		const replies = ahead.map((reply) => ({ ...reply }));
		const { exec, calls } = fakeExec(replies);
		const { checks } = checksOf(CHECK);
		const runCheck = async () => {
			const head = replies.find((reply) =>
				reply.when.includes("refs/heads/topic"),
			);
			if (head) head.stdout = "3333333333333333333333333333333333333333\n";
			return { code: 0, stdout: "", stderr: "" };
		};

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(
			pushed(calls),
			"a branch that moved while its check ran is not pushed",
		).toBe(false);
		expect(outcome).toMatchObject({ kind: "refused", branch: "topic" });
		if (outcome.kind !== "refused") return;
		expect(outcome.reason).toContain("moved while its push check ran");
	});

	it("runs no check where none may run, pushes, and says why", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);
		const { runCheck, ran } = runEnding({ code: 0 });

		const outcome = await createGitPublisher({
			exec,
			checks,
			runCheck,
			unrunnable: "this session is fenced",
		}).push(TREE);

		expect(ran).toEqual([]);
		expect(pushed(calls), "it pushed with no check to run").toBe(true);
		expect(outcome).toMatchObject({
			kind: "published",
			unchecked: "this session is fenced",
		});
		expect(outcome).not.toHaveProperty("checked");
	});

	it("runs no check when the remote already holds what is pushed", async () => {
		// A push with nothing new costs nothing, and a check would make
		// it cost minutes.
		const { exec } = fakeExec([
			...treeHolding(HEAD).slice(0, -1),
			{ when: ["push"], stdout: "Everything up-to-date\n" },
		]);
		const { checks } = checksOf(CHECK);
		const { runCheck, ran } = runEnding({ code: 1 });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(ran).toEqual([]);
		expect(outcome).toMatchObject({ kind: "already-there" });
	});

	it("checks what the remote lacks, though the tree's own ref says it holds it", async () => {
		// A command in the tree can write its tracking ref, and one set to
		// the head would otherwise push what no check saw.
		const { exec } = fakeExec(
			treeHolding(HEAD, "2222222222222222222222222222222222222222"),
		);
		const { checks } = checksOf(CHECK);
		const { runCheck, ran } = runEnding({ code: 1 });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(ran).toHaveLength(1);
		expect(outcome).toMatchObject({ kind: "refused" });
	});

	it("checks when the remote can't be read", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["--dry-run"], code: 128, stderr: "fatal: unreachable\n" },
			...treeHolding(HEAD),
		]);
		const { checks } = checksOf(CHECK);
		const { runCheck, ran } = runEnding({ code: 1 });

		const outcome = await createGitPublisher({ exec, checks, runCheck }).push(
			TREE,
		);

		expect(ran).toHaveLength(1);
		expect(outcome).toMatchObject({ kind: "refused" });
		expect(
			pushed(calls),
			"a failed check withholds the push, though the remote couldn't be read",
		).toBe(false);
	});

	it("asks no remote where no check may run", async () => {
		const { exec, calls } = fakeExec(ahead);
		const { checks } = checksOf(CHECK);

		await createGitPublisher({
			exec,
			checks,
			unrunnable: "this session is fenced",
		}).push(TREE);

		expect(
			calls.some((call) => call.args.includes("--dry-run")),
			"no remote is asked where no check may run",
		).toBe(false);
	});
});
