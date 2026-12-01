/**
 * What the idle worktree cases stand on: worktrees a live session left
 * pushed and alone for a while, and a sweep run while that session is open
 * and nothing works in any tree.
 */

import { utimesSync } from "node:fs";
import { join } from "node:path";
import type { SweepDeps } from "../../../../lib/core/work/sweep.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { IDLE_WORKTREE_MS } from "../../../../lib/core/work/sweep-idle.ts";
import { git } from "../../../support/git-fixture.ts";
import { exec, machine, RUNNING, type setUp } from "./sweep-live.ts";

/** The session a live tree's record names, which is still open. */
export const OPEN_SESSION = "01open-session";

/** Past the worktree idle window by a minute. */
export const IDLE = IDLE_WORKTREE_MS + 60_000;

/** An hour, in milliseconds. */
export const HOUR = 60 * 60 * 1000;

export type Setup = Awaited<ReturnType<typeof setUp>>;

/**
 * A worktree on `branch`, held by {@link RUNNING} for the open session,
 * with a commit pushed to origin's branch of that name, left alone `ago`
 * milliseconds: its record's use, its record file, its folder and its git.
 */
export async function pushedAndLeft(
	setup: Setup,
	branch: string,
	ago: number,
): Promise<{ tree: string; commit: string }> {
	const tree = await setup.cut(branch, ["-b", branch, "@", "main"], [RUNNING]);
	await git(tree, "commit", "-q", "--allow-empty", "-m", `work on ${branch}`);
	await git(tree, "push", "-q", "origin", branch);
	const commit = (await git(tree, "rev-parse", "HEAD")).trim();
	await leaveAlone(setup, tree, ago);
	return { tree, commit };
}

/**
 * Date a held tree's record, record file, git and folder `ago` back,
 * its record naming `sessions`.
 */
export async function leaveAlone(
	setup: Setup,
	tree: string,
	ago: number,
	sessions: readonly string[] = [OPEN_SESSION],
): Promise<void> {
	const record = setup.memory.recall().find((one) => one.path === tree);
	if (record === undefined) throw new Error(`${tree} has no record`);
	setup.memory.remember({
		...record,
		sessions: [...sessions],
		usedAt: Date.now() - ago,
	});
	const then = new Date(Date.now() - ago);
	const file = join(
		setup.state,
		"cut",
		`${record.identity.key.replaceAll("/", "-")}.json`,
	);
	utimesSync(file, then, then);
	await untouchedFor(tree, ago);
}

/** Date the files a tree's git moves, and its folder, `ago` back. */
export async function untouchedFor(tree: string, ago: number): Promise<void> {
	const then = new Date(Date.now() - ago);
	const gitDir = (await git(tree, "rev-parse", "--absolute-git-dir")).trim();
	for (const one of ["HEAD", "index", join("logs", "HEAD")]) {
		utimesSync(join(gitDir, one), then, then);
	}
	utimesSync(tree, then, then);
}

/** Sweep where the open session is live and nothing works in any tree. */
export function sweepWhileOpen(
	setup: Setup,
	known: Partial<
		Pick<
			SweepDeps,
			| "awake"
			| "betweenIdleTakes"
			| "busyAmong"
			| "claims"
			| "exec"
			| "idleTakes"
			| "liveSessions"
			| "memory"
		>
	> = {},
) {
	return sweepEndedTrees({
		exec,
		memory: setup.memory,
		claims: [],
		lockPath: setup.lockPath,
		facts: machine,
		liveSessions: async () => new Set([OPEN_SESSION]),
		busyAmong: async () => new Set(),
		...known,
	});
}

/** Whether the main checkout still has `branch`, and at what. */
export async function branchAt(
	main: string,
	branch: string,
): Promise<string | undefined> {
	try {
		return (
			await git(main, "rev-parse", "--verify", "-q", `refs/heads/${branch}`)
		).trim();
	} catch {
		// git exits 1 for a ref that isn't there.
		return undefined;
	}
}
