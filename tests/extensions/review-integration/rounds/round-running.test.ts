/**
 * A Mac starts as many roster rounds at once as its config allows, one
 * unless it says more, so a start reads which rounds still run there,
 * from the leases their reviewers' own supervisors keep. These pin
 * which rounds count: one a live supervisor holds, or one still
 * handing its reviewers out, or one whose start is claimed and whose
 * folder is yet to come, and never one that finished, an old one, or a
 * judge; and which of the count, or too little free once each young
 * round's share is kept back, holds a start beside them.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	claimRosterStart,
	LEAST_FREE_FOR_ANOTHER_PERCENT,
	LOADED_AFTER_MS,
	ROUND_TAKES_BYTES,
	RUNNING_LOOK_BACK_MS,
	type RunningRound,
	rosterRoundsRunning,
	roundsHeld,
	roundTakesPercent,
	runningSaid,
	SETTLED_AFTER_MS,
	STARTS_CLAIMED,
} from "../../../../extensions/review-integration/round-running.ts";
import { roundRoom } from "../../../../extensions/review-integration/tools/ask-round.ts";
import {
	type AskRound,
	newRunId,
} from "../../../../lib/core/review/ask/run.ts";
import {
	HEARTBEAT_STALE_MS,
	type ProcessFacts,
} from "../../../../lib/subagent/index.ts";
import { STARTING_FOR_MS } from "../../../../lib/subagent/lease.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "round-running-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const SUPERVISOR = 4242;
const SUPERVISOR_STARTED = 1_795_724_446_000;

/** A machine where only the supervisor the leases name still runs. */
const SUPERVISOR_LIVES: ProcessFacts = {
	alive: (pid) => pid === SUPERVISOR,
	startedAt: async (pid) =>
		pid === SUPERVISOR ? SUPERVISOR_STARTED : undefined,
};

/** A run's folder name for a round started at `at`, as reviewers leave it. */
function runNamed(kind: AskRound, at: number, serial = 1): string {
	return newRunId(kind, new Date(at), serial);
}

/** A reviewer's folder in `run`, with the lease its supervisor wrote. */
function reviewer(
	run: string,
	id: string,
	lease: Record<string, unknown> | undefined,
): void {
	const dir = join(root, "runs", run, "reviewers", id);
	mkdirSync(dir, { recursive: true });
	if (lease !== undefined) {
		writeFileSync(join(dir, "lease.json"), JSON.stringify(lease));
	}
}

const held = (now: number) => ({
	supervisorPid: SUPERVISOR,
	supervisorStartedAt: SUPERVISOR_STARTED,
	updatedAt: new Date(now).toISOString(),
	state: "running",
});

const done = (now: number) => ({
	...held(now),
	state: "complete",
	completedAt: new Date(now).toISOString(),
});

describe("whether a roster round still runs here", () => {
	it("finds none where no round has left a folder", async () => {
		expect(
			await rosterRoundsRunning(root, SUPERVISOR_LIVES, Date.now()),
		).toEqual([]);
	});

	it("finds a round whose reviewer a live supervisor holds, counting who still runs", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 5 * 60_000);
		reviewer(run, "hawk", held(now));
		reviewer(run, "owl", held(now));
		reviewer(run, "wren", done(now));

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([
			{
				runId: run,
				reviewersRunning: 2,
				runningMs: 5 * 60_000,
			},
		]);
	});

	it("says how long its youngest reviewer's process has run, once each running one's lease says", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 90_000);
		reviewer(run, "hawk", { ...held(now), childStartedAt: now - 70_000 });
		reviewer(run, "owl", { ...held(now), childStartedAt: now - 80_000 });
		reviewer(run, "wren", done(now));

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([
			{
				runId: run,
				reviewersRunning: 2,
				runningMs: 90_000,
				reviewersUpMs: 70_000,
			},
		]);
	});

	it("says nothing of its reviewers' processes while one running is yet to name its start", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 90_000);
		reviewer(run, "hawk", { ...held(now), childStartedAt: now - 80_000 });
		reviewer(run, "owl", held(now));

		const [round] = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(round, "the round still read as running").toBeDefined();
		expect(round?.reviewersUpMs).toBeUndefined();
	});

	// A council asks its lead alone, the rest once it first answers, so a
	// lead long up says nothing of the load the rest will bring.
	it("says nothing of its reviewers' processes while only its lead is asked", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 90_000);
		reviewer(run, "hawk", { ...held(now), childStartedAt: now - 80_000 });

		const [round] = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(round, "the round still read as running").toBeDefined();
		expect(round?.reviewersUpMs).toBeUndefined();
	});

	it("says how long its reviewers' processes have run once two are asked", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 90_000);
		reviewer(run, "hawk", { ...held(now), childStartedAt: now - 80_000 });
		reviewer(run, "owl", { ...held(now), childStartedAt: now - 75_000 });

		const [round] = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(round?.reviewersUpMs).toBe(75_000);
	});

	it("lists the machine's processes once a look, however many reviewers it reads", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 5 * 60_000);
		for (const id of ["hawk", "owl", "wren", "kite"]) {
			reviewer(run, id, { ...held(now), supervisorStartTicks: undefined });
		}
		let listings = 0;
		let asked = 0;
		const listed: ProcessFacts = {
			alive: (pid) => pid === SUPERVISOR,
			startedAt: async () => {
				asked += 1;
				return SUPERVISOR_STARTED;
			},
			startTimes: async () => {
				listings += 1;
				return new Map([[SUPERVISOR, SUPERVISOR_STARTED]]);
			},
		};

		const [round] = await rosterRoundsRunning(root, listed, now);

		expect(round?.reviewersRunning, "every reviewer read as running").toBe(4);
		expect(listings, "one listing for the look").toBe(1);
		expect(asked, "no program run per reviewer").toBe(0);
	});

	it("falls back to a lease's heartbeat where it names no start, running while it is fresh", async () => {
		const now = Date.now();
		const fresh = runNamed("council", now - 5 * 60_000, 1);
		const { supervisorStartedAt: _, ...unnamed } = held(now);
		reviewer(fresh, "hawk", unnamed);

		expect(
			(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now))[0]?.runId,
		).toBe(fresh);
	});

	it("falls back to a lease's heartbeat where it names no start, gone once it is stale", async () => {
		const now = Date.now();
		const stale = runNamed("council", now - 5 * 60_000, 1);
		const { supervisorStartedAt: _, ...unnamed } = held(
			now - HEARTBEAT_STALE_MS - 1_000,
		);
		reviewer(stale, "hawk", unnamed);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
	});

	it("stops counting a round that never handed out a reviewer once it is old", async () => {
		const now = Date.now();
		const run = runNamed("council", now - STARTING_FOR_MS - 60_000);
		mkdirSync(join(root, "runs", run), { recursive: true });

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
	});

	it("finds none once every reviewer's lease says it completed", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 5 * 60_000);
		reviewer(run, "hawk", done(now));
		reviewer(run, "owl", done(now));

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
	});

	it("finds none whose supervisor is gone, though its lease never closed", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 5 * 60_000);
		reviewer(run, "hawk", { ...held(now), supervisorPid: SUPERVISOR + 1 });

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
	});

	// A supervisor alive past its own wall, as a wedged one is, would
	// otherwise hold every Mac round behind it for as long as it lived.
	it("leaves out a round started before the look back, though a live supervisor holds it, and a judge's", async () => {
		const now = Date.now();
		reviewer(
			runNamed("council", now - RUNNING_LOOK_BACK_MS - 60_000),
			"hawk",
			held(now),
		);
		reviewer(runNamed("judge", now - 60_000), "judge", held(now));

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
	});

	it("leaves out a newer round that finished, past which an older one still runs", async () => {
		const now = Date.now();
		const older = runNamed("stack", now - 20 * 60_000, 1);
		const newer = runNamed("council", now - 2 * 60_000, 2);
		reviewer(older, "hawk", held(now));
		reviewer(newer, "hawk", done(now));

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running.map((round) => round.runId)).toEqual([older]);
	});

	// A Mac that may run two at once has to count them, not stop at one.
	it("counts every round that still runs, newest first", async () => {
		const now = Date.now();
		const older = runNamed("stack", now - 20 * 60_000, 1);
		const newer = runNamed("council", now - 4 * 60_000, 2);
		reviewer(older, "hawk", held(now));
		reviewer(newer, "hawk", held(now));
		reviewer(newer, "owl", held(now));

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([
			{ runId: newer, reviewersRunning: 2, runningMs: 4 * 60_000 },
			{ runId: older, reviewersRunning: 1, runningMs: 20 * 60_000 },
		]);
	});

	it("counts a young round still handing out its reviewers", async () => {
		const now = Date.now();
		const run = runNamed("council", now - 10_000);
		mkdirSync(join(root, "runs", run, "reviewers"), { recursive: true });

		const [round, ...others] = await rosterRoundsRunning(
			root,
			SUPERVISOR_LIVES,
			now,
		);

		expect(others).toEqual([]);
		expect(round).toEqual({
			runId: run,
			reviewersRunning: 0,
			runningMs: 10_000,
		});
		expect(round === undefined ? "" : runningSaid(round)).toContain(
			"its reviewers are still being handed out",
		);
	});
});

/** The claims a start leaves under `root`, by file name. */
function claimsLeft(): string[] {
	const dir = join(root, STARTS_CLAIMED);
	return existsSync(dir) ? readdirSync(dir) : [];
}

// A round takes its start before its tree is built again and its
// ledger written, which for a World change can take a minute or more,
// and its folder comes only with its first reviewer. A claim counts it
// from the start, so a start a minute later can't pass beside it unseen.
describe("a start claimed before its round's folder", () => {
	it("counts as a young round handing out its reviewers until its folder comes", async () => {
		const now = Date.now();
		await claimRosterStart(root, "shop/world#1", now - 40_000, SUPERVISOR);

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running).toEqual([
			{
				runId: "a round on shop/world#1 taking its start",
				reviewersRunning: 0,
				runningMs: 0,
			},
		]);
	});

	// Its own round found a claim older than the settling time stopped
	// keeping back its share, though none of its reviewers had loaded.
	it("keeps its share back past the settling time, as no reviewer of it has loaded", async () => {
		const now = Date.now();
		await claimRosterStart(
			root,
			"shop/world#1",
			now - SETTLED_AFTER_MS - 30_000,
			SUPERVISOR,
		);

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);
		const held = await roundsHeld(running, 5, async () => 70, 20);

		expect(held?.by).toBe("young");
	});

	// Round -000020's F9: nothing joined a Linux claim to the next start's
	// reading, so the claim could stop keeping its share back unseen.
	it("keeps its share back on Linux from the next start's reading", async () => {
		const now = Date.now();
		await claimRosterStart(root, "shop/world#1", now - 40_000, SUPERVISOR);
		const kept: unknown[] = [];
		const room = roundRoom(
			"linux",
			undefined,
			() => rosterRoundsRunning(root, SUPERVISOR_LIVES, now),
			undefined,
			undefined,
			async (keeps) => {
				kept.push(keeps);
				return undefined;
			},
		);

		await room.short();

		expect(kept).toEqual([
			{
				gib: ROUND_TAKES_BYTES / 1024 ** 3,
				for: "a round on shop/world#1 taking its start, whose reviewers may not have loaded",
			},
		]);
	});

	it("gives way to its own round's folder once named for it, counted once", async () => {
		const now = Date.now();
		const claim = await claimRosterStart(
			root,
			"shop/world#1",
			now - 40_000,
			SUPERVISOR,
		);
		const run = runNamed("council", now - 10_000);
		await claim.named(run);
		reviewer(run, "hawk", held(now));

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running.map((round) => round.runId)).toEqual([run]);
		expect(claimsLeft(), "a claim its folder answered is gone").toEqual([]);
	});

	it("still counts once named, until its round's folder comes", async () => {
		const now = Date.now();
		const claim = await claimRosterStart(root, "a#1", now - 20_000, SUPERVISOR);
		await claim.named(runNamed("council", now - 5_000));

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running.map((round) => round.runId)).toEqual([
			"a round on a#1 taking its start",
		]);
	});

	// On 29 November its own round found that pairing claims to folders by
	// time let any later folder answer one: a retry's, a room round's or
	// another session's, so a start beside the claimed round passed unseen.
	it("isn't answered by another round's folder, however new", async () => {
		const now = Date.now();
		const claim = await claimRosterStart(
			root,
			"shop/world#1",
			now - 40_000,
			SUPERVISOR,
		);
		await claim.named(runNamed("council", now - 30_000, 7));
		const other = runNamed("council", now - 10_000, 2);
		reviewer(other, "hawk", held(now));

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running.map((round) => round.runId)).toEqual([
			"a round on shop/world#1 taking its start",
			other,
		]);
		expect(claimsLeft()).toHaveLength(1);
	});

	it("isn't answered by any folder while its round has named none", async () => {
		const now = Date.now();
		await claimRosterStart(root, "shop/world#1", now - 40_000, SUPERVISOR);
		const newer = runNamed("council", now - 10_000);
		reviewer(newer, "hawk", held(now));

		const running = await rosterRoundsRunning(root, SUPERVISOR_LIVES, now);

		expect(running.map((round) => round.runId)).toEqual([
			"a round on shop/world#1 taking its start",
			newer,
		]);
	});

	it("counts no more, and goes, when it says it was taken ahead of the look", async () => {
		const now = Date.now();
		await claimRosterStart(root, "a#1", now + 60 * 60_000, SUPERVISOR);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
		expect(claimsLeft()).toEqual([]);
	});

	it("still counts when taken a moment ahead, as two clocks read apart", async () => {
		const now = Date.now();
		await claimRosterStart(root, "a#1", now + 1_000, SUPERVISOR);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toHaveLength(
			1,
		);
	});

	it("isn't read as a claim when its pid names no one process", async () => {
		const now = Date.now();
		const everyone: ProcessFacts = { ...SUPERVISOR_LIVES, alive: () => true };
		await claimRosterStart(root, "a#1", now - 10_000, 0);
		await claimRosterStart(root, "b#2", now - 10_000, -1);

		expect(await rosterRoundsRunning(root, everyone, now)).toEqual([]);
	});

	it("leaves a file it can't read until a round would have left its folder, then removes it", async () => {
		const now = Date.now();
		const dir = join(root, STARTS_CLAIMED);
		mkdirSync(dir, { recursive: true });
		const young = join(dir, "young.json");
		const old = join(dir, "old.json");
		const dead = join(dir, "old.json.dead.writing");
		for (const file of [young, old, dead]) writeFileSync(file, '{"at":');
		const longAgo = new Date(now - STARTING_FOR_MS - 1_000);
		utimesSync(old, longAgo, longAgo);
		utimesSync(dead, longAgo, longAgo);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
		expect(claimsLeft()).toEqual(["young.json"]);
	});

	it("is dropped by its round giving its start back, and counts no more", async () => {
		const now = Date.now();
		const claim = await claimRosterStart(root, "a#1", now, SUPERVISOR);

		await claim.drop();

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
		expect(claimsLeft()).toEqual([]);
	});

	it("counts no more once the process that took it is gone", async () => {
		const now = Date.now();
		await claimRosterStart(root, "a#1", now - 10_000, SUPERVISOR + 1);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
		expect(claimsLeft()).toEqual([]);
	});

	it("counts no more once a round with no folder that long after has failed before its reviewers", async () => {
		const now = Date.now();
		await claimRosterStart(root, "a#1", now - STARTING_FOR_MS, SUPERVISOR);

		expect(await rosterRoundsRunning(root, SUPERVISOR_LIVES, now)).toEqual([]);
		expect(claimsLeft()).toEqual([]);
	});
});

describe("what a start waiting on a running round says", () => {
	it("names the round and how many of its reviewers still run", () => {
		expect(runningSaid({ runId: "council-x", reviewersRunning: 3 })).toBe(
			"council-x still runs on this Mac (3 of its reviewers are still running), and a Mac starts one roster round at a time",
		);
		expect(runningSaid({ runId: "council-x", reviewersRunning: 1 })).toContain(
			"1 of its reviewers is still running",
		);
	});

	it("says how long the round has run, so a wedged one shows as one", () => {
		expect(
			runningSaid({
				runId: "council-x",
				reviewersRunning: 2,
				runningMs: 95 * 60_000 + 30_000,
			}),
		).toContain("2 of its reviewers are still running, 95 minutes in");
	});
});

/** A round `minutes` in, two of its reviewers still running. */
function runningFor(minutes: number, runId = "council-x"): RunningRound {
	return { runId, reviewersRunning: 2, runningMs: minutes * 60_000 };
}

/** A free reading of `percent`, counting how often it was asked. */
function reads(percent: number | undefined) {
	const read = {
		asked: 0,
		free: async () => {
			read.asked += 1;
			return percent;
		},
	};
	return read;
}

// 1OGSE7 (ccebba79): a round takes 3 to 4 GB, the work Mac reads 95%
// free, and a line of 70 rounds one at a time ends near 10:05.
describe("whether a Mac starts a round beside those running", () => {
	it("starts with none running, reading no free memory, as the Mac's own bar judges it", async () => {
		const read = reads(10);

		expect(await roundsHeld([], 1, read.free)).toBeUndefined();
		expect(read.asked).toBe(0);
	});

	it("holds at one at a time while one runs, saying so as it always has", async () => {
		const read = reads(95);
		const round = runningFor(30);

		expect(await roundsHeld([round], 1, read.free)).toEqual({
			by: "count",
			said: runningSaid(round),
		});
		expect(read.asked, "a count reached needs no reading").toBe(0);
	});

	it("starts a second at two at once beside one 5 minutes in, with 70% free", async () => {
		expect(
			await roundsHeld([runningFor(5)], 2, reads(70).free),
		).toBeUndefined();
	});

	it("holds a second at two at once while two run, naming both", async () => {
		const held = await roundsHeld(
			[runningFor(10, "council-b"), runningFor(40, "council-a")],
			2,
			reads(95).free,
		);

		expect(held?.by).toBe("count");
		expect(held?.said).toBe(
			"2 roster rounds still run on this Mac (council-b, 10 minutes in; council-a, 40 minutes in), and it starts at most 2 at a time",
		);
	});

	// 26 November: a start beside a round whose reviewers had yet to load
	// read memory they were about to take. 27 November 12:43: a round
	// waited two hours to start on a roomy Mac, since every start beside
	// another waited until it was 3 minutes in, however much was free.
	it("starts a second beside a round only 1 minute in on a roomy Mac, keeping back what its reviewers will take", async () => {
		const read = reads(95);

		expect(await roundsHeld([runningFor(1)], 2, read.free, 9)).toBeUndefined();
		expect(
			read.asked,
			"the reading judges it, less the young round's share",
		).toBe(1);
	});

	it("holds a second beside a round 1 minute in where its share would leave too little free", async () => {
		const held = await roundsHeld([runningFor(1)], 2, reads(68).free, 9);

		expect(held).toEqual({
			by: "young",
			said: "council-x has run 1 minute on this Mac, so its reviewers may not have loaded; this Mac reads 68% free, 59% once 9% is kept back for it, and another round starts beside 1 running only at 60% free or more",
		});
	});

	it("keeps back a share for every round under 3 minutes in, not just the newest", async () => {
		const young = [runningFor(2, "council-c"), runningFor(1, "council-b")];
		const rounds = [...young, runningFor(40, "council-a")];

		expect(await roundsHeld(rounds, 5, reads(78).free, 9)).toBeUndefined();
		const held = await roundsHeld(rounds, 5, reads(77).free, 9);
		expect(held?.by).toBe("young");
		expect(held?.said).toContain(
			"council-c and council-b have run under 3 minutes",
		);
		expect(held?.said).toContain("59% once 18% is kept back for them");
		expect(SETTLED_AFTER_MS).toBe(3 * 60_000);
	});

	it("keeps back no share for a round exactly 3 minutes in, and does a millisecond short", async () => {
		const settled = {
			runId: "council-x",
			reviewersRunning: 2,
			runningMs: SETTLED_AFTER_MS,
		};
		const short = { ...settled, runningMs: SETTLED_AFTER_MS - 1 };

		expect(await roundsHeld([settled], 2, reads(65).free, 9)).toBeUndefined();
		expect((await roundsHeld([short], 2, reads(65).free, 9))?.by).toBe("young");
	});

	it("keeps back no share once each reviewer's process has run a minute, and does a millisecond short", async () => {
		const loaded = {
			...runningFor(1),
			reviewersUpMs: LOADED_AFTER_MS,
		};
		const short = { ...loaded, reviewersUpMs: LOADED_AFTER_MS - 1 };

		expect(await roundsHeld([loaded], 2, reads(65).free, 9)).toBeUndefined();
		expect((await roundsHeld([short], 2, reads(65).free, 9))?.by).toBe("young");
		expect(LOADED_AFTER_MS).toBe(60_000);
	});

	it("keeps back a share for a round whose age is unknown, as young", async () => {
		const held = await roundsHeld(
			[{ runId: "council-x", reviewersRunning: 2 }],
			2,
			reads(65).free,
			9,
		);

		expect(held?.by).toBe("young");
	});

	it("holds a second beside a young round while the free memory can't be read", async () => {
		const held = await roundsHeld([runningFor(1)], 2, reads(undefined).free, 9);

		expect(held?.by).toBe("free");
	});

	it("holds a second with 50% free, under the bar for another", async () => {
		const held = await roundsHeld([runningFor(5)], 2, reads(50).free);

		expect(held).toEqual({
			by: "free",
			said: "this Mac reads 50% free, and another round starts beside 1 running only at 60% free or more",
		});
		expect(LEAST_FREE_FOR_ANOTHER_PERCENT).toBe(60);
	});

	it("starts a second at exactly 60% free", async () => {
		expect(
			await roundsHeld([runningFor(5)], 2, reads(60).free),
		).toBeUndefined();
	});

	it("holds a second while the free memory can't be read", async () => {
		const held = await roundsHeld([runningFor(5)], 2, reads(undefined).free);

		expect(held?.by).toBe("free");
		expect(held?.said).toContain("can't be read");
	});
});

// 1OGSE7 (ccebba79): a round takes 3 to 4 GB.
describe("the share of a Mac's memory a round's reviewers take", () => {
	it("is a round's 4 GiB of the Mac's memory, rounded up", () => {
		expect(ROUND_TAKES_BYTES).toBe(4 * 1024 ** 3);
		expect(roundTakesPercent(48 * 1024 ** 3)).toBe(9);
		expect(roundTakesPercent(16 * 1024 ** 3)).toBe(25);
	});

	it("is the whole of a machine whose memory can't be read, so a young round holds", () => {
		expect(roundTakesPercent(0)).toBe(100);
	});
});
