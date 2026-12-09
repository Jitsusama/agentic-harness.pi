/**
 * The sweep judging a tree a quest claims until spent as one nobody
 * claims, once the node's word counts it spent, in a real repository
 * (../support/sweep-live.ts): a quest's claim kept every ended session's
 * unpushed tree for as long as the quest lived.
 */

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ClaimSaid } from "../../../../lib/core/work/node-frees.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	machine,
	settle,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The words a node says an end was noted by where it watched it leave. */
const WATCHED = ["own", "seen", "leaving"];

/** What kept a claimed tree on a branch no remote holds before. */
const CLAIMED = "its quest claims it, and no remote holds its branch";

/** A record's line of `tree`, whose one session ended as `by` says. */
function line(
	tree: string,
	is: string,
	by: readonly string[] = WATCHED,
): ClaimSaid {
	return {
		claim: "a-record.json",
		tree,
		is,
		sessions: new Map([["finished", { is: "ended", by }]]),
	};
}

/**
 * A tree its quest claims until spent, cut for a session that ended,
 * on a branch with a commit no remote holds, left alone two days.
 */
async function claimedAndLeft() {
	const made = await setUp();
	const tree = await landed(made.cut, "claimed-work");
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	await settle(tree);
	const record = made.memory.recall().find((one) => one.path === tree);
	if (record === undefined) throw new Error("the tree has no record");
	made.memory.remember({ ...record, sessions: ["finished"] });
	/** Sweep with a node whose answers are `said`, or left out for `why`. */
	const sweep = (
		said: readonly ClaimSaid[] | string,
		more: Partial<SweepDeps> = {},
	) =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: { held: [], untilSpent: [tree], idleMayTake: [] },
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			// Only a runner that paces its removals takes an unpushed tree.
			betweenIdleTakes: async () => {},
			nodeStands: async () => ({
				stands: new Map([["finished", "ended" as const]]),
				...(typeof said === "string" ? { unfreed: said } : { answers: [said] }),
			}),
			leftAlive: async () => new Set<string>(),
			...more,
		});
	return { made, tree, record, sweep };
}

describe("a sweep told which claimed trees the node counts spent", () => {
	it("takes a claimed tree the node frees, as one nobody claims goes", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		const commit = (await git(tree, "rev-parse", "HEAD")).trim();

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), "the spent tree is taken").toBe(false);
		expect(
			(await git(made.main, "rev-parse", "claimed-work")).trim(),
			"its branch keeps its commit",
		).toBe(commit);
		expect(outcome.node?.spent).toBe(1);
	});

	it("keeps it as claimed where the node's answers are left out, and says why", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep("the node's reader isn't the machine's own");

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.unfreed).toBe(
			"the node's reader isn't the machine's own",
		);
		expect(outcome.node?.spent).toBeUndefined();
	});

	it("keeps it as claimed where the node says lesser, or an end it only inferred", async () => {
		const lesser = await claimedAndLeft();
		const inferred = await claimedAndLeft();

		const first = await lesser.sweep([line(lesser.tree, "lesser")]);
		const second = await inferred.sweep([
			line(inferred.tree, "free", ["own", "seen"]),
		]);

		expect(first.kept).toEqual([{ path: lesser.tree, why: CLAIMED }]);
		expect(second.kept).toEqual([{ path: inferred.tree, why: CLAIMED }]);
	});

	it("keeps a freed tree holding a file no commit has, as one nobody claims is kept", async () => {
		const { tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "notes.txt"), "only here\n");

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "it has uncommitted changes, which exist nowhere else",
			},
		]);
	});

	it("keeps a freed tree whose record gained a session since the node was asked", async () => {
		const { made, tree, record, sweep } = await claimedAndLeft();
		let gained = false;

		const outcome = await sweep([line(tree, "free")], {
			// Its branch's stashes are read once the node has answered and
			// before the tree's record is locked for the take.
			exec: async (command, args) => {
				if (!gained && args.includes("stash")) {
					gained = true;
					made.memory.remember({
						...record,
						sessions: ["finished", "came-since"],
					});
				}
				return exec(command, args);
			},
		});

		expect(gained, "a session was recorded as the sweep ran").toBe(true);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "its record names a session the node wasn't asked of",
			},
		]);
		expect(existsSync(tree), "the tree stands").toBe(true);
	});
});
