/**
 * The sweep weighing a claimed tree the node says lesser, in a real
 * repository (../support/sweep-live.ts): the node holds no record of
 * the tree's session having left, so the machine looks for a sign of
 * it itself, in the handovers of the quests that list the tree, and
 * takes the tree only where it finds none.
 */

import { existsSync } from "node:fs";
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

/** What kept a claimed tree on a branch no remote holds before. */
const CLAIMED = "its quest claims it, and no remote holds its branch";

/** A record's line of `tree`, said lesser by itself, its one session ended. */
function lesser(tree: string): ClaimSaid {
	return {
		claim: "a-record.json",
		tree,
		is: "lesser",
		from: ["a-record.json"],
		sessions: new Map([["finished", { is: "ended", by: ["own"] }]]),
	};
}

/**
 * A tree two quests claim until spent, cut for a session that ended,
 * on a branch with a commit no remote holds, left alone two days, which
 * the node says lesser.
 */
async function lesserAndLeft() {
	const made = await setUp();
	const tree = await landed(made.cut, "lesser-work");
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	await settle(tree);
	const record = made.memory.recall().find((one) => one.path === tree);
	if (record === undefined) throw new Error("the tree has no record");
	made.memory.remember({ ...record, sessions: ["finished"] });
	/** Sweep with whatever of `more` weighs a session that left. */
	const sweep = (more: Partial<SweepDeps> = {}) =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [],
				claimedBy: new Map([[tree, ["QEST-ONE", "QEST-TWO"]]]),
			},
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			// Only a runner that paces its removals takes an unpushed tree.
			betweenIdleTakes: async () => {},
			nodeStands: async () => ({
				stands: new Map([["finished", "ended" as const]]),
				answers: [[lesser(tree)]],
			}),
			leftAlive: async () => new Set<string>(),
			...more,
		});
	return { made, tree, sweep };
}

describe("a sweep weighing a claimed tree the node says lesser", () => {
	it("takes it where no sign of its session leaving is found", async () => {
		const { made, tree, sweep } = await lesserAndLeft();
		const commit = (await git(tree, "rev-parse", "HEAD")).trim();

		const outcome = await sweep({ leftUnseen: () => undefined });

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), "the weighed tree is taken").toBe(false);
		expect(
			(await git(made.main, "rev-parse", "lesser-work")).trim(),
			"its branch keeps its commit",
		).toBe(commit);
		expect(outcome.node?.spent).toBe(1);
	});

	it("asks of its session with every quest that lists it", async () => {
		const { sweep } = await lesserAndLeft();
		const asked: string[] = [];

		await sweep({
			leftUnseen: (session, quests) => {
				asked.push(`${session} in ${quests.join(" and ")}`);
				return undefined;
			},
		});

		expect(new Set(asked)).toEqual(
			new Set(["finished in QEST-ONE and QEST-TWO"]),
		);
	});

	it("keeps it as claimed by what the weighing says, and says so", async () => {
		const { tree, sweep } = await lesserAndLeft();

		const outcome = await sweep({
			leftUnseen: () => "a handover here names the session",
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.unspent).toEqual({
			"a handover here names the session": 1,
		});
		expect(outcome.node?.spent).toBeUndefined();
		expect(existsSync(tree), "the tree stands").toBe(true);
	});

	it("keeps it as claimed where nothing weighs, as before", async () => {
		const { tree, sweep } = await lesserAndLeft();

		const outcome = await sweep();

		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.unspent).toEqual({
			"the node says lesser of a record of it": 1,
		});
	});

	// A carry may begin between the sweep's first look and the take.
	it("weighs it afresh as it is about to go, and keeps it by a sign since", async () => {
		const { tree, sweep } = await lesserAndLeft();
		let looks = 0;

		const outcome = await sweep({
			leftUnseen: () => {
				looks += 1;
				return looks === 1 ? undefined : "a handover here names the session";
			},
		});

		expect(outcome.node?.spent, "the first look did count it spent").toBe(1);
		expect(looks, "and it was looked at again").toBeGreaterThan(1);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), "the tree stands").toBe(true);
	});
});
