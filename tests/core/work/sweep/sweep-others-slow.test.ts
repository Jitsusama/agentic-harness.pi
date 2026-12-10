/**
 * The other providers' ended trees a sweep kept after a slow judging,
 * as one whose status ran out its minute: remembered beside the lock,
 * and asked nothing again while the tree reads the same.
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import {
	PUSHED_SETTLE_MS,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	machineWithUs,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

type Setup = Awaited<ReturnType<typeof setUp>>;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** What the provider of these cases says of a tree it keeps. */
const KEPT = "its provider keeps it";

/** Another provider's tree under `key`, left alone two days. */
function settledTree(setup: Setup, key: string): string {
	const tree = setup.elsewhereTree(key);
	settleFolder(tree);
	return tree;
}

/**
 * Give the checkout of `tree` a git folder with a HEAD, its log and an
 * index, each two days back, and settle the folders again.
 */
function withGit(tree: string): string {
	const git = join(tree, "src", ".git");
	mkdirSync(join(git, "logs"), { recursive: true });
	const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
	for (const one of ["HEAD", "index", join("logs", "HEAD")]) {
		writeFileSync(join(git, one), "");
		utimesSync(join(git, one), then, then);
	}
	settleFolder(tree);
	return git;
}

/**
 * Sweeps of `setup` whose every judgement through `judge` spends
 * `spends` of a clock the case may move, with the trees asked and what
 * the walk was told.
 */
function runsOf(
	setup: Setup,
	judge: (held: HeldTree) => Promise<string | undefined>,
	spends = MINUTE,
) {
	const clock = { at: 0 };
	const asked: string[] = [];
	const walked: { path: string; passed?: string; stoodFor?: string }[] = [];
	const judging: TreeProvider = {
		...elsewhere(undefined),
		whyKept: async (held) => {
			asked.push(held.path);
			clock.at += spends;
			return await judge(held);
		},
	};
	const started = Date.now();
	const run = () =>
		sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => [judging],
			awake: () => clock.at,
			now: () => started + clock.at,
			walked: (tree) => walked.push(tree),
		});
	return { run, asked, walked, clock, provider: judging.id };
}

describe("another provider's tree kept after a slow judging", () => {
	it("is asked nothing by the next run, which keeps it for the same reason", async () => {
		// At home on 10 December a run read one such tree for its whole
		// minute, kept it for the read running out, and remembered nothing:
		// the next run to reach it would read the minute again.
		const setup = await setUp();
		const tree = settledTree(setup, "slow");
		const { run, asked, walked, provider } = runsOf(setup, async () => KEPT);

		const first = await run();
		const second = await run();

		expect(asked, "its provider was asked once").toEqual([tree]);
		expect(first.othersStood, "the first run passed none over").toBe(undefined);
		expect(second.othersStood, "the second run passed it over").toBe(1);
		expect(second.kept, "the second run kept it, saying why").toEqual([
			{ path: tree, why: KEPT },
		]);
		expect(
			walked.map((one) => [one.path, one.passed?.endsWith(`: ${KEPT}`)]),
			"the walk heard it was passed over, and why",
		).toEqual([[tree, true]]);
		// A runner counts which providers answered a judging: a keep that
		// stands is its provider's answer, though it was asked nothing.
		expect(
			walked.map((one) => one.stoodFor),
			"the walk heard whose answer stood",
		).toEqual([provider]);
	});

	it("is remembered from a judging of twenty seconds, written as the run ends", async () => {
		// Short of the half minute at which a run writes what it remembers
		// as it goes, so only the write at the run's end keeps it.
		const setup = await setUp();
		const tree = settledTree(setup, "twenty");
		const { run, asked } = runsOf(setup, async () => KEPT, 20_000);

		await run();
		const second = await run();

		expect(asked, "its provider was asked once").toEqual([tree]);
		expect(second.othersStood, "the second run passed it over").toBe(1);
	});

	it("is asked again by each run where the judging took a millisecond less", async () => {
		const setup = await setUp();
		const tree = settledTree(setup, "under");
		const { run, asked } = runsOf(setup, async () => KEPT, 19_999);

		await run();
		await run();

		expect(asked, "its provider was asked by each run").toEqual([tree, tree]);
	});

	it("is asked again by each run where the judging was quick", async () => {
		// A quick answer may move by being asked again, as one that asks a
		// few refs a run does, and costs little to ask.
		const setup = await setUp();
		const tree = settledTree(setup, "quick");
		const { run, asked } = runsOf(setup, async () => KEPT, 5_000);

		await run();
		const second = await run();

		expect(asked, "its provider was asked by each run").toEqual([tree, tree]);
		expect(second.othersStood, "none was passed over").toBe(undefined);
	});

	it("is asked again once its folder has moved", async () => {
		const setup = await setUp();
		const tree = settledTree(setup, "moved");
		const { run, asked } = runsOf(setup, async () => KEPT);

		await run();
		// Moved since, and settled again: a day and a half back.
		const moved = new Date(Date.now() - 1.5 * PUSHED_SETTLE_MS);
		utimesSync(join(tree, "src"), moved, moved);
		await run();

		expect(asked, "its provider was asked again").toEqual([tree, tree]);
	});

	it("is asked nothing though a status has rewritten its index since", async () => {
		// A provider's own status may refresh the index of the tree it
		// judges, and so may anybody's: no work is done by it.
		const setup = await setUp();
		const tree = settledTree(setup, "indexed");
		const git = withGit(tree);
		const { run, asked } = runsOf(setup, async () => KEPT);

		await run();
		// Rewritten now, as the judging's own status leaves it: later than
		// anything the tree's record says of its use.
		const rewritten = new Date();
		utimesSync(join(git, "index"), rewritten, rewritten);
		const second = await run();

		expect(asked, "its provider was asked once").toEqual([tree]);
		expect(second.othersStood, "the second run passed it over").toBe(1);
	});

	it("is asked again where it moved while it was judged", async () => {
		// What the keep rests on is read before the asking: a tree worked
		// in during a slow read is remembered as it was, so not passed over.
		const setup = await setUp();
		const tree = settledTree(setup, "moved-meanwhile");
		const { run, asked } = runsOf(setup, async (held) => {
			const moved = new Date(Date.now() - 1.5 * PUSHED_SETTLE_MS);
			utimesSync(join(held.path, "src"), moved, moved);
			return KEPT;
		});

		await run();
		await run();

		expect(asked, "its provider was asked again").toEqual([tree, tree]);
	});

	it("is asked again a day on, and not before", async () => {
		// A slow keep is often a read that ran out, which says nothing of
		// the tree: a week of it would hold a spent tree a week.
		const setup = await setUp();
		const tree = settledTree(setup, "aged");
		const { run, asked, clock } = runsOf(setup, async () => KEPT);

		await run();
		clock.at += 20 * 60 * MINUTE;
		await run();
		const within = asked.length;
		clock.at += 6 * 60 * MINUTE;
		await run();

		expect(within, "twenty hours on it was asked nothing").toBe(1);
		expect(asked, "over a day on it was asked again").toEqual([tree, tree]);
	});

	it("is asked again where the slow judging threw", async () => {
		// A provider that couldn't judge may be able to next run, as one
		// whose tools were out of reach.
		const setup = await setUp();
		const tree = settledTree(setup, "threw");
		const { run, asked } = runsOf(setup, async () => {
			throw new Error("its tools were away");
		});

		await run();
		const second = await run();

		expect(asked, "its provider was asked by each run").toEqual([tree, tree]);
		expect(second.othersStood, "none was passed over").toBe(undefined);
	});

	it("is taken by a later run once its provider calls it spent", async () => {
		// A remembered keep only keeps: a tree asked again and found spent
		// goes as any other does.
		const setup = await setUp();
		const tree = settledTree(setup, "spent-later");
		let spent = false;
		const { run, clock } = runsOf(setup, async () =>
			spent ? undefined : KEPT,
		);

		await run();
		spent = true;
		const stood = await run();
		clock.at += 2 * DAY;
		const later = await run();

		expect(stood.taken, "it stood while remembered").toEqual([]);
		expect(
			later.taken.map((one) => one.path),
			"it went once asked again",
		).toEqual([tree]);
	});
});
