/**
 * The sweep and a tree a carry brought that the tool has since filed
 * under its own name too, in a real repository
 * (../support/sweep-live.ts). The carry's record names its session and
 * no process; the tool's names a process, and is the one the rules for
 * a worktree read. The records are listed by key, the tool's after
 * the carry's unless a case says otherwise, since a folder lists its
 * files in an order no name settles.
 */

import { existsSync, symlinkSync, utimesSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { HeldTree } from "../../../../lib/core/work/broker.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import {
	IDLE,
	leaveAlone,
	OPEN_SESSION,
	pushedAndLeft,
	type Setup,
	sweepWhileOpen,
} from "../support/idle-worktree.ts";
import {
	disposeAll,
	ENDED,
	exec,
	listedByKey,
	machine,
	pinnedWhereNoRefHolds,
	RUNNING,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The provider a carry files its tree under. */
const CARRIED = "carried";

/** The key the carry's record is filed under. */
const CARRY_KEY = "carried-here-0001";

/** The tool's key, and branch, for the same folder. */
const OWN = "work";

/** The folder `at` as a link in its parent, to that parent, leads to it. */
function byLink(at: string): string {
	const link = join(dirname(at), "by-link");
	symlinkSync(dirname(at), link);
	return join(link, basename(at));
}

/** The tool's own record of the folder at `tree`. */
function ownRecord(made: Setup, tree: string): HeldTree {
	const own = made.memory.recall().find((one) => one.path === tree);
	if (own === undefined) throw new Error("the cut filed no record");
	return own;
}

/**
 * File a carry's record of the folder the record `own` names, spelled
 * `at`, naming `session` and no process, and as old as `ago` says.
 */
function carriedBeside(
	made: Setup,
	own: HeldTree,
	at: string,
	session: string,
	ago = 0,
): void {
	const { owners: _, ...rest } = own;
	made.memory.remember({
		...rest,
		identity: { key: CARRY_KEY, shareable: false },
		path: at,
		providerId: CARRIED,
		sessions: [session],
	});
	const then = new Date(Date.now() - ago);
	utimesSync(join(made.state, "cut", `${CARRY_KEY}.json`), then, then);
	utimesSync(own.path, then, then);
}

/**
 * Put a process since ended on the carry's record, as a tool call
 * naming the tree by the carry's key leaves one, the record as old as
 * `ago` says.
 */
function namedByOneEnded(made: Setup, ago: number): void {
	const carry = made.memory
		.recall()
		.find((one) => one.identity.key === CARRY_KEY);
	if (carry === undefined) throw new Error("no carry's record is filed");
	made.memory.remember({ ...carry, owners: [ENDED] });
	const then = new Date(Date.now() - ago);
	utimesSync(join(made.state, "cut", `${CARRY_KEY}.json`), then, then);
}

/** The providers of the records there are, in order. */
const providers = (made: Setup): string[] =>
	made.memory
		.recall()
		.map((one) => one.providerId)
		.sort();

/**
 * A tree the tool cut for a session still open, pushed and left alone
 * past the idle window, with a carry's record of the folder beside it,
 * spelled by `spelled` and as old.
 */
async function twiceAndIdle(spelled: (tree: string) => string, own = OWN) {
	const made = await setUp();
	listedByKey(made);
	const { tree } = await pushedAndLeft(made, own, IDLE);
	carriedBeside(made, ownRecord(made, tree), spelled(tree), OPEN_SESSION, IDLE);
	return { made, tree };
}

/** How long a pinned snapshot here is left unused: past its idle window. */
const LONG_IDLE = 2 * IDLE;

/**
 * A snapshot the tool pinned for a session still open, left unused
 * past its idle window, with a carry's record of the folder beside it
 * where `spelled` says how that one spells it.
 */
async function pinnedAndIdle(spelled?: (tree: string) => string) {
	const made = await setUp();
	listedByKey(made);
	const snapshot = join(made.state, "pins", "review");
	await pinnedWhereNoRefHolds(made.main, made.memory, snapshot, [RUNNING]);
	await leaveAlone(made, snapshot, LONG_IDLE);
	if (spelled !== undefined) {
		carriedBeside(
			made,
			ownRecord(made, snapshot),
			spelled(snapshot),
			OPEN_SESSION,
			LONG_IDLE,
		);
	}
	return { made, snapshot };
}

/**
 * A merged tree the tool cut for a session since ended, with a carry's
 * record of the same folder beside it where `spelled` says how that
 * one spells it.
 */
async function twiceAndEnded(spelled?: (tree: string) => string) {
	const made = await setUp();
	listedByKey(made);
	const tree = await made.cut(OWN, ["-b", OWN, "@", "main"]);
	const own = { ...ownRecord(made, tree), sessions: ["came"] };
	made.memory.remember(own);
	if (spelled !== undefined) carriedBeside(made, own, spelled(tree), "came");
	const sweep = () =>
		sweepEndedTrees({
			exec,
			memory: made.memory,
			claims: [],
			lockPath: made.lockPath,
			facts: machine,
			liveSessions: async () => new Set<string>(),
			nodeStands: async () => ({ stands: new Map([["came", "ended"]]) }),
			leftAlive: async () => new Set<string>(),
		});
	return { made, tree, sweep };
}

describe("a sweep over a carried tree its open session left idle, filed by the tool too", () => {
	it("keeps the folder and both records where they spell it alike", async () => {
		const { made, tree } = await twiceAndIdle((at) => at);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("keeps the folder and both records where the carry's spells it by a link", async () => {
		const { made, tree } = await twiceAndIdle(byLink);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	// Listed last, the carry's record is the one read for the folder,
	// and the rules for a worktree never weigh it.
	it("keeps the folder and both records where the carry's is listed after the tool's", async () => {
		const { made, tree } = await twiceAndIdle((at) => at, "at-first");

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	// A tool call naming the tree by the carry's key puts its process
	// on the carry's record, which no longer reads as held once that
	// process ends.
	it("keeps the folder where the carry's record names a process since ended", async () => {
		const { made, tree } = await twiceAndIdle((at) => at);
		namedByOneEnded(made, IDLE);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("keeps the folder where the carry's record, by a link, names a process since ended", async () => {
		const { made, tree } = await twiceAndIdle(byLink);
		namedByOneEnded(made, IDLE);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("keeps the folder and both records where the tool's own spells it by a link", async () => {
		const made = await setUp();
		listedByKey(made);
		const { tree } = await pushedAndLeft(made, OWN, IDLE);
		const own = { ...ownRecord(made, tree), path: byLink(tree) };
		made.memory.remember(own);
		carriedBeside(made, { ...own, path: tree }, tree, OPEN_SESSION, IDLE);
		const then = new Date(Date.now() - IDLE);
		utimesSync(join(made.state, "cut", `${OWN}.json`), then, then);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("still takes one as idle that only the tool's record names, by a link", async () => {
		const made = await setUp();
		const { tree } = await pushedAndLeft(made, OWN, IDLE);
		const at = byLink(tree);
		made.memory.remember({ ...ownRecord(made, tree), path: at });
		const then = new Date(Date.now() - IDLE);
		utimesSync(join(made.state, "cut", `${OWN}.json`), then, then);
		utimesSync(tree, then, then);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([at]);
	});

	it("still takes one as idle that only the tool's record names", async () => {
		const made = await setUp();
		const { tree } = await pushedAndLeft(made, OWN, IDLE);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("still takes one as idle where a carry's record names another folder", async () => {
		const made = await setUp();
		const { tree } = await pushedAndLeft(made, OWN, IDLE);
		const other = await made.cut("other", ["-b", "other", "@", "main"]);
		carriedBeside(made, ownRecord(made, other), other, OPEN_SESSION, IDLE);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(other), "the carried tree stands").toBe(true);
	});
});

describe("a sweep over a carried snapshot its open session left unused, pinned by the tool too", () => {
	it("keeps the folder and both records where they spell it alike", async () => {
		const { made, snapshot } = await pinnedAndIdle((at) => at);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(snapshot), "the carried snapshot stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("keeps the folder and both records where the carry's spells it by a link", async () => {
		const { made, snapshot } = await pinnedAndIdle(byLink);

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(snapshot), "the carried snapshot stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("still takes one as unused that only the tool's record names", async () => {
		const { made, snapshot } = await pinnedAndIdle();

		const outcome = await sweepWhileOpen(made);

		expect(outcome.taken.map((one) => one.path)).toEqual([snapshot]);
	});
});

describe("a sweep over a carried tree whose session ended, filed by the tool too", () => {
	it("still takes one that only the tool's record names", async () => {
		const { tree, sweep } = await twiceAndEnded();

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("keeps the folder and both records where they spell it alike", async () => {
		const { made, tree, sweep } = await twiceAndEnded((at) => at);

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});

	it("keeps the folder and both records where the carry's spells it by a link", async () => {
		const { made, tree, sweep } = await twiceAndEnded(byLink);

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([]);
		expect(existsSync(tree), "the carried tree stands").toBe(true);
		expect(providers(made)).toEqual([CARRIED, "git-worktree"]);
	});
});
