/**
 * The sweep judging a tree a quest claims until spent as one nobody
 * claims, once the node's word counts it spent, in a real repository
 * (../support/sweep-live.ts): a quest's claim kept every ended session's
 * unpushed tree for as long as the quest lived.
 */

import { existsSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ClaimSaid } from "../../../../lib/core/work/node-frees.ts";
import type { NodeBlind } from "../../../../lib/core/work/node-stands.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import { ENDED_CLAIM_PUT_ASIDE } from "../../../../lib/core/work/sweep-why.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	machine,
	settle,
	settleWork,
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
				// A word that may free is whole too, as the reader gives it.
				...(typeof said === "string"
					? { unfreed: said }
					: { answers: [said], whole: [said] }),
			}),
			leftAlive: async () => new Set<string>(),
			...more,
		});
	return { made, tree, record, sweep };
}

/** The refs under refs/pi-aside in `main`. */
const asides = async (main: string) =>
	(await git(main, "for-each-ref", "--format=%(refname)", "refs/pi-aside"))
		.split("\n")
		.filter((one) => one !== "");

/** Why a node's reader wasn't read, as the reading says it. */
const UNKNOWN_ASK =
	"the node's reader at /run/a-node/second-worker.sock failed (exit 1): not a request: unknown variant `Stands`";

/** How a line of a node not read opens. */
const SECOND_UNREAD =
	"the system's own reader couldn't read the node of realm second, so the node's word freed no tree";

describe("a sweep one of whose nodes the system's own reader couldn't read", () => {
	/** A node's word that frees nothing, `blind` what it says of that. */
	const blindly = (blind: NodeBlind) => ({
		nodeStands: async () => ({
			stands: new Map([["finished", "ended" as const]]),
			unfreed: `the system's own reader wasn't read: ${UNKNOWN_ASK}`,
			blind,
		}),
	});
	const second = [{ realm: "second", why: UNKNOWN_ASK }];

	it("keeps a claimed tree the nodes read free, and says which node kept how many", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep(
			[],
			blindly({ nodes: second, restSaid: [[line(tree, "free")]] }),
		);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.spent).toBeUndefined();
		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}: 1 tree the nodes read say spent was kept for it (${UNKNOWN_ASK})`,
		);
	});

	it("counts a tree the nodes read say nothing of as one only that node could speak for", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep(
			[],
			blindly({
				nodes: second,
				restSaid: [
					[
						{
							claim: "a-record.json",
							tree,
							is: "kept",
							sessions: new Map([["finished", { is: "unknown" }]]),
						},
					],
				],
			}),
		);

		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}: 1 tree only it could speak for was kept for it (${UNKNOWN_ASK})`,
		);
	});

	it("counts no tree the nodes read keep by their own word", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep(
			[],
			blindly({ nodes: second, restSaid: [[line(tree, "lesser")]] }),
		);

		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}: no claimed tree waited on it (${UNKNOWN_ASK})`,
		);
	});

	it("counts no tree still in use, whatever the nodes read say of it", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		const used = await landed(made.cut, "used-work");
		await settle(used);
		const record = made.memory.recall().find((one) => one.path === used);
		if (record === undefined) throw new Error("the tree has no record");
		made.memory.remember({ ...record, sessions: ["running"] });

		const outcome = await sweep([], {
			...blindly({
				nodes: second,
				restSaid: [
					[
						line(tree, "free"),
						{
							claim: "used.json",
							tree: used,
							is: "free",
							sessions: new Map([["running", { is: "ended", by: WATCHED }]]),
						},
					],
				],
			}),
			claims: { held: [], untilSpent: [tree, used], idleMayTake: [] },
			liveSessions: async () => new Set(["running"]),
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}: 1 tree the nodes read say spent was kept for it (${UNKNOWN_ASK})`,
		);
	});

	it("says the line on a run where no claimed tree waits at all", async () => {
		const { sweep } = await claimedAndLeft();

		const outcome = await sweep([], {
			...blindly({ nodes: second, restSaid: [[]] }),
			claims: { held: [], untilSpent: [], idleMayTake: [] },
		});

		expect(outcome.node?.unfreed, "no tree waited on the word").toBeUndefined();
		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}: no claimed tree waited on it (${UNKNOWN_ASK})`,
		);
	});

	it("says what else stood in the way rather than a count", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep(
			[],
			blindly({ nodes: second, besides: "the switch is off" }),
		);

		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.blind).toBe(
			`${SECOND_UNREAD}, and would have freed none had it read it: the switch is off (${UNKNOWN_ASK})`,
		);
	});

	it("says no count where its reader read no node at all", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep([], blindly({ nodes: second }));

		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED }]);
		expect(outcome.node?.blind).toBe(`${SECOND_UNREAD} (${UNKNOWN_ASK})`);
	});
});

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
		expect(first.node?.unspent, "the line says what stood in the way").toEqual({
			"the node says lesser of a record of it": 1,
		});
		expect(second.node?.unspent).toEqual({
			"the node didn't watch a session of it leave": 1,
		});
		expect(first.node?.spent).toBeUndefined();
	});

	it("puts aside a freed tree holding a file no commit has, as one nobody claims is", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "notes.txt"), "only here\n");
		await settleWork(tree, "notes.txt");

		const outcome = await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		expect(outcome.node?.spent, "the word did count it spent").toBe(1);
		expect(outcome.node?.asideClaimSpent).toBe(1);
		expect(outcome.kept).toEqual([]);
		// No quest is named where the claims name none.
		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "claimed-work",
				sessions: ["finished"],
				why: ENDED_CLAIM_PUT_ASIDE,
				aside: ref,
				asideIn: made.main,
			},
		]);
		expect(await git(made.main, "show", `${ref}:notes.txt`)).toBe("only here");
	});

	it("keeps a freed tree holding a file written within the day", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "notes.txt"), "only here\n");

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "it has uncommitted changes, which exist nowhere else; not put aside: git's index of it changed within the day",
			},
		]);
		expect(await asides(made.main)).toEqual([]);
	});

	it("puts aside a freed tree whose own history alone holds a commit, read just before it would go", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		await git(tree, "commit", "-q", "--allow-empty", "-m", "soon dropped");
		const dropped = await git(tree, "rev-parse", "HEAD");
		// The branch moves back a commit, which its tree's history alone
		// then holds; the one before is still on no remote.
		await git(tree, "checkout", "-q", "-B", "claimed-work", "HEAD~1");
		await settleWork(tree);

		const outcome = await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		expect(outcome.node?.spent).toBe(1);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken.map((one) => one.why)).toEqual([
			ENDED_CLAIM_PUT_ASIDE,
		]);
		expect(
			await git(made.main, "merge-base", "--is-ancestor", dropped, ref ?? ""),
			"the ref holds the commit only its history held",
		).toBe("");
		expect(existsSync(tree), "the tree is taken").toBe(false);
	});

	it("keeps a freed tree a stash was made on, as its quest's claim always did", async () => {
		const { tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "notes.txt"), "set aside\n");
		await git(tree, "stash", "push", "-q", "--include-untracked");
		await settle(tree);

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.node?.spent).toBe(1);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "its quest claims it and a stash was made on it, which exists nowhere else",
			},
		]);
	});

	it("puts aside a freed detached tree whose own history alone holds a commit", async () => {
		const made = await setUp();
		const tree = await made.cut("a-snapshot", ["--detach", "@", "main"]);
		await git(
			tree,
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"only in its reflog",
		);
		const left = await git(tree, "rev-parse", "HEAD");
		await git(tree, "checkout", "-q", "--detach", "main");
		await settleWork(tree);
		const record = made.memory.recall().find((one) => one.path === tree);
		if (record === undefined) throw new Error("the tree has no record");
		made.memory.remember({ ...record, sessions: ["finished"] });

		const outcome = await sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: { held: [], untilSpent: [tree], idleMayTake: [] },
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			betweenIdleTakes: async () => {},
			nodeStands: async () => ({
				stands: new Map([["finished", "ended" as const]]),
				answers: [[line(tree, "free")]],
				whole: [[line(tree, "free")]],
			}),
			leftAlive: async () => new Set<string>(),
		});

		const [ref] = await asides(made.main);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken.map((one) => one.why)).toEqual([
			ENDED_CLAIM_PUT_ASIDE,
		]);
		expect(
			await git(made.main, "merge-base", "--is-ancestor", left, ref ?? ""),
			"the ref holds the commit only its history held",
		).toBe("");
		expect(existsSync(tree), "the tree is taken").toBe(false);
	});

	it("keeps it as claimed where a second record reaches it by a link and its session runs", async () => {
		const { made, tree, record, sweep } = await claimedAndLeft();
		const link = join(made.lockPath, "..", "a-link-to-it");
		symlinkSync(tree, link);
		made.memory.remember({
			...record,
			identity: { key: "the-link", shareable: false },
			path: link,
			sessions: ["still-here"],
		});

		const outcome = await sweep([
			line(tree, "free"),
			{
				claim: "the-link.json",
				tree: link,
				is: "kept",
				sessions: new Map([["still-here", { is: "runs" }]]),
			},
		]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.find((one) => one.path === tree)?.why).toBe(CLAIMED);
		expect(outcome.node?.unspent).toEqual({
			"the node says kept of a record of it": 1,
		});
		expect(existsSync(tree), "the tree stands").toBe(true);
	});

	it("keeps a freed tree whose records can't be read again as it would go", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		const recall = made.memory.recall.bind(made.memory);
		let failing = false;
		let failed = false;

		const outcome = await sweep([line(tree, "free")], {
			exec: async (command, args) => {
				// Its branch's stashes are read just before its record is locked.
				if (args.includes("stash")) failing = true;
				return exec(command, args);
			},
			memory: {
				...made.memory,
				// Once its stashes are read, a record's sessions can't be: the
				// one read of them left is the one made as the tree would go.
				recall: () => {
					const unreadable = failing;
					return recall().map((one) =>
						Object.defineProperty({ ...one }, "sessions", {
							enumerable: true,
							get: () => {
								if (!unreadable) return one.sessions;
								failed = true;
								throw new Error("the records folder went away");
							},
						}),
					);
				},
			},
		});

		expect(failed, "the records failed as the sweep ran").toBe(true);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.find((one) => one.path === tree)?.why).toBe(
			"its quest claims it again: its record couldn't be read again: the records folder went away",
		);
		expect(existsSync(tree), "the tree stands").toBe(true);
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
				why: "its quest claims it again: its records here name other sessions than the node was asked of",
			},
		]);
		expect(existsSync(tree), "the tree stands").toBe(true);
	});
});
