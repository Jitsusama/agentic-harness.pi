/**
 * The sweep putting aside the work of a tree a quest claims until
 * spent, once the node's word counts the claim spent, on a machine
 * whose switch for that word to free a tree is off: the tree's work
 * goes under a ref whole, so a wrong word costs a tree that comes back
 * as it stood. And the ones it keeps all the same: one the node says
 * less than free of, one whose record gains a session as its lock is
 * taken, one no whole word was read for, one a stash was made on, and
 * one a put-aside's own guards keep.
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
	CLAIM_SPENT_BY_NODE,
	ENDED_CLAIM_PUT_ASIDE,
} from "../../../../lib/core/work/sweep-why.ts";
import { KEPT_UNCOMMITTED } from "../../../../lib/core/work/tidy.ts";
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

/** The words a node says an end was noted by where it watched it leave. */
const WATCHED = ["own", "seen", "leaving"];

/** The quest that claims each tree here. */
const QUEST = "QEST-20260101-ABCDEF";

/** Why the switch keeps the node's word from taking a tree outright. */
const SWITCHED_OFF = "the word isn't switched on to free on this machine";

/** What kept a claimed tree on a branch no remote holds before. */
const CLAIMED_BRANCH = "its quest claims it, and no remote holds its branch";

/** What kept a claimed tree at a commit no remote holds before. */
const CLAIMED_COMMIT =
	"its quest claims it, and no remote holds the commit it sits at";

/** What a keep says after it where the tree's work was not put aside. */
const NOT_ASIDE = "; not put aside: ";

/** What keeps a claimed tree a stash was made on, whatever else it holds. */
const STASHED =
	"its quest claims it and a stash was made on it, which exists nowhere else";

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

/** The refs under refs/pi-aside in `main`. */
const asides = async (main: string) =>
	(await git(main, "for-each-ref", "--format=%(refname)", "refs/pi-aside"))
		.split("\n")
		.filter((one) => one !== "");

/**
 * A tree its quest claims until spent, cut for a session that ended
 * and left alone two days: on a branch with a commit no remote holds,
 * with a change nobody committed besides, or on no branch at a commit
 * no remote holds.
 */
async function claimedAndLeft(
	shape: "unpushed" | "changed" | "detached" = "unpushed",
) {
	const made = await setUp();
	const tree =
		shape === "detached"
			? await made.cut("claimed-alone", ["--detach", "@", "main"])
			: await landed(made.cut, "claimed-work");
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	if (shape === "changed") {
		writeFileSync(join(tree, "notes.txt"), "never committed\n");
		await settleWork(tree, "notes.txt");
	} else {
		await settleWork(tree);
	}
	const record = made.memory.recall().find((one) => one.path === tree);
	if (record === undefined) throw new Error("the tree has no record");
	made.memory.remember({ ...record, sessions: ["finished"] });
	/**
	 * Sweep with a node whose whole word is `said`, the switch off, or
	 * with no whole word where it is left out; as a runner that paces
	 * its removals, or as one that doesn't.
	 */
	const sweep = (
		said: readonly ClaimSaid[] | undefined,
		more: Partial<SweepDeps> = {},
		paced = true,
	) =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: {
				held: [],
				untilSpent: [tree],
				idleMayTake: [],
				claimedBy: new Map([[tree, [QUEST]]]),
			},
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			// Only a runner that paces its removals puts work aside.
			...(paced ? { betweenIdleTakes: async () => {} } : {}),
			nodeStands: async () => ({
				stands: new Map([["finished", "ended" as const]]),
				unfreed: SWITCHED_OFF,
				...(said === undefined ? {} : { whole: [said] }),
			}),
			leftAlive: async () => new Set<string>(),
			...more,
		});
	return { made, tree, record, sweep };
}

describe("a claimed tree whose claim the node's word counts spent, the switch off", () => {
	it("has its work put aside and goes, where its branch is on no remote", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		const head = await git(tree, "rev-parse", "HEAD");

		const outcome = await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "claimed-work",
				sessions: ["finished"],
				why: ENDED_CLAIM_PUT_ASIDE,
				aside: ref,
				asideIn: made.main,
				claimedBy: [QUEST],
			},
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(
			await git(made.main, "rev-parse", "refs/heads/claimed-work"),
			"its branch stays where it stood",
		).toBe(head);
		expect(
			await git(made.main, "merge-base", "--is-ancestor", head, ref ?? ""),
			"the ref holds the commit it stood at",
		).toBe("");
	});

	it("says in the ref's record which quest claimed it and the word it went by", async () => {
		const { made, tree, sweep } = await claimedAndLeft();

		await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		const record = await git(made.main, "log", "-1", "--format=%B", ref ?? "");
		expect(record).toContain(
			`It was kept until then because ${CLAIMED_BRANCH}.`,
		);
		expect(record).toContain(
			`A quest claimed it (${QUEST}), and its work went aside because ${CLAIM_SPENT_BY_NODE}.`,
		);
	});

	it("counts it apart from a tree the word takes outright", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.node?.asideClaimSpent).toBe(1);
		expect(outcome.node?.spent, "none went outright").toBeUndefined();
		expect(outcome.node?.unfreed).toBe(SWITCHED_OFF);
	});

	it("has a change nobody committed put aside with it", async () => {
		const { made, tree, sweep } = await claimedAndLeft("changed");

		const outcome = await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken.map((one) => [one.why, one.claimedBy])).toEqual([
			[ENDED_CLAIM_PUT_ASIDE, [QUEST]],
		]);
		expect(await git(made.main, "show", `${ref}:notes.txt`)).toBe(
			"never committed",
		);
	});

	it("has a commit it sits at on no branch kept by the ref", async () => {
		const { made, tree, sweep } = await claimedAndLeft("detached");
		const head = await git(tree, "rev-parse", "HEAD");

		const outcome = await sweep([line(tree, "free")]);

		const [ref] = await asides(made.main);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken.map((one) => one.why)).toEqual([
			ENDED_CLAIM_PUT_ASIDE,
		]);
		expect(
			await git(made.main, "merge-base", "--is-ancestor", head, ref ?? ""),
			"the ref holds the commit it sat at",
		).toBe("");
	});
});

describe("a claimed tree the node's word doesn't count spent, the switch off", () => {
	it("is kept where no whole word was read", async () => {
		const { made, tree, sweep } = await claimedAndLeft();

		const outcome = await sweep(undefined);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
		expect(outcome.node?.asideClaimSpent).toBeUndefined();
		expect(await asides(made.main)).toEqual([]);
	});

	it("is kept where the node says lesser of it, which nothing weighs here", async () => {
		const { made, tree, sweep } = await claimedAndLeft();

		// Said lesser by its own record, its session one nothing shows
		// left unseen: where the word is weighed, such a tree is spent.
		const lesser = {
			...line(tree, "lesser", ["own"]),
			from: ["a-record.json"],
		};

		const outcome = await sweep([lesser], { leftUnseen: () => undefined });

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
		expect(await asides(made.main)).toEqual([]);
	});

	it("says on the line why the word counted none spent", async () => {
		const { tree, sweep } = await claimedAndLeft();

		const kept = await sweep([line(tree, "free", ["own"])]);
		const taken = await sweep([line(tree, "free")]);

		expect(kept.node?.asideUnspent).toEqual({
			"the node didn't watch a session of it leave": 1,
		});
		expect(taken.node?.asideClaimSpent).toBe(1);
		expect(taken.node?.asideUnspent).toBeUndefined();
	});

	it("is kept where the node didn't watch its session leave", async () => {
		const { made, tree, sweep } = await claimedAndLeft("detached");

		const outcome = await sweep([line(tree, "free", ["own"])]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_COMMIT }]);
		expect(await asides(made.main)).toEqual([]);
	});

	it("is kept where its record gains a session as its lock is taken", async () => {
		const { made, tree, record, sweep } = await claimedAndLeft();
		let gained = false;

		const outcome = await sweep([line(tree, "free")], {
			// The session is recorded under the record's lock, after all
			// that is read before it: only a reading made there meets it.
			memory: {
				...made.memory,
				whileUnheld: (path, take, facts) =>
					made.memory.whileUnheld(
						path,
						async (unheld) => {
							gained = true;
							made.memory.remember({
								...record,
								sessions: ["finished", "came-since"],
							});
							return take(unheld);
						},
						facts,
					),
			},
		});

		expect(gained, "a session was recorded under the lock").toBe(true);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "its claim no longer reads as spent: its records here name other sessions than the node was asked of",
			},
		]);
		expect(existsSync(tree), "the tree stands").toBe(true);
		expect(await asides(made.main)).toEqual([]);
	});
});

describe("a claimed tree the word counts spent that stays all the same", () => {
	it("is kept where a stash was made on it, though it holds a change besides", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "set-aside.txt"), "stashed\n");
		await git(tree, "stash", "push", "-q", "--include-untracked");
		writeFileSync(join(tree, "notes.txt"), "never committed\n");
		await settleWork(tree, "notes.txt");

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${KEPT_UNCOMMITTED}${NOT_ASIDE}${STASHED}` },
		]);
		expect(existsSync(tree), "the tree stands").toBe(true);
		expect(await asides(made.main)).toEqual([]);
	});

	it("is kept where a stash was made on it and it holds no more", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		writeFileSync(join(tree, "set-aside.txt"), "stashed\n");
		await git(tree, "stash", "push", "-q", "--include-untracked");
		await settleWork(tree);

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: STASHED }]);
		expect(await asides(made.main)).toEqual([]);
	});

	it("is kept by a sweep that paces no removals, which judges none spent", async () => {
		const { made, tree, sweep } = await claimedAndLeft();

		const outcome = await sweep([line(tree, "free")], {}, false);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([{ path: tree, why: CLAIMED_BRANCH }]);
		expect(outcome.node?.asideUnspent).toBeUndefined();
		expect(await asides(made.main)).toEqual([]);
	});

	it("is kept where its HEAD moved within the day, and says so", async () => {
		const { made, tree, sweep } = await claimedAndLeft();
		await git(tree, "commit", "-q", "--allow-empty", "-m", "made today");

		const outcome = await sweep([line(tree, "free")]);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: `${CLAIMED_BRANCH}${NOT_ASIDE}its HEAD is not known to have stood still a day`,
			},
		]);
		expect(await asides(made.main)).toEqual([]);
	});
});
