/**
 * The turns the sweep gives the other providers' ended trees, as World's
 * are: those never judged first, then the least recently judged. The
 * file that keeps them is tested in `sweep-turns.test.ts`.
 */

import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	listedByKey,
	machineWithUs,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

type Setup = Awaited<ReturnType<typeof setUp>>;

/**
 * What one judgement spends in these cases, and all a run has: short
 * of a slow judging, whose keep is remembered and asked nothing again
 * (`sweep-others-slow.test.ts`), so each turn here is asked.
 */
const TURN = 10_000;

/** Other providers' trees under `keys`, each left alone two days. */
function settledTrees(setup: Setup, keys: readonly string[]): string[] {
	return keys.map((key) => {
		const tree = setup.elsewhereTree(key);
		settleFolder(tree);
		return tree;
	});
}

/**
 * Sweeps of `setup`, each with the time that one judgement through
 * `provider` spends, its clock moving that far a judgement, the first
 * `failing` asks for the providers failing.
 */
function boundedRuns(
	setup: Setup,
	provider: (held: HeldTree) => Promise<string | undefined>,
	failing = 0,
) {
	let clock = 0;
	let asked = 0;
	const judging: TreeProvider = {
		...elsewhere(undefined),
		whyKept: async (held) => {
			clock += TURN;
			return await provider(held);
		},
	};
	const started = Date.now();
	return () =>
		sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => {
				asked += 1;
				if (asked <= failing) throw new Error("no providers today");
				return [judging];
			},
			awake: () => clock,
			// Apart by the run, as the turns are told apart by when.
			now: () => started + clock,
			stopsJudgingAt: clock + TURN,
		});
}

/** The paths a run judged and kept or took. */
function judgedBy(outcome: {
	kept: readonly { path: string }[];
	taken: readonly { path: string }[];
}): string[] {
	return [...outcome.kept, ...outcome.taken].map((one) => one.path);
}

describe("an ended tree another provider cut", () => {
	// World's provider puts a tree's changes aside to free it only where
	// the sweep says so: it is asked of a live session's snapshot too.
	it("is judged by its provider told that every session of it has ended", async () => {
		const setup = await setUp();
		listedByKey(setup);
		settledTrees(setup, ["a-tree"]);
		const told: unknown[] = [];
		const judging: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async (_, options) => {
				told.push(options);
				return "its provider keeps it";
			},
		};

		await sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => [judging],
		});

		expect(told).toEqual([{ ended: true }]);
	});
});

describe("the other providers' trees, judged in turn", () => {
	it("judges first, in its next run, a tree a bounded run left unjudged behind one it kept", async () => {
		// In the broker's order, each run judged the kept tree at its front
		// again and ran out before the spent one behind it, for good.
		const setup = await setUp();
		listedByKey(setup);
		const [kept, spent] = settledTrees(setup, ["a-kept", "b-spent"]);
		const run = boundedRuns(setup, async (held) =>
			held.path === kept ? "its provider keeps it" : undefined,
		);

		const first = await run();
		const second = await run();

		expect(judgedBy(first), "the first run judged the first listed").toEqual([
			kept,
		]);
		expect(first.othersLeft, "the first run left one").toBe(1);
		expect(
			second.taken.map((one) => one.path),
			"the next run took the tree never judged",
		).toEqual([spent]);
		expect(existsSync(kept ?? ""), "the kept tree stands").toBe(true);
	});

	it("judges next the tree judged longest ago, once every tree has had a turn", async () => {
		const setup = await setUp();
		listedByKey(setup);
		const trees = settledTrees(setup, ["a", "b", "c"]);
		const run = boundedRuns(setup, async () => "its provider keeps it");

		const judged: string[][] = [];
		for (let turn = 0; turn < 4; turn += 1) judged.push(judgedBy(await run()));

		expect(judged, "the turns went round in the order they were taken").toEqual(
			[[trees[0]], [trees[1]], [trees[2]], [trees[0]]],
		);
	});

	it("gives a tree whose judging threw its turn, so the next run judges the one behind it", async () => {
		// Kept at no turn, it went first in every run, and failed each.
		const setup = await setUp();
		listedByKey(setup);
		const [failing, behind] = settledTrees(setup, ["a-failing", "b-behind"]);
		const run = boundedRuns(setup, async () => "its provider keeps it", 1);

		await expect(run(), "the fault went unsaid").rejects.toThrow(
			"no providers today",
		);
		const next = await run();

		expect(
			next.kept.map((one) => one.path),
			"the next run judged the failed tree first again",
		).toEqual([behind]);
		expect(next.kept.map((one) => one.path)).not.toContain(failing);
	});
});
