/**
 * Which of a bounded sweep's two shares of ended trees goes first: the
 * ended sessions' worktrees and the other providers' spent trees take
 * turns, run by run, and the run says which led and how long each step
 * before the idle phase took.
 *
 * On 9 December a run at home kept 267 ended worktrees, left 70 of
 * them unjudged and spent its whole moment there: the other providers'
 * share took no time at all, 232 of their folders stood, and so it
 * went run after run, the worktrees always first.
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { SHARE_LED } from "../../../../lib/core/work/sweep-turns.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	listedByKey,
	machineWithUs,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** A minute, in milliseconds. */
const MINUTE = 60_000;

/**
 * Three ended worktrees, each changed so every run keeps it and each
 * status a minute long, beside three spent trees of another provider
 * whose every take is a minute long too, and a sweep of them given two
 * minutes, one of them the other providers' share where `share` says so.
 */
async function bothShares(share: number | "none" = MINUTE) {
	const setup = await setUp();
	listedByKey(setup);
	const ended: string[] = [];
	for (const key of ["a-one", "a-two", "a-three"]) {
		const tree = await setup.cut(key, ["-b", key, "@", "main"]);
		writeFileSync(join(tree, "notes.txt"), "x\n");
		ended.push(tree);
	}
	const spent = ["b-one", "b-two", "b-three"].map((key) =>
		setup.elsewhereTree(key),
	);
	for (const tree of spent) settleFolder(tree);
	let clock = 0;
	const run = async () => {
		const began = clock;
		const asked: string[] = [];
		const slow: Exec = async (command, args) => {
			const answer = await exec(command, args);
			const tree = args[args.indexOf("-C") + 1] ?? "";
			if (
				command === "git" &&
				args.includes("status") &&
				ended.includes(tree)
			) {
				asked.push(tree);
				clock += MINUTE;
			}
			return answer;
		};
		const outcome = await sweepEndedTrees({
			exec: slow,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			// A take holds the tree as this process meanwhile.
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => [
				elsewhere(undefined, async (held) => {
					clock += MINUTE;
					rmSync(held.path, { recursive: true, force: true });
				}),
			],
			awake: () => clock,
			stopsJudgingAt: began + 2 * MINUTE,
			asksWithinMs: 2 * MINUTE,
			...(share === "none" ? {} : { othersFirstWithinMs: share }),
		});
		return { outcome, asked, took: outcome.taken.map((one) => one.path) };
	};
	return { run, ended, spent, led: join(dirname(setup.lockPath), SHARE_LED) };
}

describe("the two shares of a bounded sweep's ended trees", () => {
	it("gives the other providers' trees the lead in the run after one the ended worktrees spent whole", async () => {
		const { run, spent } = await bothShares();

		const first = await run();
		const second = await run();

		expect(
			first.asked,
			"the first run's moment went on worktrees",
		).toHaveLength(2);
		expect(first.took, "the first run reached no spent tree").toEqual([]);
		expect(first.outcome.ledBy, "who led the first run").toBe("ended");
		expect(second.outcome.ledBy, "who led the second run").toBe("others");
		expect(second.took, "the second run took a spent tree first").toEqual([
			spent[0],
		]);
	});

	it("gives the ended worktrees the lead again in the run after that", async () => {
		const { run } = await bothShares();

		await run();
		await run();
		const third = await run();

		expect(third.outcome.ledBy, "who led the third run").toBe("ended");
	});

	it("keeps the worktrees first in every run that gives the other providers no share", async () => {
		// The host's own sweeps give none, and judge those trees after the
		// idle phase alone.
		const { run, led } = await bothShares("none");

		const first = await run();
		const second = await run();

		expect(first.took, "the first run reached no spent tree").toEqual([]);
		expect(
			[first.outcome.ledBy, second.outcome.ledBy],
			"a run with one share named a leader",
		).toEqual([undefined, undefined]);
		expect(existsSync(led), "a run with one share wrote who led").toBe(false);
	});

	it("writes who led as the run chooses, so a run stopped in its first share gives the next the other", async () => {
		const { run, led } = await bothShares();

		await run();

		expect(JSON.parse(readFileSync(led, "utf8")), "who led").toEqual({
			led: "ended",
		});
	});

	it("says how long each step before the idle phase took, the other providers' share apart", async () => {
		const { run } = await bothShares();

		await run();
		const { outcome } = await run();

		expect(outcome.othersFirstMs, "the share's own time").toBe(MINUTE);
		expect(outcome.stepsMs, "the steps' times").toEqual({
			held: 0,
			listed: 0,
			orphans: 0,
			stopped: 0,
			ended: MINUTE,
			branches: 0,
		});
	});
});
