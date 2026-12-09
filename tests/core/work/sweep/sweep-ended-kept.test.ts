/**
 * The ended worktrees a sweep kept for what only the tree's own change
 * can lift: holding more than a branch no remote holds, uncommitted
 * changes, or a commit no branch or tag holds. The next sweep passes
 * each over, its status unasked, while nothing its keeping rested on
 * has moved, and judges it again once something has. A keep git didn't
 * answer for is never remembered, nor one that time alone lifts.
 * Against a real repository and remote, as the other ended cases are.
 */

import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { EXIT_TIMED_OUT } from "../../../../lib/core/exec/spawn.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	settle,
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

/**
 * A settled ended tree whose branch no remote holds, with an ignored
 * file its branch can't keep, so the sweep keeps it.
 */
async function keptForItsIgnoredFile(
	cut: Parameters<typeof landed>[0],
	branch: string,
): Promise<string> {
	const tree = await landed(cut, branch);
	writeFileSync(join(tree, ".gitignore"), ".env\n");
	await git(tree, "add", ".gitignore");
	await git(tree, "commit", "-q", "-m", "ignore .env");
	writeFileSync(join(tree, ".env"), "only here\n");
	await settle(tree);
	return tree;
}

describe("remembering the ended worktrees a sweep kept", () => {
	it("judges a kept one once, passing it over unjudged while nothing it rests on moves", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsIgnoredFile(cut, "ignored-twice");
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
		expect(outcome.kept).toEqual([{ path: tree, why: UNPUSHED_KEPT }]);
		expect(existsSync(join(tree, ".env")), "the ignored file").toBe(true);
	});

	it("judges one again once its folder moves, taking it when what kept it is gone", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsIgnoredFile(cut, "ignored-then-gone");
		const paced = { betweenIdleTakes: async () => {} };
		await sweep([], undefined, paced);
		expect(
			(await sweep([], undefined, paced)).endedStood,
			"the kept tree passed over before it moved",
		).toBe(1);
		rmSync(join(tree, ".env"));

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("remembers no keep git didn't answer for", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsIgnoredFile(cut, "ignored-unheard");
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

describe("remembering the ended worktrees only their own change frees", () => {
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

	it("asks one kept for its changes its status once, and passes it over after", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsChange(cut, "changed-twice");
		const first = countingStatuses(tree);
		const judged = await sweep([], undefined, { exec: first.exec });
		const second = countingStatuses(tree);

		const outcome = await sweep([], undefined, { exec: second.exec });

		expect(judged.kept).toEqual([{ path: tree, why: UNCOMMITTED_KEPT }]);
		expect(first.asked(), "the first sweep asks its status").toBe(1);
		expect(second.asked(), "the second sweep asked it again").toBe(0);
		expect(outcome.endedStood, "the trees passed over as kept before").toBe(1);
		expect(outcome.kept).toEqual([{ path: tree, why: UNCOMMITTED_KEPT }]);
		expect(existsSync(join(tree, "notes.txt")), "its change").toBe(true);
	});

	it("judges it again once its folder moves, taking it when its change is gone", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsChange(cut, "changed-then-clean");
		await sweep();
		expect(
			(await sweep()).endedStood,
			"the kept tree passed over before it moved",
		).toBe(1);
		rmSync(join(tree, "notes.txt"));

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("passes over one at a commit no ref holds, and judges it again once its head moves", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptAtItsOwnCommit(cut, "own-commit");
		const first = countingStatuses(tree);
		const judged = await sweep([], undefined, { exec: first.exec });
		const second = countingStatuses(tree);
		const passed = await sweep([], undefined, { exec: second.exec });

		expect(judged.kept).toEqual([{ path: tree, why: UNHELD_KEPT }]);
		expect(first.asked(), "the first sweep asks its status").toBe(1);
		expect(second.asked(), "the second sweep asked it again").toBe(0);
		expect(passed.endedStood, "the trees passed over as kept before").toBe(1);
		expect(passed.kept).toEqual([{ path: tree, why: UNHELD_KEPT }]);

		await git(tree, "checkout", "-q", "--detach", "main");
		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("remembers no status git didn't answer", async () => {
		const { cut, sweep } = await setUp();
		const tree = await keptForItsChange(cut, "changed-unheard");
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
		expect(outcome.kept).toEqual([{ path: tree, why: UNCOMMITTED_KEPT }]);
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
