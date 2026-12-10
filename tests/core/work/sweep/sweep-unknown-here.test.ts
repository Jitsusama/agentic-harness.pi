/**
 * The sweep counting, and only counting, what this machine's own signs
 * say of a claimed tree whose every session no node says anything of:
 * how many a run that went by them would put aside and how many stay,
 * by reason, with every tree left exactly as the run before left it.
 * Against a real repository and remote (../support/sweep-live.ts).
 */

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ClaimSaid } from "../../../../lib/core/work/node-frees.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	HERE_BUSY,
	HERE_CARRIED,
	HERE_GUARDED,
	HERE_NEWEST,
	HERE_UNREAD,
	HERE_WOULD_ASIDE,
} from "../../../../lib/core/work/unknown-here.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	machine,
	settleWork,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The quest that claims each tree here. */
const QUEST = "QEST-20260101-ABCDEF";

/** What keeps a claimed tree on a branch no remote holds. */
const CLAIMED_BRANCH = "its quest claims it, and no remote holds its branch";

/** Why no node's word spends a claim every node says nothing of. */
const NO_NODE = "no node says a record of it free";

/** Why a session whose log is young isn't counted ended. */
const YOUNG = "a session of it wrote its log within seven days";

/** A record's line of `tree` whose one session the node knows nothing of. */
function unknown(tree: string): ClaimSaid {
	return {
		claim: "a-record.json",
		tree,
		is: "kept",
		sessions: new Map([["finished", { is: "unknown" }]]),
	};
}

/** The refs under refs/pi-aside in `main`. */
const asides = async (main: string) =>
	(await git(main, "for-each-ref", "--format=%(refname)", "refs/pi-aside"))
		.split("\n")
		.filter((one) => one !== "");

/**
 * A tree its quest claims until spent and lets go of as not its
 * newest, cut for a session that ended and left alone two days, on a
 * branch with a commit no remote holds; with a change nobody committed
 * besides where `changed`.
 */
async function claimedAndUnknown(changed = false) {
	const made = await setUp();
	const tree = await landed(made.cut, "claimed-work");
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	if (changed) {
		writeFileSync(join(tree, "notes.txt"), "never committed\n");
		await settleWork(tree, "notes.txt");
	} else {
		await settleWork(tree);
	}
	const record = made.memory.recall().find((one) => one.path === tree);
	if (record === undefined) throw new Error("the tree has no record");
	made.memory.remember({ ...record, sessions: ["finished"] });
	/**
	 * Sweep as a runner that paces its removals, with a node that says
	 * nothing of the tree's session and this machine's signs saying it
	 * ended unless `more` says otherwise, or with none of its signs read.
	 */
	const sweep = (more: Partial<SweepDeps> = {}, paced = true, signs = true) =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [tree],
				claimedBy: new Map([[tree, [QUEST]]]),
			},
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			...(paced ? { betweenIdleTakes: async () => {} } : {}),
			nodeStands: async () => ({
				stands: new Map([["finished", "unknown" as const]]),
				unfreed: "the word isn't switched on to free on this machine",
				whole: [[unknown(tree)]],
			}),
			leftAlive: async () => new Set<string>(),
			...(signs ? { notEndedHere: async () => new Map<string, string>() } : {}),
			busyAmong: async () => new Set<string>(),
			...more,
		});
	return { made, tree, sweep };
}

describe("a claimed tree whose every session no node says anything of", () => {
	it("is counted as one whose work would go aside, and stays as it was", async () => {
		const { made, tree, sweep } = await claimedAndUnknown();
		const head = await git(tree, "rev-parse", "HEAD");

		const outcome = await sweep();

		expect(outcome.node?.unknownHere).toEqual({ [HERE_WOULD_ASIDE]: 1 });
		expect(outcome.taken, "the count takes nothing").toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
		expect(existsSync(tree), `${tree} stands`).toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await asides(made.main), "nothing is put aside").toEqual([]);
		expect(outcome.node?.asideUnspent, "said as before beside it").toEqual({
			[NO_NODE]: 1,
		});
	});

	it("is counted so with a change nobody committed in it", async () => {
		const { made, tree, sweep } = await claimedAndUnknown(true);

		const outcome = await sweep();

		expect(outcome.node?.unknownHere).toEqual({ [HERE_WOULD_ASIDE]: 1 });
		expect(outcome.taken).toEqual([]);
		expect(existsSync(join(tree, "notes.txt")), "its change stands").toBe(true);
		expect(await asides(made.main)).toEqual([]);
	});

	it("is counted as staying where a session of it isn't ended here", async () => {
		const { sweep } = await claimedAndUnknown();
		const asked: string[][] = [];

		const outcome = await sweep({
			notEndedHere: async (sessions) => {
				asked.push([...sessions]);
				return new Map([["finished", YOUNG]]);
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [YOUNG]: 1 });
		expect(asked, "asked once, of its one session").toEqual([["finished"]]);
	});

	it("is counted as staying where its quest lists it as its newest", async () => {
		const { tree, sweep } = await claimedAndUnknown();

		const outcome = await sweep({
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [],
				claimedBy: new Map([[tree, [QUEST]]]),
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_NEWEST]: 1 });
	});

	it("is counted as staying where a session of it may have left in a carry", async () => {
		const { sweep } = await claimedAndUnknown();
		const weighed: [string, readonly string[]][] = [];

		const outcome = await sweep({
			leftUnseen: (session, quests) => {
				weighed.push([session, quests]);
				return "a carry of its quest is held here";
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_CARRIED]: 1 });
		expect(weighed, "weighed against the quests that list it").toEqual([
			["finished", [QUEST]],
		]);
	});

	it("is counted as staying where a process works in it", async () => {
		const { tree, sweep } = await claimedAndUnknown();

		const outcome = await sweep({ busyAmong: async () => new Set([tree]) });

		expect(outcome.node?.unknownHere).toEqual({ [HERE_BUSY]: 1 });
	});

	it("is counted as guarded where its HEAD has not stood still a day", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		await git(tree, "commit", "-q", "--allow-empty", "-m", "just now");

		const outcome = await sweep();

		expect(outcome.node?.unknownHere).toEqual({ [HERE_GUARDED]: 1 });
	});

	it("is counted as unread where a sign throws, and the run ends as ever", async () => {
		const { tree, sweep } = await claimedAndUnknown();

		const outcome = await sweep({
			notEndedHere: async () => {
				throw new Error("the logs' disk gave no answer");
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_UNREAD]: 1 });
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
	});

	it("is not counted by a run that paces no removals", async () => {
		const { sweep } = await claimedAndUnknown();

		const outcome = await sweep({}, false);

		expect(outcome.node?.unknownHere).toBeUndefined();
	});

	it("is not counted where nothing reads this machine's signs", async () => {
		const { sweep } = await claimedAndUnknown();

		const outcome = await sweep({}, true, false);

		expect(outcome.node?.unknownHere).toBeUndefined();
	});
});

describe("a claimed tree a node says more of than nothing", () => {
	it("is not counted where the node says its session runs", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		let asked = 0;

		const outcome = await sweep({
			nodeStands: async () => ({
				stands: new Map([["finished", "ended" as const]]),
				whole: [
					[
						{
							claim: "a-record.json",
							tree,
							is: "kept",
							sessions: new Map([["finished", { is: "runs" }]]),
						},
					],
				],
			}),
			notEndedHere: async () => {
				asked += 1;
				return new Map();
			},
		});

		expect(outcome.node?.unknownHere).toBeUndefined();
		expect(asked, "this machine's signs are asked nothing").toBe(0);
	});
});
