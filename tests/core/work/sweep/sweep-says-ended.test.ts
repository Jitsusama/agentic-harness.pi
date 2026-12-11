/**
 * What the sweep tells another provider of a tree whose sessions it
 * read as ended, at its judging and at its release: that they ended,
 * only where that reading is the sweep's whole test. World's provider
 * puts a tree's uncommitted work aside to free it on that word alone.
 */

import { rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { TreeProvider } from "../../../../lib/core/work/broker.ts";
import {
	PUSHED_SETTLE_MS,
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	machineWithUs,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

type Setup = Awaited<ReturnType<typeof setUp>>;

/** A node that was read, and says nothing of any session. */
const READ: Pick<SweepDeps, "nodeStands"> = {
	nodeStands: async () => ({ stands: new Map() }),
};

/** A key as a snapshot's record has it: pinned to a whole commit. */
const PIN = `snapshot-world-${"a".repeat(40)}`;

/**
 * A sweep of `setup` through a provider that calls every tree spent,
 * with what it was told of each tree's sessions having ended: at its
 * judging, then at its release where it came to one.
 */
async function toldBy(setup: Setup, more: Partial<SweepDeps>) {
	const told: { at: string; ended: boolean | undefined }[] = [];
	const provider: TreeProvider = {
		...elsewhere(undefined),
		whyKept: async (_, options) => {
			told.push({ at: "judging", ended: options?.ended });
			return undefined;
		},
		release: async (held, options) => {
			told.push({ at: "release", ended: options?.ended });
			rmSync(held.path, { recursive: true, force: true });
		},
	};
	await sweepEndedTrees({
		exec,
		memory: setup.memory,
		claims: [],
		lockPath: setup.lockPath,
		facts: machineWithUs,
		busyAmong: async () => new Set(),
		providers: () => [provider],
		...more,
	});
	return told;
}

/** A tree of another provider's, its sessions ended, left alone two days. */
function endedTree(setup: Setup, key = "a-tree"): string {
	const tree = setup.elsewhereTree(key);
	settleFolder(tree);
	return tree;
}

describe("an ended tree another provider cut", () => {
	it("is judged and released by its provider told that its sessions ended, in a run that read the node", async () => {
		const setup = await setUp();
		endedTree(setup);

		expect(await toldBy(setup, READ)).toEqual([
			{ at: "judging", ended: true },
			{ at: "release", ended: true },
		]);
	});

	// A parked or carried session's tree is kept by the node's word
	// alone, so such a run can't tell one from an ended one.
	it.each([
		[
			"couldn't read the node",
			{
				nodeStands: async () => ({
					stands: new Map(),
					unread: "the node didn't answer",
				}),
			},
		],
		[
			"had its read of the node fail",
			{
				nodeStands: async () => {
					throw new Error("no socket");
				},
			},
		],
		["has no node to read", {}],
	] satisfies [string, Partial<SweepDeps>][])(
		"is told nothing of it in a run that %s",
		async (_, node) => {
			const setup = await setUp();
			endedTree(setup);

			expect(await toldBy(setup, node)).toEqual([
				{ at: "judging", ended: undefined },
				{ at: "release", ended: undefined },
			]);
		},
	);

	// Its record's sessions read as ended for one resumed in a new
	// process, which the sweep asks of only after the judging.
	it("is told nothing of it where a live quest lists it", async () => {
		const setup = await setUp();
		const tree = setup.elsewhereTree(PIN, { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(setup.state, "cut", `${PIN}.json`), then, then);

		const told = await toldBy(setup, {
			...READ,
			claims: { held: [], untilSpent: [join(tree, "src")] },
		});

		expect(told).toEqual([
			{ at: "judging", ended: undefined },
			{ at: "release", ended: undefined },
		]);
	});
});
