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

import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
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

/** What a worktree's status reads off disk here, in bytes. */
const STATUS_READS = 3 * 1024 * 1024;

/** What a take of another provider's tree reads off disk here, in bytes. */
const TAKE_READS = 5 * 1024 * 1024;

/** What asking which trees a process stands in reads here, in bytes. */
const STANDING_READS = 7 * 1024 * 1024;

/** What a run that failed had counted, as it is told to whoever asked. */
type Reached = Parameters<
	NonNullable<Parameters<typeof sweepEndedTrees>[0]["failedWith"]>
>[0];

/**
 * Three ended worktrees, each changed so every run keeps it and each
 * status a minute long, beside three spent trees of another provider
 * whose every take is a minute long too, and a sweep of them given two
 * minutes, one of them the other providers' share where `share` says so.
 * Each run may be given what its first status, its first take and its
 * every ask of the holders do beside, and a moment already over.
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
	// What the machine says the run has read off disk so far.
	let read = 0;
	const led = join(dirname(setup.lockPath), SHARE_LED);
	const run = async (
		during: {
			/** As the first worktree's status is asked. */
			firstStatus?: () => void;
			/** As the first spent tree is taken. */
			firstTake?: () => void;
			/** As the holders are asked, each time; they then let one go. */
			holdersAsked?: () => void;
			/** Whether its moment is over as it begins. */
			over?: boolean;
			/**
			 * Whether the machine says what the run has read off disk, or
			 * what it says in place of the fixture's own count.
			 */
			counted?: boolean | (() => number | undefined);
			/** How long it may judge, where not two minutes. */
			moment?: number;
			/** As the trees a process stands in are asked, a second long. */
			standingAsked?: () => void;
			/** Told what a run that failed had counted. */
			failedWith?: (reached: Reached) => void;
		} = {},
	) => {
		const began = clock;
		const asked: string[] = [];
		let takes = 0;
		const slow: Exec = async (command, args) => {
			const answer = await exec(command, args);
			const tree = args[args.indexOf("-C") + 1] ?? "";
			if (
				command === "git" &&
				args.includes("status") &&
				ended.includes(tree)
			) {
				if (asked.length === 0) during.firstStatus?.();
				asked.push(tree);
				clock += MINUTE;
				read += STATUS_READS;
			}
			return answer;
		};
		const { holdersAsked } = during;
		const outcome = await sweepEndedTrees({
			exec: slow,
			memory: setup.memory,
			claims:
				holdersAsked === undefined
					? []
					: async () => {
							holdersAsked();
							// One let go, so they are asked again before the idle phase.
							return { held: [], untilSpent: [], idleMayTake: ["/t/none"] };
						},
			lockPath: setup.lockPath,
			// A take holds the tree as this process meanwhile.
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => [
				elsewhere(undefined, async (held) => {
					if (takes++ === 0) during.firstTake?.();
					clock += MINUTE;
					read += TAKE_READS;
					rmSync(held.path, { recursive: true, force: true });
				}),
			],
			awake: () => clock,
			...(during.counted === undefined || during.counted === false
				? {}
				: {
						readBytes: during.counted === true ? () => read : during.counted,
					}),
			...(during.standingAsked === undefined
				? {}
				: {
						standingIn: async () => {
							read += STANDING_READS;
							clock += 1000;
							during.standingAsked?.();
							return [];
						},
					}),
			...(during.failedWith === undefined
				? {}
				: { failedWith: during.failedWith }),
			stopsJudgingAt: during.over
				? began
				: began + (during.moment ?? 2 * MINUTE),
			asksWithinMs: 2 * MINUTE,
			...(share === "none" ? {} : { othersFirstWithinMs: share }),
		});
		return { outcome, asked, took: outcome.taken.map((one) => one.path) };
	};
	/** Another sweep's lock where this one's stood, as after a long sleep. */
	const lockTaken = () => {
		renameSync(setup.lockPath, `${setup.lockPath}.aside`);
		writeFileSync(setup.lockPath, "1");
	};
	/** Have every listing of the records take a second, and say the time. */
	const slowListing = () => {
		const recall = setup.memory.recall.bind(setup.memory);
		setup.memory.recall = () => {
			clock += 1000;
			return recall();
		};
		return () => clock;
	};
	return { run, ended, spent, led, lockTaken, slowListing };
}

/** What `file` says led, or nothing where it isn't there. */
function ledIn(file: string): unknown {
	return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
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

	it("has written who led by its first share's first tree, whichever share that is", async () => {
		// A run killed or failing in its first share still gives the next
		// run the other: written as the run ends, it would not.
		const { run, led } = await bothShares();
		const seen: unknown[] = [];

		await run({ firstStatus: () => seen.push(ledIn(led)) });
		await run({ firstTake: () => seen.push(ledIn(led)) });

		expect(seen, "what the file said as each first share began").toEqual([
			{ led: "ended" },
			{ led: "others" },
		]);
	});

	it("leaves the file to the sweep that holds the lock", async () => {
		const { run, led, lockTaken } = await bothShares();

		const { outcome } = await run({ holdersAsked: lockTaken });

		expect(outcome.ledBy, "who led").toBe("ended");
		expect(ledIn(led), "what it wrote under another sweep's lock").toBe(
			undefined,
		);
	});

	it("walks no ended worktree once another sweep took its lock in the share that led", async () => {
		// The lock's one promise is that two sweeps never judge the same
		// trees at once, and the walk asks nothing of the lock itself.
		const { run, lockTaken } = await bothShares();
		await run();

		const second = await run({ firstTake: lockTaken });

		expect(second.outcome.ledBy, "who led").toBe("others");
		expect(second.outcome.lockLost, "the lost lock said").toBe(true);
		expect(second.asked, "the worktrees asked their status").toEqual([]);
		expect(second.outcome.endedLeft, "the worktrees left").toBe(3);
	});

	it("gives the same share the lead again after a run whose moment was over before either", async () => {
		// Its leader judged nothing, so a turn spent on it would give the
		// other share two runs running.
		const { run, led } = await bothShares();
		await run();

		const over = await run({ over: true });
		const after = ledIn(led);
		const next = await run();

		expect(over.outcome.ledBy, "who led the run that was over").toBe("others");
		expect(over.took, "what it took").toEqual([]);
		expect(after, "what the file says after it").toEqual({
			led: "ended",
		});
		expect(next.outcome.ledBy, "who led the run after").toBe("others");
	});

	it("says its turn went unwritten, and goes on, where the file can't be written", async () => {
		// The file as it stood names the same leader to every run after,
		// so a line must say the shares have stopped taking turns.
		const { run, led, spent } = await bothShares();
		await run();
		mkdirSync(`${led}.writing`);

		const second = await run();
		const third = await run();

		expect(second.took, "the run still judged").toEqual([spent[0]]);
		expect(second.outcome.ledUnwritten, "why it went unwritten").toEqual(
			expect.any(String),
		);
		expect(third.outcome.ledBy, "who led the run after").toBe("others");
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
			readied: 0,
			ended: MINUTE,
			branches: 0,
			heldAgain: 0,
		});
	});

	it("says what each step and each share read off disk, where the machine keeps count", async () => {
		// On 11 December a run at home read 4085 MB in no step it named:
		// its line timed the steps, and counted reads only around git.
		const { run } = await bothShares();
		await run();

		const { outcome } = await run({ counted: true });

		expect(outcome.readBytes, "what each read").toEqual({
			before: 0,
			held: 0,
			listed: 0,
			orphans: 0,
			stopped: 0,
			readied: 0,
			othersFirst: TAKE_READS,
			ended: STATUS_READS,
			branches: 0,
			heldAgain: 0,
			idle: 0,
			afterIdle: 0,
			roots: 0,
		});
		expect(outcome.afterIdleMs, "the pass after the idle phase").toBe(0);
	});

	it("says what the pass after the idle phase read, and the idle roots apart from it", async () => {
		// The stretch that run's line was silent on: 49.8 s and most of
		// what it read, in two pieces of work no figure told apart.
		const { run } = await bothShares();
		await run();

		const { outcome } = await run({
			counted: true,
			moment: 5 * MINUTE,
			standingAsked: () => {},
		});

		// The share took one of the three; the pass takes the two it left.
		expect(outcome.readBytes?.afterIdle, "the pass over the others").toBe(
			2 * TAKE_READS,
		);
		expect(outcome.readBytes?.roots, "the idle roots").toBe(STANDING_READS);
		expect(outcome.afterIdleMs, "the pass's own time").toBe(2 * MINUTE);
		expect(outcome.rootsMs, "the roots' own time").toBe(1000);
		const said = Object.values(outcome.readBytes ?? {});
		expect(
			said.reduce((sum, bytes) => sum + bytes, 0),
			"its figures add up to all it read",
			// Who stands where is asked as it begins and again for the roots.
		).toBe(3 * TAKE_READS + 2 * STATUS_READS + 2 * STANDING_READS);
	});

	it("tells whoever asked what a run that fails had read, the stretch it failed in apart", async () => {
		// The outcome dies with the throw, and the runs that fail are the
		// ones whose reads are asked after.
		const { run } = await bothShares();
		await run();
		const reached: Reached[] = [];
		let asks = 0;

		const failing = run({
			counted: true,
			// Asked as the run begins, and again for the idle roots.
			standingAsked: () => {
				if (asks++ > 0) throw new Error("the processes can't be listed");
			},
			failedWith: (one) => reached.push(one),
		});

		await expect(failing).rejects.toThrow("the processes can't be listed");
		expect(reached, "told once").toHaveLength(1);
		expect(reached[0]?.readBytes).toMatchObject({
			othersFirst: TAKE_READS,
			ended: STATUS_READS,
			faulted: STANDING_READS,
		});
		expect(reached[0]?.stepsMs?.ended, "and its steps' times").toBe(MINUTE);
	});

	it("runs as ever where the count of its reads can't be read", async () => {
		const { run } = await bothShares();

		const { outcome, asked } = await run({
			counted: () => {
				throw new Error("io.stat can't be read");
			},
		});

		expect(asked, "the worktrees judged as ever").toHaveLength(2);
		expect(outcome.readBytes, "and no read said").toBeUndefined();
	});

	it("says nothing of reads where the machine is asked and keeps no count", async () => {
		const { run } = await bothShares();

		const { outcome } = await run({ counted: () => undefined });

		expect(outcome.readBytes, "what each read").toBeUndefined();
	});

	it("says nothing of reads where the machine keeps no count", async () => {
		const { run } = await bothShares();

		const { outcome } = await run();

		expect(outcome.readBytes, "what each read").toBeUndefined();
		expect(outcome.afterIdleMs, "the pass after the idle phase").toBe(0);
	});

	it.each([
		["the ended worktrees", 0],
		["the other providers' trees", 1],
	])(
		"has its steps and the share add up to what it spent reaching the idle phase where %s led",
		async (_, runsBefore) => {
			// A run on a loaded disk says where its moment went only if no
			// stretch of it falls between two figures.
			const { run, slowListing } = await bothShares();
			for (let ran = 0; ran < runsBefore; ran++) await run();
			const clock = slowListing();
			const began = clock();
			const asks: number[] = [];

			const { outcome } = await run({
				holdersAsked: () => {
					asks.push(clock());
				},
			});

			const steps = outcome.stepsMs ?? {};
			const said =
				Object.values(steps).reduce((sum, ms) => sum + ms, 0) +
				(outcome.othersFirstMs ?? 0);
			expect(asks, "the holders asked as it began and again").toHaveLength(2);
			expect(said, "what its figures add up to").toBe((asks[1] ?? 0) - began);
			expect(steps.readied, "listing what the shares judge").toBeGreaterThan(0);
		},
	);
});
