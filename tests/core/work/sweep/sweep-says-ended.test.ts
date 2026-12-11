/**
 * What the sweep tells another provider of a tree's sessions, at its
 * judging and at its release: that they ended for good, only by the
 * word it puts a claimed tree's work aside by, read again as the tree
 * is about to go. World's provider puts a tree's uncommitted work
 * aside to free it on that word alone. And what becomes of a release
 * so told that fails, saying the tree stands or not.
 */

import { existsSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { TreeProvider } from "../../../../lib/core/work/broker.ts";
import type { ClaimSaid } from "../../../../lib/core/work/node-frees.ts";
import {
	PUSHED_SETTLE_MS,
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	ENDED,
	elsewhere,
	exec,
	listedByKey,
	machineWithUs,
	RUNNING,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

type Setup = Awaited<ReturnType<typeof setUp>>;

/** The session the tree here was cut for. */
const SESSION = "finished";

/** The words a node says an end was noted by where it watched it leave. */
const WATCHED = ["own", "seen", "leaving"];

/** A key as a snapshot's record has it: pinned to a whole commit. */
const PIN = `snapshot-world-${"a".repeat(40)}`;

/** A node's line of `tree`, whose one session ended as `by` says. */
const line = (
	tree: string,
	is = "free",
	by: readonly string[] = WATCHED,
): ClaimSaid => ({
	claim: "a-record.json",
	tree,
	is,
	sessions: new Map([[SESSION, { is: "ended", by }]]),
});

/** A node whose whole word is `said`, or one with none to give. */
const node = (
	said: readonly ClaimSaid[] | undefined,
): Pick<SweepDeps, "nodeStands"> => ({
	nodeStands: async () => ({
		stands: new Map([[SESSION, "ended" as const]]),
		...(said === undefined ? {} : { whole: [said] }),
	}),
});

/** What makes a run one that paces its removals, as the outside sweep is. */
const PACED: Pick<SweepDeps, "betweenIdleTakes"> = {
	betweenIdleTakes: async () => {},
};

/** A tree of another provider's, cut for a session that ended, left two days. */
function endedTree(setup: Setup, key = "a-tree", shareable = false): string {
	const tree = setup.elsewhereTree(key, { shareable });
	const [record] = setup.memory.recall();
	if (record === undefined) throw new Error("no record was written");
	setup.memory.remember({ ...record, sessions: [SESSION] });
	settleFolder(tree);
	const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
	utimesSync(join(setup.state, "cut", `${key}.json`), then, then);
	return tree;
}

type Told = { at: string; ended: boolean | undefined };

/**
 * A provider that calls every tree spent and removes it, noting in
 * `told` what it was told of the tree's sessions at each call, after
 * `judging` or `releasing` has had its say.
 */
function telling(
	told: Told[],
	how: {
		judging?: () => void;
		releasing?: (ended: boolean | undefined) => void;
	} = {},
): TreeProvider {
	return {
		...elsewhere(undefined),
		whyKept: async (_, options) => {
			told.push({ at: "judging", ended: options?.ended });
			how.judging?.();
			return undefined;
		},
		release: async (held, options) => {
			told.push({ at: "release", ended: options?.ended });
			how.releasing?.(options?.ended);
			rmSync(held.path, { recursive: true, force: true });
		},
	};
}

/** Sweep `setup` through `provider`, paced, with whatever `more` says. */
const sweep = (
	setup: Setup,
	provider: TreeProvider,
	more: Partial<SweepDeps> = {},
) =>
	sweepEndedTrees({
		exec,
		memory: setup.memory,
		claims: [],
		lockPath: setup.lockPath,
		facts: machineWithUs,
		liveSessions: async () => new Set<string>(),
		busyAmong: async () => new Set(),
		providers: () => [provider],
		...PACED,
		...more,
	});

const BOTH = [
	{ at: "judging", ended: true },
	{ at: "release", ended: true },
];

const NEITHER = [
	{ at: "judging", ended: undefined },
	{ at: "release", ended: undefined },
];

describe("an ended tree another provider cut", () => {
	it("is judged and released by its provider told its sessions ended, where the nodes' whole word says its record free", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const told: Told[] = [];

		await sweep(setup, telling(told), node([line(tree)]));

		expect(told).toEqual(BOTH);
	});

	it("is told so where a live quest lists it too", async () => {
		const setup = await setUp();
		const tree = endedTree(setup, PIN, true);
		const told: Told[] = [];

		await sweep(setup, telling(told), {
			...node([line(tree)]),
			claims: { held: [], untilSpent: [join(tree, "src")] },
		});

		expect(told).toEqual(BOTH);
	});

	it.each([
		["no node gave a whole word", (_: string) => node(undefined)],
		["there is no node to ask", (_: string) => ({})],
		[
			"the node says less than free of its record",
			(tree: string) => node([line(tree, "kept")]),
		],
		[
			"the node didn't watch its session leave",
			(tree: string) => node([line(tree, "free", ["own", "seen"])]),
		],
		["the node says nothing of its record", (_: string) => node([])],
		[
			"the run paces no removals",
			(tree: string) => ({
				...node([line(tree)]),
				betweenIdleTakes: undefined,
			}),
		],
	] satisfies [string, (tree: string) => Partial<SweepDeps>][])(
		"is told nothing of it where %s",
		async (_, deps) => {
			const setup = await setUp();
			const tree = endedTree(setup);
			const told: Told[] = [];

			await sweep(setup, telling(told), deps(tree));

			expect(told).toEqual(NEITHER);
		},
	);

	it("is told nothing of it where its record names no session at all", async () => {
		const setup = await setUp();
		const tree = setup.elsewhereTree("a-tree");
		settleFolder(tree);
		const told: Told[] = [];

		await sweep(setup, telling(told), node([line(tree)]));

		expect(told).toEqual(NEITHER);
	});

	it("is kept, its release never asked, where its record gained a session since its judging", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const told: Told[] = [];
		const joins = () => {
			const [record] = setup.memory.recall();
			if (record === undefined) throw new Error("its record went");
			setup.memory.remember({ ...record, sessions: [SESSION, "another"] });
		};

		const outcome = await sweep(
			setup,
			telling(told, { judging: joins }),
			node([line(tree)]),
		);

		expect(told).toEqual([{ at: "judging", ended: true }]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "its sessions no longer read as ended for good: its records here name other sessions than the node was asked of",
		});
	});

	// A session resumed in a new process is named by no owner of the
	// record, so the hold alone would pass it.
	it("is kept, its release never asked, where its session runs again since its judging", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const told: Told[] = [];
		const live = new Set<string>();

		const outcome = await sweep(
			setup,
			telling(told, { judging: () => live.add(SESSION) }),
			{ ...node([line(tree)]), liveSessions: async () => live },
		);

		expect(told).toEqual([{ at: "judging", ended: true }]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "a session or a process works in it",
		});
	});

	// World files one tree under two keys, and a session that joined
	// it is written on the one it asked under.
	it("is kept, its release never asked, where a session only its twin record names runs again since its judging", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const [record] = setup.memory.recall();
		if (record === undefined) throw new Error("no record was written");
		setup.memory.remember({
			...record,
			identity: { ...record.identity, key: "b-twin" },
			sessions: [SESSION, "joined"],
		});
		// The record that names only the first session is listed first.
		listedByKey(setup);
		const twin: ClaimSaid = {
			claim: "b-record.json",
			tree,
			is: "free",
			sessions: new Map([
				[SESSION, { is: "ended", by: WATCHED }],
				["joined", { is: "ended", by: WATCHED }],
			]),
		};
		const told: Told[] = [];
		const live = new Set<string>();

		const outcome = await sweep(
			setup,
			telling(told, { judging: () => live.add("joined") }),
			{ ...node([line(tree), twin]), liveSessions: async () => live },
		);

		expect(told).toEqual([{ at: "judging", ended: true }]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "a session or a process works in it",
		});
	});

	it("is kept, its release never asked, where the machine can't say whether a process works in it", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const told: Told[] = [];

		const outcome = await sweep(setup, telling(told), {
			...node([line(tree)]),
			busyAmong: async () => undefined,
		});

		expect(told).toEqual([{ at: "judging", ended: true }]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "the machine couldn't say whether a process works in it",
		});
	});
});

describe("a removal that stopped partway", () => {
	it("is finished by a release told nothing, though the nodes say its record free", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const [record] = setup.memory.recall();
		if (record === undefined) throw new Error("no record was written");
		setup.memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });
		const told: Told[] = [];

		await sweep(setup, telling(told), node([line(tree)]));

		expect(told).toEqual([{ at: "release", ended: undefined }]);
	});

	it("is what a release told its sessions ended leaves where it fails, and the next run finishes it told nothing", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const told: Told[] = [];
		const provider = telling(told, {
			releasing: (ended) => {
				if (ended === true) throw new Error("dev refused");
			},
		});

		const first = await sweep(setup, provider, node([line(tree)]));
		await sweep(setup, provider, node([line(tree)]));

		expect(first.refused).toEqual([{ path: tree, why: "dev refused" }]);
		expect(told).toEqual([...BOTH, { at: "release", ended: undefined }]);
		expect(existsSync(tree), `${tree} stands`).toBe(false);
	});
});

/** What a release throws to say its tree stands. */
const standing = (why: string) =>
	Object.assign(new Error(why), { treeStands: true });

describe("a release that fails saying the tree stands", () => {
	it("leaves the tree kept as it stood before its mark, to be told ended again by the next run", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const [before] = setup.memory.recall();
		const told: Told[] = [];
		const provider = telling(told, {
			releasing: () => {
				throw standing("its work was not put aside");
			},
		});

		const first = await sweep(setup, provider, node([line(tree)]));

		expect(first.refused).toEqual([]);
		expect(first.kept).toContainEqual({
			path: tree,
			why: "its release left it standing: its work was not put aside",
		});
		expect(setup.memory.recall(), "its record, as before its mark").toEqual([
			before,
		]);
		expect(existsSync(tree), `${tree} stands`).toBe(true);

		await sweep(setup, provider, node([line(tree)]));
		expect(told).toEqual([...BOTH, ...BOTH]);
	});

	// Nothing of it went by either release, its provider says, so it
	// is no stopped removal to finish unjudged for good.
	it("is kept as it stood before its first mark where the release was finishing a removal that stopped", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const [before] = setup.memory.recall();
		const told: Told[] = [];
		const provider = telling(told, {
			releasing: (ended) => {
				if (ended === true) throw new Error("the run was cut off");
				throw standing("it holds work");
			},
		});

		await sweep(setup, provider, node([line(tree)]));
		const second = await sweep(setup, provider, node([line(tree)]));

		expect(told).toEqual([...BOTH, { at: "release", ended: undefined }]);
		expect(second.refused).toEqual([]);
		expect(second.kept).toContainEqual({
			path: tree,
			why: "its release left it standing: it holds work",
		});
		expect(setup.memory.recall(), "its record, as before its marks").toEqual([
			before,
		]);
	});

	// Such a mark names nobody its record could go back to, and what
	// the release that stopped took is not its provider's to know.
	it("is refused, its removal left stopped, where its mark is from before marks said whom they replaced", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const [record] = setup.memory.recall();
		if (record === undefined) throw new Error("no record was written");
		const { owners: _, sessions: __, ...bare } = record;
		setup.memory.remember({ ...bare, going: { at: Date.now(), by: ENDED } });
		const provider = telling([], {
			releasing: () => {
				throw standing("it holds work");
			},
		});

		const outcome = await sweep(setup, provider, node([line(tree)]));

		expect(outcome.refused).toEqual([{ path: tree, why: "it holds work" }]);
		const [found] = setup.memory.recall();
		expect(found?.going === undefined, "whether its mark went").toBe(false);
		expect(found?.owners ?? [], "its holders").toEqual([]);
	});

	// Only code from before marks joins a marked tree, and it is kept
	// beside whom the mark replaced, as a removal left stopped keeps it.
	it("keeps whoever joined its record since the mark beside whom it named before", async () => {
		const setup = await setUp();
		const tree = endedTree(setup);
		const provider = telling([], {
			releasing: () => {
				const [marked] = setup.memory.recall();
				if (marked === undefined) throw new Error("its record went");
				setup.memory.remember({
					...marked,
					owners: [...(marked.owners ?? []), RUNNING],
					sessions: ["joined"],
				});
				throw standing("its work was not put aside");
			},
		});

		await sweep(setup, provider, node([line(tree)]));

		expect(setup.memory.recall()).toMatchObject([
			{ owners: [ENDED, RUNNING], sessions: [SESSION, "joined"] },
		]);
		expect(setup.memory.recall().map((one) => one.going)).toEqual([undefined]);
	});
});
