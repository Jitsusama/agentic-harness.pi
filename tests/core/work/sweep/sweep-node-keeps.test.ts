/**
 * The sweep keeping an ended tree by the node's word of its session, in
 * a real repository (../support/sweep-live.ts): a session carried to
 * another machine is on no mesh of this one, and its trees went a day
 * after it left.
 */

import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Standing } from "../../../../lib/core/work/node-stands.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import { git } from "../../../support/git-fixture.ts";
import { IDLE, leaveAlone } from "../support/idle-worktree.ts";
import { disposeAll, exec, machine, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

/** A repository with a merged tree cut for each of `sessions`. */
async function cutFor(sessions: readonly string[]) {
	const made = await setUp();
	const trees: Record<string, string> = {};
	for (const session of sessions) {
		const tree = await made.cut(session, ["-b", session, "@", "main"]);
		const record = made.memory.recall().find((one) => one.path === tree);
		if (record !== undefined) {
			made.memory.remember({ ...record, sessions: [session] });
		}
		trees[session] = tree;
	}
	/** How many times a sweep asked the node how sessions stand. */
	const asked = { times: 0 };
	/** Sweep with a node saying `given`, and a handover marking `marked`. */
	const sweep = (
		given: Record<string, Standing>,
		marked: readonly string[] = [],
		unread?: string,
		more: Partial<SweepDeps> = {},
	) =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: [],
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			nodeStands: async () => {
				asked.times += 1;
				return {
					stands: new Map(Object.entries(given)),
					...(unread === undefined ? {} : { unread }),
				};
			},
			leftAlive: async () => new Set(marked),
			...more,
		});
	return { made, trees, sweep, asked };
}

describe("a sweep told how the node says sessions stand", () => {
	it("keeps the tree of a session carried away, and takes an ended one's", async () => {
		const { trees, sweep } = await cutFor(["carried-off", "finished"]);

		const outcome = await sweep({
			"carried-off": "carried",
			finished: "ended",
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([trees.finished]);
		expect(
			existsSync(trees["carried-off"] ?? ""),
			"the carried session's tree stands",
		).toBe(true);
		expect(outcome.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 1,
			marked: 0,
			unknownAsBefore: 0,
		});
	});

	it("keeps one the node says nothing of where a handover marks it, and judges the rest as before", async () => {
		const { trees, sweep } = await cutFor(["left-alive", "long-ago"]);

		const outcome = await sweep(
			{ "left-alive": "unknown", "long-ago": "unknown" },
			["left-alive"],
		);

		expect(outcome.taken.map((one) => one.path)).toEqual([trees["long-ago"]]);
		expect(
			existsSync(trees["left-alive"] ?? ""),
			"the marked session's tree stands",
		).toBe(true);
		expect(outcome.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 0,
			marked: 1,
			unknownAsBefore: 1,
		});
	});

	it("takes what it took before where the node wasn't read, saying why", async () => {
		const { trees, sweep } = await cutFor(["carried-off"]);

		const outcome = await sweep({}, ["carried-off"], "no reader is here");

		expect(outcome.taken.map((one) => one.path)).toEqual([
			trees["carried-off"],
		]);
		expect(outcome.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 0,
			marked: 0,
			unknownAsBefore: 0,
			unread: "no reader is here",
		});
	});

	it("keeps one the node's word keeps from the idle rules too, however long unused", async () => {
		const { made, trees, sweep } = await cutFor(["carried-off"]);
		const tree = trees["carried-off"] ?? "";
		// Pushed, clean and a day unused: what the idle rules take from a
		// session still open, and what the ended rules take once settled.
		await git(tree, "commit", "-q", "--allow-empty", "-m", "work");
		await git(tree, "push", "-q", "origin", "carried-off");
		await leaveAlone(made, tree, IDLE, ["carried-off"]);

		const outcome = await sweep({ "carried-off": "carried" }, [], undefined, {
			busyAmong: async () => new Set(),
		});

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), "the carried session's tree stands").toBe(true);
		expect(outcome.node?.carried).toBe(1);
	});

	it("asks the node once a run, and not again as a claimed tree goes", async () => {
		const { trees, sweep, asked } = await cutFor(["finished"]);
		const tree = trees.finished ?? "";

		const outcome = await sweep({ finished: "ended" }, [], undefined, {
			claims: { held: [], untilSpent: [tree], idleMayTake: [] },
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(asked.times, "the node was asked as the run began").toBe(1);
	});
});
