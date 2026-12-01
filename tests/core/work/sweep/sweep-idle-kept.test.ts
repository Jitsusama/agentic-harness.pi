/**
 * The idle worktrees a sweep kept, passed over by the next sweep while
 * nothing their keeping rested on has moved, and judged again once
 * something has: their git or folder, their branch on origin, or
 * origin's trunk coming to hold their head. Against a real repository
 * and remote, as the other idle worktree cases are.
 */

import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { IDLE_KEPT } from "../../../../lib/core/work/sweep-idle-kept.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	IDLE,
	leaveAlone,
	pushedAndLeft,
	type Setup,
	sweepWhileOpen,
} from "../support/idle-worktree.ts";
import { disposeAll, exec, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

/** An exec counting the statuses asked of `tree`, a judgement's last read. */
function countingStatuses(tree: string): { exec: Exec; asked: () => number } {
	let asked = 0;
	return {
		exec: async (command, args) => {
			if (args.includes("status") && args.includes(tree)) asked += 1;
			return await exec(command, args);
		},
		asked: () => asked,
	};
}

/** The main checkout `tree` was cut from. */
async function checkoutOf(tree: string): Promise<string> {
	const common = await git(
		tree,
		"rev-parse",
		"--path-format=absolute",
		"--git-common-dir",
	);
	return dirname(common.trim());
}

/** A live session's tree, pushed and then given a commit only it has. */
async function aheadOfOrigin(setup: Setup, branch: string): Promise<string> {
	const { tree } = await pushedAndLeft(setup, branch, IDLE);
	await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
	await leaveAlone(setup, tree, IDLE);
	return tree;
}

describe("remembering the idle worktrees a sweep kept", () => {
	it("judges a kept one once, passing it over unjudged while nothing it rests on moves", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "untracked", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		const first = countingStatuses(tree);
		await sweepWhileOpen(setup, { exec: first.exec });
		const second = countingStatuses(tree);

		const outcome = await sweepWhileOpen(setup, { exec: second.exec });

		expect(first.asked(), "the first sweep judges it").toBe(1);
		expect(second.asked(), "the second sweep asks its status again").toBe(0);
		expect(outcome.idleStood, "the trees passed over as kept before").toBe(1);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("judges one again once its folder moves, taking it when what kept it is gone", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "cleaned", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		rmSync(join(tree, "notes"));
		await leaveAlone(setup, tree, IDLE + 60_000);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges one again once its own branch moves on origin, taking it once origin holds its head", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "pushed-later");
		const main = await checkoutOf(tree);
		await sweepWhileOpen(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "push", "-q", "origin", `${head}:refs/heads/pushed-later`);
		await git(main, "fetch", "-q", "origin");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.remote)).toEqual([
			"origin/pushed-later",
		]);
	});

	it("judges one again once origin's trunk comes to hold its head, though its own branch never moved", async () => {
		const setup = await setUp();
		const tree = await aheadOfOrigin(setup, "merged-later");
		const main = await checkoutOf(tree);
		await git(main, "remote", "set-head", "origin", "main");
		await sweepWhileOpen(setup);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(main, "push", "-q", "origin", `${head}:refs/heads/main`);
		await git(main, "fetch", "-q", "origin");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("judges every one again when what it remembered can't be read whole", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "torn", IDLE);
		writeFileSync(join(tree, "notes"), "mine\n");
		await leaveAlone(setup, tree, IDLE);
		await sweepWhileOpen(setup);
		writeFileSync(join(dirname(setup.lockPath), IDLE_KEPT), '{"');
		const again = countingStatuses(tree);

		const outcome = await sweepWhileOpen(setup, { exec: again.exec });

		expect(again.asked(), "the sweep asks its status again").toBe(1);
		expect(outcome.idleStood).toBeUndefined();
	});
});
