/**
 * The ended worktrees a sweep kept and remembers: one holding more
 * than a branch no remote holds, which no putting aside holds either
 * (sweep-put-aside.test.ts), passed over once its status is read,
 * as the rules ahead of that keep may still take it; and one at a
 * commit no branch or tag holds, passed over with its status unasked.
 * Each stands while nothing its keeping rested on has moved, and is
 * judged again once something has. A keep git didn't answer for is
 * never remembered, nor one that time alone lifts, nor one for
 * uncommitted changes, which a runner's own memory of statuses answers
 * without git.
 * Against a real repository and remote, as the other ended cases are.
 */

import {
	existsSync,
	lutimesSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { EXIT_TIMED_OUT } from "../../../../lib/core/exec/spawn.ts";
import { PUSHED_SETTLE_MS } from "../../../../lib/core/work/sweep.ts";
import {
	ENDED_KEPT,
	VERDICT_LASTS_MS,
} from "../../../../lib/core/work/sweep-idle-kept.ts";
import type { Walked } from "../../../../lib/core/work/sweep-light.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	pinnedWhereNoRefHolds,
	settle,
	settleWork,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** Why an ended tree on a branch no remote holds is kept. */
const UNPUSHED_KEPT =
	"no remote holds its branch, and git can't show its branch holds all it has";

/** Why an ended tree holding a change is kept. */
const UNCOMMITTED_KEPT = "it has uncommitted changes, which exist nowhere else";

/** Why an ended tree at a commit nothing else holds is kept. */
const UNHELD_KEPT =
	"nothing holds it, but no branch or tag holds the commit it sits at, so the tree may be all that keeps that commit";

/** What a keep says after its reason where the sweep paces no removals. */
const UNPACED =
	"; not put aside: this sweep paces no removals, as one inside a session's host doesn't";

/** An exec counting the statuses asked of `tree`. */
function countingStatuses(tree: string): { exec: Exec; asked: () => number } {
	let asked = 0;
	return {
		exec: async (command, args) => {
			if (args.includes(tree) && args.includes("status")) asked += 1;
			return await exec(command, args);
		},
		asked: () => asked,
	};
}

/**
 * An exec counting the walks asked of `tree`: the status with ignored
 * files that only judging a tree on a branch no remote holds reads.
 */
function countingWalks(tree: string): { exec: Exec; asked: () => number } {
	let asked = 0;
	return {
		exec: async (command, args) => {
			if (args.includes(tree) && args.includes("--ignored=matching")) {
				asked += 1;
			}
			return await exec(command, args);
		},
		asked: () => asked,
	};
}

/** What follows that where its work couldn't be put aside either. */
const NOT_ASIDE =
	"; not put aside: it holds another repository, whose own work git would not read";

/**
 * A settled ended tree whose branch no remote holds, with a repository
 * of its own inside it that git ignores, whose commits no branch of the
 * tree's can keep and no putting aside holds, so the sweep keeps it.
 */
async function keptForItsOwnRepository(
	cut: Parameters<typeof landed>[0],
	branch: string,
): Promise<string> {
	const tree = await landed(cut, branch);
	writeFileSync(join(tree, ".gitignore"), "inner/\n");
	await git(tree, "add", ".gitignore");
	await git(tree, "commit", "-q", "-m", "ignore inner");
	const inner = join(tree, "inner");
	mkdirSync(inner);
	await git(inner, "init", "-q");
	writeFileSync(join(inner, "only-here.txt"), "only here\n");
	await git(inner, "add", "-A");
	await git(
		inner,
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.com",
		"commit",
		"-qm",
		"inside",
	);
	await settleWork(tree, "inner");
	// Each file below it too: a folder git ignores whole is read by
	// what it holds, not by its own time.
	const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
	for (const name of readdirSync(inner, { recursive: true })) {
		lutimesSync(join(inner, String(name)), then, then);
	}
	return tree;
}

describe("remembering the ended worktrees a sweep kept", () => {
	it("judges a kept one once, passing it over unjudged while nothing it rests on moves", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsOwnRepository(cut, "inner-twice");
		const first = countingWalks(tree);
		await sweep([], undefined, {
			betweenIdleTakes: async () => {},
			exec: first.exec,
		});
		const second = countingWalks(tree);

		const outcome = await sweep([], undefined, {
			betweenIdleTakes: async () => {},
			exec: second.exec,
		});

		expect(first.asked(), "the first sweep judges it").toBe(1);
		expect(second.asked(), "the second sweep didn't walk it").toBe(0);
		expect(outcome.endedStood, "the trees passed over as kept before").toBe(1);
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNPUSHED_KEPT}${NOT_ASIDE}` },
		]);
		expect(
			existsSync(join(tree, "inner", "only-here.txt")),
			"its own repository's file",
		).toBe(true);
	});

	it("asks a kept one its status every run, so a rule ahead of that keep can still take it", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsOwnRepository(cut, "inner-asked");
		const paced = { betweenIdleTakes: async () => {} };
		await sweep([], undefined, paced);
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, {
			...paced,
			exec: again.exec,
		});

		expect(again.asked(), "the statuses the second sweep asked it").toBe(1);
		expect(outcome.endedStood, "passed over once its status was read").toBe(1);
	});

	it("judges one again once its folder moves, taking it when what kept it is gone", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsOwnRepository(cut, "inner-then-gone");
		const paced = { betweenIdleTakes: async () => {} };
		await sweep([], undefined, paced);
		expect(
			(await sweep([], undefined, paced)).endedStood,
			"the kept tree passed over before it moved",
		).toBe(1);
		rmSync(join(tree, "inner"), { recursive: true });

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("remembers no keep git didn't answer for", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsOwnRepository(cut, "inner-unheard");
		// The stash's list cut off by its clock, as on a loaded machine.
		const cutOff: Exec = async (command, args) =>
			args.includes(tree) && args.includes("stash")
				? { code: EXIT_TIMED_OUT, stdout: "", stderr: "" }
				: await exec(command, args);
		const unheard = await sweep([], undefined, {
			betweenIdleTakes: async () => {},
			exec: cutOff,
		});
		expect(unheard.kept, "kept while git didn't answer").toEqual([
			{ path: tree, why: UNPUSHED_KEPT },
		]);
		const again = countingWalks(tree);

		const outcome = await sweep([], undefined, {
			betweenIdleTakes: async () => {},
			exec: again.exec,
		});

		expect(again.asked(), "the next sweep walks it again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
	});
});

describe("remembering the ended worktrees at a commit only they hold", () => {
	/** A pushed, settled ended tree with a file git doesn't know. */
	async function keptForItsChange(
		cut: Parameters<typeof landed>[0],
		branch: string,
	): Promise<string> {
		const tree = await landed(cut, branch);
		writeFileSync(join(tree, "notes.txt"), "only here\n");
		await settle(tree);
		return tree;
	}

	/** An ended tree left at a commit of its own that no ref holds. */
	async function keptAtItsOwnCommit(
		cut: Parameters<typeof landed>[0],
		key: string,
	): Promise<string> {
		const tree = await cut(key, ["--detach", "@", "main"]);
		await git(tree, "commit", "-q", "--allow-empty", "-m", `only in ${key}`);
		await settle(tree);
		return tree;
	}

	/** Rewrite each verdict kept beside the lock in `state`. */
	function rewriteVerdicts(
		state: string,
		change: (verdict: Record<string, unknown>) => void,
	): void {
		const file = join(state, ENDED_KEPT);
		const read: Record<string, Record<string, unknown>> = JSON.parse(
			readFileSync(file, "utf8"),
		);
		for (const verdict of Object.values(read)) change(verdict);
		writeFileSync(file, JSON.stringify(read));
	}

	it("asks one kept for its changes its status every run, remembering none", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsChange(cut, "changed-twice");
		await sweep();
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the second sweep asks its status").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNCOMMITTED_KEPT}${UNPACED}` },
		]);
	});

	it("passes over one at a commit no ref holds, and takes it once trunk holds its head", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-commit");
		const first = countingStatuses(tree);
		const judged = await sweep([], undefined, { exec: first.exec });
		const second = countingStatuses(tree);
		const passed = await sweep([], undefined, { exec: second.exec });

		expect(judged.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);
		expect(first.asked(), "the first sweep asks its status").toBe(1);
		expect(second.asked(), "the second sweep asked it again").toBe(0);
		expect(passed.endedStood, "the trees passed over as kept before").toBe(1);
		expect(passed.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);

		await git(tree, "checkout", "-q", "--detach", "main");
		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once its head moves to another commit only it holds", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-then-another");
		await sweep();
		expect(
			(await sweep()).endedStood,
			"the kept tree passed over before it moved",
		).toBe(1);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "another");
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the next sweep asks its status again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("tells whoever hears each tree walked of one it passes over, and why", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-told");
		await sweep();
		const heard: Walked[] = [];

		await sweep([], undefined, { walked: (one) => heard.push(one) });

		expect(heard).toEqual([
			{
				path: tree,
				passed: `an earlier sweep kept it, and nothing that rested on has moved: ${UNHELD_KEPT}`,
			},
		]);
	});

	it("remembers no commit kept alone while its tree's reflog went unread", async () => {
		const { main, state, memory, sweep } = await setUp();
		const tree = join(state, "pinned");
		await pinnedWhereNoRefHolds(main, memory, tree);
		await settle(tree);
		// Its reflog cut off by its clock, as on a loaded machine, so the
		// run can't tell it never left its pin.
		const cutOff: Exec = async (command, args) =>
			args.includes(tree) && args.includes("reflog")
				? { code: EXIT_TIMED_OUT, stdout: "", stderr: "" }
				: await exec(command, args);
		const unheard = await sweep([], undefined, { exec: cutOff });
		expect(unheard.kept, "kept while git didn't answer").toEqual([
			{
				path: tree,
				why: `${UNHELD_KEPT}${UNPACED}; and git didn't read its reflog, so it may sit at its pin still`,
			},
		]);

		const outcome = await sweep();

		expect(outcome.endedStood).toBeUndefined();
		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("remembers none whose record can't say when it was last used", async () => {
		const { cut, sweep, memory } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-undated");
		// As a record filed under another name reads: its stamp would say
		// nothing of the tree's own git or folder moving.
		memory.askedAt = () => undefined;
		await sweep();
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the next sweep asks its status again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);
	});

	it("judges one again once its verdict is a week old, taking it where a tag came to hold its commit", async () => {
		const { main, state, cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-then-tagged");
		await sweep();
		const commit = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "tag", "kept-here", commit);
		expect(
			(await sweep()).endedStood,
			"passed over, as its stamp reads no tag",
		).toBe(1);
		rewriteVerdicts(state, (verdict) => {
			verdict.at = Date.now() - VERDICT_LASTS_MS - 1;
		});

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it.each<[string, (verdict: Record<string, unknown>) => void]>([
		[
			"says no reason",
			(verdict) => {
				verdict.why = undefined;
			},
		],
		[
			"says a reason no sweep remembers",
			(verdict) => {
				verdict.why = "kept for a reason of another day";
			},
		],
		[
			"says a reason that is no text",
			(verdict) => {
				verdict.why = 7;
			},
		],
		[
			"is dated ahead of the clock",
			(verdict) => {
				verdict.at = Date.now() + 60 * 60 * 1000;
			},
		],
	])("judges again a tree whose verdict %s", async (_what, change) => {
		const { state, cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-untrusted");
		await sweep();
		rewriteVerdicts(state, change);
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the next sweep asks its status again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);
	});

	it("remembers no status git didn't answer", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-unheard");
		// Its status cut off by its clock, as on a loaded machine.
		const cutOff: Exec = async (command, args) =>
			args.includes(tree) && args.includes("status")
				? { code: EXIT_TIMED_OUT, stdout: "", stderr: "" }
				: await exec(command, args);
		await sweep([], undefined, { exec: cutOff });
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the next sweep asks its status again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);
	});

	it("remembers no keep that time alone lifts", async () => {
		const { cut, sweep } = await setUp();
		// Pushed, and its head moved within the day: kept until it settles.
		const tree = await landed(cut, "pushed-today");
		await sweep();
		const again = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: again.exec });

		expect(again.asked(), "the next sweep asks its status again").toBe(1);
		expect(outcome.endedStood).toBeUndefined();
		expect(existsSync(tree), "kept while its head is fresh").toBe(true);
	});
});
