/**
 * The ended worktrees on a branch no remote holds that a sweep kept for
 * holding more than their branch, passed over by the next sweep while
 * nothing their keeping rested on has moved, and judged again once
 * something has. A keep git didn't answer for is never remembered.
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
