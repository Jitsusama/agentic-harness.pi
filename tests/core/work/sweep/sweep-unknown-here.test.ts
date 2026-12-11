/**
 * The sweep counting, and only counting, what this machine's own signs
 * say of a claimed tree whose every session no node says anything of:
 * how many a run that went by them would put aside and how many stay,
 * by reason, with every tree left exactly as the run before left it.
 * Against a real repository and remote (../support/sweep-live.ts).
 */

import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ClaimSaid } from "../../../../lib/core/work/node-frees.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	HERE_BUSY,
	HERE_CARRY_UNREAD,
	HERE_GUARDED,
	HERE_NEWEST,
	HERE_NONE_LET_GO,
	HERE_NOT_BY_CLAIM,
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
function unknown(
	tree: string,
	session = "finished",
	claim = "a-record.json",
): ClaimSaid {
	return {
		claim,
		tree,
		is: "kept",
		sessions: new Map([[session, { is: "unknown" }]]),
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
	 * ended unless `more` says otherwise, or with none of its signs read,
	 * or with nothing weighing a carry.
	 */
	const sweep = (
		more: Partial<SweepDeps> = {},
		paced = true,
		signs = true,
		weighs = true,
	) =>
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
			...(weighs ? { leftUnseen: () => undefined } : {}),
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

	it("is counted as staying where its quests keep it from idle rules and let another go", async () => {
		const { tree, sweep } = await claimedAndUnknown();

		const outcome = await sweep({
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [join(dirname(tree), "an-older-tree")],
				claimedBy: new Map([[tree, [QUEST]]]),
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_NEWEST]: 1 });
	});

	it("is counted as staying for that where the claims let no tree go at all", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		let asked = 0;

		const outcome = await sweep({
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [],
				claimedBy: new Map([[tree, [QUEST]]]),
			},
			notEndedHere: async () => {
				asked += 1;
				return new Map();
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_NONE_LET_GO]: 1 });
		expect(asked, "no sign is read for it").toBe(0);
	});

	it("is counted as staying for the look's own reason where a session may have left in a carry", async () => {
		const { sweep } = await claimedAndUnknown();
		const weighed: [string, readonly string[]][] = [];
		const never = "a quest that lists it holds no handover here that reads";

		const outcome = await sweep({
			leftUnseen: (session, quests) => {
				weighed.push([session, quests]);
				return never;
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [never]: 1 });
		expect(weighed, "weighed against the quests that list it").toEqual([
			["finished", [QUEST]],
		]);
	});

	it("is counted as staying where nothing weighs whether a session left in a carry", async () => {
		const { sweep } = await claimedAndUnknown();

		const outcome = await sweep({}, true, true, false);

		expect(outcome.node?.unknownHere).toEqual({ [HERE_CARRY_UNREAD]: 1 });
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

	it("is counted as guarded where a stash was made on it, its HEAD long still", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		writeFileSync(join(tree, "set-aside.txt"), "stashed\n");
		await git(tree, "stash", "push", "-q", "--include-untracked");
		await settleWork(tree);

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
		expect(outcome.node?.unknownHereFault, "and says what it threw").toBe(
			"the logs' disk gave no answer",
		);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
	});

	it("says what the count itself read off disk, where the machine keeps count", async () => {
		const { sweep } = await claimedAndUnknown();
		let read = 0;

		const outcome = await sweep({
			readBytes: () => read,
			notEndedHere: async () => {
				read += 7 * 1024 * 1024;
				return new Map();
			},
		});

		expect(outcome.node?.unknownHere).toEqual({ [HERE_WOULD_ASIDE]: 1 });
		expect(outcome.readBytes?.counts, "the count's own reads").toBe(
			7 * 1024 * 1024,
		);
		expect(outcome, "one figure times the count").not.toHaveProperty(
			"countsMs",
		);
	});

	it("says no count's reads where a run stood down and made none", async () => {
		const { sweep } = await claimedAndUnknown();
		let asked = 0;

		const outcome = await sweep({
			readBytes: () => 0,
			standsDownFor: () => (asked++ === 0 ? undefined : "a call is on"),
		});

		expect(outcome.stoodDownFor, "it stood down part way").toBe("a call is on");
		expect(outcome.node?.unknownHereMs, "and made no count").toBeUndefined();
		expect(outcome.readBytes, "so says none read by one").not.toHaveProperty(
			"counts",
		);
	});

	it("costs the run's judging nothing, however long a sign takes", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		let clock = 0;

		const outcome = await sweep({
			awake: () => clock,
			judgesWithinMs: 60_000,
			notEndedHere: async () => {
				// Ten minutes pass on the run's clock while the logs are read.
				clock += 10 * 60_000;
				return new Map();
			},
		});

		expect(outcome.kept, "judged as a run with no sign judges it").toEqual([
			{ path: tree, why: CLAIMED_BRANCH },
		]);
		expect(outcome.endedLeft, "none is left for the next run").toBeUndefined();
		expect(outcome.node?.unknownHere).toEqual({ [HERE_WOULD_ASIDE]: 1 });
		expect(outcome.node?.unknownHereMs, "and says what the reading took").toBe(
			10 * 60_000,
		);
	});

	it("reads no sign before the tree is judged", async () => {
		const { tree, sweep } = await claimedAndUnknown();
		const order: string[] = [];

		await sweep({
			walked: (one) => {
				if (one.path === tree && !order.includes("judged")) {
					order.push("judged");
				}
			},
			notEndedHere: async () => {
				order.push("asked");
				return new Map();
			},
		});

		expect(order).toEqual(["judged", "asked"]);
	});

	it("leaves what the run kept and took as a run reading no sign leaves it", async () => {
		const read = await claimedAndUnknown(true);
		const unread = await claimedAndUnknown(true);

		const counted = await read.sweep();
		const plain = await unread.sweep({}, true, false);

		expect(plain.node?.unknownHere).toBeUndefined();
		expect(counted.kept.map((one) => one.why)).toEqual(
			plain.kept.map((one) => one.why),
		);
		expect(counted.taken).toEqual(plain.taken);
		expect(counted.refused).toEqual(plain.refused);
		expect(counted.endedLeft).toBe(plain.endedLeft);
	});

	it("is counted by the keep made of it where its repository can't be read", async () => {
		const { made, tree, sweep } = await claimedAndUnknown();
		const broken = await landed(made.cut, "broken-work");
		await settleWork(broken);
		const record = made.memory.recall().find((one) => one.path === broken);
		if (record === undefined) throw new Error("the tree has no record");
		made.memory.remember({ ...record, sessions: ["finished-too"] });
		// Its git folder is named nowhere, so no repository answers for it.
		writeFileSync(join(broken, ".git"), "gitdir: /nowhere/at/all\n");

		const outcome = await sweep({
			claims: {
				held: [],
				untilSpent: [tree, broken],
				idleMayTake: [tree, broken],
				claimedBy: new Map([
					[tree, [QUEST]],
					[broken, [QUEST]],
				]),
			},
			nodeStands: async () => ({
				stands: new Map([
					["finished", "unknown" as const],
					["finished-too", "unknown" as const],
				]),
				whole: [
					[unknown(tree), unknown(broken, "finished-too", "b-record.json")],
				],
			}),
		});

		expect(
			outcome.kept.some((one) => one.path === broken),
			"the run kept it before any repository was walked",
		).toBe(true);
		expect(outcome.node?.unknownHere).toEqual({
			[HERE_WOULD_ASIDE]: 1,
			[HERE_NOT_BY_CLAIM]: 1,
		});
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
	it("is not counted where a second record of it has a session the node says ended", async () => {
		const { made, tree, sweep } = await claimedAndUnknown();
		const record = made.memory.recall().find((one) => one.path === tree);
		if (record === undefined) throw new Error("the tree has no record");
		made.memory.remember({ ...record, sessions: ["finished", "seen-less"] });
		let asked = 0;

		const outcome = await sweep({
			nodeStands: async () => ({
				stands: new Map([
					["finished", "unknown" as const],
					["seen-less", "ended" as const],
				]),
				unfreed: "the word isn't switched on to free on this machine",
				whole: [
					[
						unknown(tree),
						// An end the node noted and didn't watch leave: it frees
						// nothing, and it is more than nothing said.
						{
							claim: "b-record.json",
							tree,
							is: "kept",
							sessions: new Map([["seen-less", { is: "ended", by: ["own"] }]]),
						},
					],
				],
			}),
			notEndedHere: async () => {
				asked += 1;
				return new Map();
			},
		});

		expect(
			outcome.node?.asideUnspent,
			"the word's own reason stops at the silent record",
		).toEqual({ [NO_NODE]: 1 });
		expect(outcome.node?.unknownHere).toBeUndefined();
		expect(asked, "this machine's signs are asked nothing").toBe(0);
	});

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
