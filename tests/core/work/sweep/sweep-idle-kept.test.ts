/**
 * The idle worktrees a sweep kept, passed over by the next sweep while
 * nothing their keeping rested on has moved, and judged again once
 * something has: their git or folder, their lock or stash, their branch
 * on origin, or origin's trunk coming to hold their head; or once the
 * verdict lapses. A keep git didn't answer for is never remembered.
 * Against a real repository and remote, as the other idle worktree
 * cases are.
 */

import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { spawnExec } from "../../../../lib/core/exec/spawn.ts";
import {
	IDLE_KEPT,
	unanswered,
	VERDICT_LASTS_MS,
} from "../../../../lib/core/work/sweep-idle-kept.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	IDLE,
	leaveAlone,
	pushedAndLeft,
	type Setup,
	sweepWhileOpen,
} from "../support/idle-worktree.ts";
import { disposeAll, exec, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

/** An exec counting the statuses asked of `tree`, a judgement's last read. */
function countingStatuses(tree: string): { exec: Exec; asked: () => number } {
	let asked = 0;
	return {
		exec: async (command, args) => {
			if (args.includes("status") && args.includes(tree)) asked += 1;
			return await exec(command, args);
		},
		asked: () => asked,
	};
}

/** The main checkout `tree` was cut from. */
async function checkoutOf(tree: string): Promise<string> {
	const common = await git(
		tree,
		"rev-parse",
		"--path-format=absolute",
		"--git-common-dir",
	);
	return dirname(common.trim());
}

/** A live session's tree, pushed and then given a commit only it has. */
async function aheadOfOrigin(setup: Setup, branch: string): Promise<string> {
	const { tree } = await pushedAndLeft(setup, branch, IDLE);
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	await leaveAlone(setup, tree, IDLE);
	return tree;
}

/** A live session's tree, pushed, with an untracked file in it. */
async function withNotes(setup: Setup, branch: string): Promise<string> {
	const { tree } = await pushedAndLeft(setup, branch, IDLE);
	writeFileSync(join(tree, "notes"), "mine\n");
	await leaveAlone(setup, tree, IDLE);
	return tree;
}

/** Sweeps once more, showing the tree it kept before passed over. */
async function stoodOnce(setup: Setup): Promise<void> {
	const outcome = await sweepWhileOpen(setup);
	expect(outcome.idleStood, "the kept tree passed over before").toBe(1);
	expect(outcome.taken, "nothing taken before it moved").toEqual([]);
}

describe("remembering the idle worktrees a sweep kept", () => {
	it("judges a kept one once, passing it over unjudged while nothing it rests on moves", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "untracked", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		const first = countingStatuses(tree);
		await sweepWhileOpen(setup, { exec: first.exec });
		const second = countingStatuses(tree);

		const outcome = await sweepWhileOpen(setup, { exec: second.exec });

		expect(first.asked(), "the first sweep judges it").toBe(1);
		expect(second.asked(), "the second sweep didn't ask its status").toBe(0);
		expect(outcome.idleStood, "the trees passed over as kept before").toBe(1);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("asks git nothing the fence's guard would let by unchecked", async () => {
		// The guard runs a call naming `--git-dir` as its caller chose,
		// without checking the tree's own git file.
		const setup = await setUp();
		await withNotes(setup, "stamped");
		const asked: string[][] = [];
		const recording: Exec = async (command, args) => {
			asked.push([...args]);
			return await exec(command, args);
		};

		await sweepWhileOpen(setup, { exec: recording });
		await sweepWhileOpen(setup, { exec: recording });

		const unchecked = asked.filter((args) =>
			args.some((arg) => arg === "--git-dir" || arg.startsWith("--git-dir=")),
		);
		expect(unchecked, "calls the guard passes unchecked").toEqual([]);
	});

	it("judges one again once its folder moves, taking it when what kept it is gone", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "cleaned", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		rmSync(join(tree, "notes"));
		await leaveAlone(setup, tree, IDLE + 60_000);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once its own branch moves on origin, taking it once origin holds its head", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "pushed-later");
		const main = await checkoutOf(tree);
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "push", "-q", "origin", `${head}:refs/heads/pushed-later`);
		await git(main, "fetch", "-q", "origin");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.remote)).toEqual([
			"origin/pushed-later",
		]);
	});

	it("judges one again once origin's trunk comes to hold its head, though its own branch never moved", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "merged-later");
		const main = await checkoutOf(tree);
		await git(main, "remote", "set-head", "origin", "main");
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "push", "-q", "origin", `${head}:refs/heads/main`);
		await git(main, "fetch", "-q", "origin");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges every one again when what it remembered can't be read whole", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "torn", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		const file = join(dirname(setup.lockPath), IDLE_KEPT);
		expect(existsSync(file), `the first sweep remembered: ${file}`).toBe(true);
		writeFileSync(file, '{"');
		const again = countingStatuses(tree);

		const outcome = await sweepWhileOpen(setup, { exec: again.exec });

		expect(again.asked(), "the sweep asks its status again").toBe(1);
		expect(outcome.idleStood).toBeUndefined();
	});

	it("judges one again once origin's main holds its head, with no origin HEAD set", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "merged-headless");
		const main = await checkoutOf(tree);
		// As a remote added and then fetched is left.
		await git(main, "remote", "set-head", "origin", "--delete");
		const headless = await exec("git", [
			"-C",
			main,
			"rev-parse",
			"--quiet",
			"--verify",
			"refs/remotes/origin/HEAD",
		]);
		expect(headless.code, "origin has a HEAD set").not.toBe(0);
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		// The push moves origin/main here; a fetch would set origin's
		// HEAD again, as git has since 2.48.
		await git(main, "push", "-q", "origin", `${head}:refs/heads/main`);
		const still = await exec("git", [
			"-C",
			main,
			"rev-parse",
			"--quiet",
			"--verify",
			"refs/remotes/origin/HEAD",
		]);
		expect(still.code, "the push set origin's HEAD").not.toBe(0);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once a stash on its branch is dropped from below the top", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "stashed", IDLE);
		const main = await checkoutOf(tree);
		writeFileSync(join(tree, "draft"), "mine\n");
		await git(tree, "stash", "push", "-q", "-u", "-m", "draft");
		writeFileSync(join(main, "other"), "theirs\n");
		await git(main, "stash", "push", "-q", "-u", "-m", "other");
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		await git(main, "stash", "drop", "-q", "stash@{1}");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once it is unlocked", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "locked", IDLE);
		const main = await checkoutOf(tree);
		await git(main, "worktree", "lock", tree);
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		await git(main, "worktree", "unlock", tree);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once its verdict has lapsed, though nothing it rests on moved", async () => {
		const setup = await setUp();
		const tree = await withNotes(setup, "lapsed");
		await sweepWhileOpen(setup);
		const file = join(dirname(setup.lockPath), IDLE_KEPT);
		const kept = JSON.parse(readFileSync(file, "utf8")) as Record<
			string,
			{ at: number }
		>;
		for (const verdict of Object.values(kept)) {
			verdict.at = Date.now() - VERDICT_LASTS_MS - 60_000;
		}
		writeFileSync(file, JSON.stringify(kept));
		const again = countingStatuses(tree);

		const outcome = await sweepWhileOpen(setup, { exec: again.exec });

		expect(again.asked(), "the sweep asks its status again").toBe(1);
		expect(outcome.idleStood).toBeUndefined();
	});

	it("remembers no keep git didn't answer for, taking the tree once it does", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "unanswered", IDLE);
		const cutOff: Exec = async (command, args) =>
			args.includes("status") && args.includes(tree)
				? { code: 124, stdout: "", stderr: "git ran past its clock" }
				: await exec(command, args);
		const first = await sweepWhileOpen(setup, { exec: cutOff });
		expect(first.taken, "a tree whose status went unread was taken").toEqual(
			[],
		);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once origin's trunk, named other than main, comes to hold its head", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "merged-to-develop");
		const main = await checkoutOf(tree);
		await git(main, "push", "-q", "origin", "HEAD:refs/heads/develop");
		await git(main, "fetch", "-q", "origin");
		await git(main, "remote", "set-head", "origin", "develop");
		await sweepWhileOpen(setup);
		await stoodOnce(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "push", "-q", "origin", `${head}:refs/heads/develop`);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("remembers nothing once another sweep took its lock", async () => {
		const setup = await setUp();
		const tree = await withNotes(setup, "lock-lost");
		let tookOver = false;
		const takenOver: Exec = async (command, args) => {
			if (args.includes("status") && args.includes(tree)) {
				tookOver = true;
				// Another sweep's lock is a new file where this one's stood.
				renameSync(setup.lockPath, `${setup.lockPath}.aside`);
				writeFileSync(setup.lockPath, "1");
			}
			return await exec(command, args);
		};

		await sweepWhileOpen(setup, { exec: takenOver });

		const file = join(dirname(setup.lockPath), IDLE_KEPT);
		expect(tookOver, "the tree was never judged, so the lock never went").toBe(
			true,
		);
		expect(existsSync(file), `a sweep without its lock wrote ${file}`).toBe(
			false,
		);
	});

	it("writes what it judged as it goes, once half a minute has passed", async () => {
		const setup = await setUp();
		const first = await withNotes(setup, "judged-first");
		await leaveAlone(setup, first, IDLE + 60_000);
		const second = await withNotes(setup, "judged-second");
		const file = join(dirname(setup.lockPath), IDLE_KEPT);
		let clock = 0;
		let heldBySecond: string | undefined;
		const slow: Exec = async (command, args) => {
			if (args.includes("status") && args.includes(first)) clock += 31_000;
			if (args.includes("status") && args.includes(second)) {
				heldBySecond = existsSync(file) ? readFileSync(file, "utf8") : "";
			}
			return await exec(command, args);
		};

		await sweepWhileOpen(setup, { exec: slow, awake: () => clock });

		expect(
			heldBySecond,
			"what was written before the second was judged",
		).toContain(JSON.stringify(first).slice(1, -1));
	});
});

describe("what counts as git not answering", () => {
	const said = (code: number, stderr = "") => ({ code, stdout: "", stderr });

	it("counts a read cut off by its clock, a stop or its output's bound", async () => {
		const clocked = await spawnExec({ timeoutMs: 50 })("tail", [
			"-f",
			"/dev/null",
		]);
		const stopped = await spawnExec({ signal: AbortSignal.abort() })(
			"true",
			[],
		);
		const bounded = await spawnExec({ maxOutputChars: 10 })("seq", ["100000"]);

		expect(
			[clocked, stopped, bounded].map(unanswered),
			`answered: ${JSON.stringify([clocked.code, stopped.code, bounded.code])}`,
		).toEqual([true, true, true]);
	});

	it("counts one killed by a signal, or never started", async () => {
		const killed = await spawnExec()("sh", ["-c", "kill -KILL $$"]);
		const unstarted = await spawnExec()("/no/such/git", ["status"]);

		expect(unanswered(killed), `answered: ${JSON.stringify(killed)}`).toBe(
			true,
		);
		expect(
			unanswered(unstarted),
			`answered: ${JSON.stringify(unstarted)}`,
		).toBe(true);
	});

	it("counts git's own failures as answers", () => {
		const failures = [
			said(1),
			said(1, "error: pathspec 'spawn' did not match any file\n"),
			said(128, "fatal: not a git repository\n"),
		];

		expect(failures.map(unanswered), "a failure git said read as none").toEqual(
			[false, false, false],
		);
	});
});
