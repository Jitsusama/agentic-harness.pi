// Which recorded trees the node's word of their sessions keeps in use.
import { describe, expect, it } from "vitest";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import {
	inUseWithNode,
	treesInUse,
	treesInUseHere,
	type UseSigns,
} from "../../../lib/core/work/in-use.ts";
import type { Standing } from "../../../lib/core/work/node-stands.ts";

/** A recorded tree named `name`, cut for `sessions`, its process ended. */
function recorded(name: string, sessions?: string[]): HeldTree {
	return {
		identity: { key: name, shareable: true },
		path: `/no-such-folder/${name}`,
		providerId: "git-worktree",
		owners: [{ pid: 999_999, startedAt: 1 }],
		...(sessions !== undefined ? { sessions } : {}),
	};
}

/** A node saying each session stands as `given` says. */
function nodeSaying(
	given: Record<string, Standing>,
	marked: readonly string[] = [],
): UseSigns {
	return {
		nodeStands: async () => ({ stands: new Map(Object.entries(given)) }),
		leftAlive: async () => new Set(marked),
	};
}

const names = (trees: readonly HeldTree[]) =>
	trees.map((tree) => tree.identity.key);

describe("trees the node's word keeps", () => {
	it("keeps one whose session was carried away, on no mesh of this machine", async () => {
		const away = recorded("away", ["carried-off"]);
		const gone = recorded("gone", ["finished"]);

		const kept = await treesInUse(
			nodeSaying({ "carried-off": "carried", finished: "ended" }),
			[away, gone],
		);

		expect(names(kept)).toEqual(["away"]);
	});

	it("keeps one whose session runs or is parked by the node's word alone", async () => {
		const trees = [
			recorded("running", ["up"]),
			recorded("asleep", ["down"]),
			recorded("over", ["out"]),
		];

		const kept = await treesInUse(
			nodeSaying({ up: "runs", down: "parked", out: "ended" }),
			trees,
		);

		expect(names(kept)).toEqual(["running", "asleep"]);
	});

	it("keeps one the node says nothing of only where a handover marks its session", async () => {
		const trees = [
			recorded("left-alive", ["marked"]),
			recorded("backlog", ["long-ago"]),
		];

		const using = await inUseWithNode(
			nodeSaying({ marked: "unknown", "long-ago": "unknown" }, ["marked"]),
			trees,
		);

		expect(names(using.trees)).toEqual(["left-alive"]);
		expect(using.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 0,
			marked: 1,
			unknownAsBefore: 1,
		});
	});

	it("counts each rule's keeps over the trees nothing here already kept", async () => {
		const trees = [
			recorded("live-here", ["on-the-mesh"]),
			recorded("away", ["carried-off"]),
			recorded("away-too", ["carried-off"]),
			recorded("asleep", ["down"]),
			recorded("mixed", ["long-ago", "out"]),
			recorded("unnamed"),
		];

		const using = await inUseWithNode(
			{
				liveSessions: async () => new Set(["on-the-mesh"]),
				...nodeSaying({
					"on-the-mesh": "runs",
					"carried-off": "carried",
					down: "parked",
					"long-ago": "unknown",
					out: "ended",
				}),
			},
			trees,
		);

		expect(names(using.trees)).toEqual([
			"live-here",
			"away",
			"away-too",
			"asleep",
		]);
		// The live session's tree was kept already, so no rule counts it;
		// a tree with one session ended is no tree the node says nothing of.
		expect(using.node).toEqual({
			runs: 0,
			parked: 1,
			carried: 2,
			marked: 0,
			unknownAsBefore: 0,
		});
	});

	it("keeps nothing more where the node wasn't read, and says why", async () => {
		const marks: string[] = [];
		const using = await inUseWithNode(
			{
				nodeStands: async () => ({
					stands: new Map(),
					unread: "the node's reader is too old to know the ask",
				}),
				leftAlive: async () => {
					marks.push("listed");
					return new Set(["carried-off"]);
				},
			},
			[recorded("away", ["carried-off"])],
		);

		expect(using.trees).toEqual([]);
		expect(using.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 0,
			marked: 0,
			unknownAsBefore: 0,
			unread: "the node's reader is too old to know the ask",
		});
		expect(marks, "no handover is listed for a session unasked").toEqual([]);
	});

	it("says nothing of a node where none is asked", async () => {
		const using = await inUseWithNode(
			{ liveSessions: async () => new Set(["on-the-mesh"]) },
			[recorded("live-here", ["on-the-mesh"]), recorded("gone", ["out"])],
		);

		expect(names(using.trees)).toEqual(["live-here"]);
		expect(using.node).toBeUndefined();
	});

	it("names the trees only the node's word keeps apart from the rest", async () => {
		const using = await inUseWithNode(
			{
				liveSessions: async () => new Set(["on-the-mesh"]),
				...nodeSaying({ "carried-off": "carried", out: "ended" }),
			},
			[
				recorded("live-here", ["on-the-mesh"]),
				recorded("away", ["carried-off"]),
				recorded("gone", ["out"]),
			],
		);

		expect(names(using.trees)).toEqual(["live-here", "away"]);
		expect(names(using.byNode)).toEqual(["away"]);
	});

	it("asks the node nothing where this machine keeps every tree asked of", async () => {
		let asked = 0;
		const using = await inUseWithNode(
			{
				liveSessions: async () => new Set(["on-the-mesh"]),
				nodeStands: async () => {
					asked += 1;
					return { stands: new Map() };
				},
			},
			[recorded("live-here", ["on-the-mesh"])],
		);

		expect(names(using.trees)).toEqual(["live-here"]);
		expect(asked, "the reader wasn't run").toBe(0);
		expect(using.node).toBeUndefined();
	});

	it("reads a node's sign that throws as one unread, and keeps what this machine keeps", async () => {
		const using = await inUseWithNode(
			{
				liveSessions: async () => new Set(["on-the-mesh"]),
				nodeStands: async () => {
					throw new Error("the reader's folder is gone\nand more");
				},
			},
			[recorded("live-here", ["on-the-mesh"]), recorded("away", ["off"])],
		);

		expect(names(using.trees)).toEqual(["live-here"]);
		expect(using.byNode).toEqual([]);
		expect(using.node).toEqual({
			runs: 0,
			parked: 0,
			carried: 0,
			marked: 0,
			unknownAsBefore: 0,
			unread:
				"the node's word couldn't be asked for: the reader's folder is gone",
		});
		expect(using.said, "a word not read frees nothing, and says why").toEqual({
			unfreed:
				"the node's word couldn't be asked for: the reader's folder is gone",
		});
	});

	it("keeps no tree by a mark where the handovers can't be listed, and says so", async () => {
		const using = await inUseWithNode(
			{
				nodeStands: async () => ({
					stands: new Map([["left", "unknown" as const]]),
				}),
				leftAlive: async () => {
					throw new Error("the scratch folder can't be listed");
				},
			},
			[recorded("left-alive", ["left"])],
		);

		expect(using.trees).toEqual([]);
		expect(using.node?.unread).toBe(
			"the node's word couldn't be asked for: the scratch folder can't be listed",
		);
		expect(using.node?.unknownAsBefore).toBe(1);
	});

	it("passes on what the node said for freeing, as it said it", async () => {
		const answers = [
			[
				{
					claim: "gone.json",
					tree: "/no-such-folder/gone",
					is: "free",
					sessions: new Map([["finished", { is: "ended" }]]),
				},
			],
		];
		const gone = [recorded("gone", ["finished"])];
		const stands = new Map([["finished", "ended" as const]]);

		const freeing = await inUseWithNode(
			{ nodeStands: async () => ({ stands, answers }) },
			gone,
		);
		const unfreeing = await inUseWithNode(
			{ nodeStands: async () => ({ stands, unfreed: "not the store's" }) },
			gone,
		);

		expect(freeing.said).toEqual({ answers });
		expect(unfreeing.said).toEqual({ unfreed: "not the store's" });
	});
});

describe("the trees this machine's own signs keep", () => {
	it("asks no node, whatever it would say", async () => {
		let asked = 0;
		const kept = await treesInUseHere(
			{
				liveSessions: async () => new Set(["on-the-mesh"]),
				nodeStands: async () => {
					asked += 1;
					return { stands: new Map([["carried-off", "carried" as const]]) };
				},
			},
			[
				recorded("live-here", ["on-the-mesh"]),
				recorded("away", ["carried-off"]),
			],
		);

		expect(names(kept)).toEqual(["live-here"]);
		expect(asked, "the reader wasn't run").toBe(0);
	});
});
