/**
 * Taking back the snapshots another provider cut, as World's are, from
 * the live sessions that pinned them and left them unasked for a day.
 * Until 5 December only a session's end let one go, and one session on
 * a Mac held 2,100 of them with the disk 96% full.
 */

import { existsSync, rmSync, utimesSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import { TreeGoing } from "../../../../lib/core/work/memory.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	ENDED,
	elsewhere,
	exec,
	machineWithUs,
	RUNNING,
	setUp,
} from "../support/sweep-live.ts";

afterEach(() => {
	disposeAll();
});

type Setup = Awaited<ReturnType<typeof setUp>>;

/** The commit the snapshots here say they were cut at. */
const COMMIT = "a".repeat(40);
/** The key of a snapshot named `name`, as a provider files one. */
const keyOf = (name: string): string => `snapshot-world-${name}-${COMMIT}`;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The record file of the tree filed under `key`. */
const recordOf = (setup: Setup, key: string): string =>
	join(dirname(setup.lockPath), "cut", `${key}.json`);

/** Date the record under `key` as last asked for `ago` back. */
function askedAgo(setup: Setup, key: string, ago: number): void {
	const then = new Date(Date.now() - ago);
	utimesSync(recordOf(setup, key), then, then);
}

/**
 * A snapshot another provider cut that a session still running holds,
 * last asked for `ago` back, two days by default. Its folder is put ten
 * days back, so its record alone dates its last use.
 */
function heldSnapshot(setup: Setup, name: string, ago = 2 * DAY_MS): string {
	const key = keyOf(name);
	const path = setup.elsewhereTree(key, { shareable: true, owners: [RUNNING] });
	const held = setup.memory.recall().find((one) => one.path === path);
	if (held === undefined) throw new Error("no record of the snapshot");
	setup.memory.remember({ ...held, sessions: ["its-session"] });
	const long = new Date(Date.now() - 10 * DAY_MS);
	for (const one of [join(path, "src", "file"), join(path, "src"), path]) {
		utimesSync(one, long, long);
	}
	askedAgo(setup, key, ago);
	return path;
}

/**
 * A sweep of `setup` with `provider` loaded, or none where it is null,
 * and whatever else it is told.
 */
const sweep = (
	setup: Setup,
	provider: TreeProvider | null = elsewhere(undefined),
	more: Partial<SweepDeps> = {},
) =>
	sweepEndedTrees({
		exec,
		memory: setup.memory,
		claims: [],
		lockPath: setup.lockPath,
		facts: machineWithUs,
		busyAmong: async () => new Set(),
		providers: () => (provider === null ? [] : [provider]),
		...more,
	});

describe("a provider's snapshot a live session holds", () => {
	it("goes through its provider once nobody has asked for it in a day, saying whose it was", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "old");

		const outcome = await sweep(setup);

		expect(outcome.taken).toEqual([
			{
				path,
				sessions: ["its-session"],
				commit: COMMIT,
				why: "unasked for 48 h while its session stayed open",
			},
		]);
		expect(existsSync(path), "its folder is gone").toBe(false);
		expect(setup.memory.recall(), "its record is gone").toEqual([]);
	});

	it("goes an hour past the day, and stays an hour short of it", async () => {
		const setup = await setUp();
		const past = heldSnapshot(setup, "past", DAY_MS + HOUR_MS);
		const short = heldSnapshot(setup, "short", DAY_MS - HOUR_MS);

		const outcome = await sweep(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([past]);
		expect(outcome.idleUnjudged, "the phase ran whole").toBeUndefined();
		expect(existsSync(short), "the one asked for within the day stands").toBe(
			true,
		);
	});

	it("stays while a reader sent to it by path, or its folder changing, dates a use within the day", async () => {
		const setup = await setUp();
		const read = heldSnapshot(setup, "read");
		const record = setup.memory.recall().find((one) => one.path === read);
		if (record === undefined) throw new Error("no record of the snapshot");
		setup.memory.remember({ ...record, usedAt: Date.now() - HOUR_MS });
		askedAgo(setup, keyOf("read"), 2 * DAY_MS);
		const changed = heldSnapshot(setup, "changed");
		const now = new Date();
		utimesSync(changed, now, now);

		const outcome = await sweep(setup);

		expect(outcome.taken).toEqual([]);
		expect(outcome.idleUnjudged, "the phase ran whole").toBeUndefined();
		expect(existsSync(read) && existsSync(changed), "both stand").toBe(true);
	});

	// Its session lives, so nothing tells its provider that it ended,
	// at its judging or as it is taken, in a run that would say so of
	// an ended tree: one that paces its removals, whose node's whole
	// word says the snapshot's record free.
	it("is judged and taken by its provider told nothing of its sessions having ended", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "held");
		const told: (boolean | undefined)[] = [];
		const provider: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async (_, options) => {
				told.push(options?.ended);
				return undefined;
			},
			release: async (held, options) => {
				told.push(options?.ended);
				rmSync(held.path, { recursive: true, force: true });
			},
		};

		const outcome = await sweep(setup, provider, {
			betweenIdleTakes: async () => {},
			nodeStands: async () => ({
				stands: new Map([["its-session", "ended" as const]]),
				whole: [
					[
						{
							claim: "a-record.json",
							tree: path,
							is: "free",
							sessions: new Map([
								[
									"its-session",
									{ is: "ended", by: ["own", "seen", "leaving"] },
								],
							]),
						},
					],
				],
			}),
		});

		expect(outcome.taken, "it went").toHaveLength(1);
		expect(told, "at its judging and at its release").toEqual([
			undefined,
			undefined,
		]);
	});

	it("stays when its provider keeps it, saying why, and is passed over unasked while nothing uses it", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "kept");
		let asked = 0;
		const keeping: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async () => {
				asked += 1;
				return "it holds uncommitted changes";
			},
		};

		const first = await sweep(setup, keeping);
		const second = await sweep(setup, keeping);

		expect(first.taken).toEqual([]);
		expect(first.kept).toContainEqual({
			path,
			why: "it holds uncommitted changes",
		});
		expect(second.idleProvidedStood, "passed over the second time").toBe(1);
		expect(asked, "its provider was asked once").toBe(1);
		expect(existsSync(path), "it stands").toBe(true);
	});

	it("stays when its provider can't judge it, saying so, and is asked again next run", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "unjudged");
		let asked = 0;
		const failing: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async () => {
				asked += 1;
				throw new Error("git timed out");
			},
		};

		const first = await sweep(setup, failing);
		await sweep(setup, failing);

		expect(first.kept).toContainEqual({
			path,
			why: "its provider couldn't judge it: git timed out",
		});
		expect(asked, "asked each run").toBe(2);
		expect(existsSync(path), "it stands").toBe(true);
	});

	it("stays when its provider can't say what it keeps, or isn't loaded", async () => {
		const { whyKept: _, ...silent } = elsewhere(undefined);
		for (const [how, provider] of Object.entries({
			"it can't say": silent,
			"it isn't loaded": null,
		})) {
			const setup = await setUp();
			const path = heldSnapshot(setup, "kept");

			const outcome = await sweep(setup, provider);

			expect(outcome.taken, how).toEqual([]);
			expect(outcome.idleUnjudged, how).toBeUndefined();
			expect(existsSync(path), how).toBe(true);
		}
	});

	it("stays while a process works in it, or a quest claims it", async () => {
		const busy = await setUp();
		const worked = heldSnapshot(busy, "worked");
		const claimed = await setUp();
		const wanted = heldSnapshot(claimed, "wanted");

		const first = await sweep(busy, elsewhere(undefined), {
			busyAmong: async () => new Set([worked]),
		});
		const second = await sweep(claimed, elsewhere(undefined), {
			claims: [wanted],
		});

		expect(first.taken, "taken from under a process").toEqual([]);
		expect(second.taken, "taken from a quest").toEqual([]);
		expect(
			[first.idleUnjudged, second.idleUnjudged],
			"each phase ran whole",
		).toEqual([undefined, undefined]);
		expect(existsSync(worked) && existsSync(wanted), "both stand").toBe(true);
	});

	it("stays for a process that comes to work in it after the sweep chose it", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "entered");
		let readings = 0;

		const outcome = await sweep(setup, elsewhere(undefined), {
			// Nobody at the choosing; somebody by the look before the mark.
			busyAmong: async () => {
				readings += 1;
				return readings === 1 ? new Set<string>() : new Set([path]);
			},
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toContainEqual({
			path,
			why: "a process works in it",
		});
		expect(
			setup.memory.recall()[0]?.going,
			"its record carries no mark",
		).toBeUndefined();
	});

	it("stays when it isn't a snapshot pinned at a commit, which can't be cut again as it was", async () => {
		const setup = await setUp();
		const path = setup.elsewhereTree("worktree-world-a-branch", {
			owners: [RUNNING],
		});
		const long = new Date(Date.now() - 10 * DAY_MS);
		utimesSync(path, long, long);
		askedAgo(setup, "worktree-world-a-branch", 2 * DAY_MS);

		const outcome = await sweep(setup);

		expect(outcome.taken).toEqual([]);
		expect(outcome.idleUnjudged, "the phase ran whole").toBeUndefined();
		expect(existsSync(path), "it stands").toBe(true);
	});

	it("stays for a session that asks for it while the sweep judges it", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "wanted-again");
		const provider: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async (held: HeldTree) => {
				// Asked for as its provider says it may go.
				await setup.memory.rememberHeldByUs(held, machineWithUs);
				return undefined;
			},
		};

		const outcome = await sweep(setup, provider);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.map((one) => one.path)).toEqual([path]);
		expect(existsSync(path), "it stands").toBe(true);
		expect(
			setup.memory.recall()[0]?.going,
			"its record carries no mark",
		).toBeUndefined();
	});

	// World files one tree under two keys, and each record dates its own
	// asks.
	it("is dated by every record of its folder, so one a twin was asked for within the day stays unmarked", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "twinned");
		const [first] = setup.memory.recall();
		if (first === undefined) throw new Error("no record of the snapshot");
		// Its twin's own session has ended; only its ask is recent.
		setup.memory.remember({
			...first,
			identity: { key: "world-twin", shareable: true },
			owners: [ENDED],
		});
		let asked = 0;
		const counting: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async () => {
				asked += 1;
				return undefined;
			},
		};

		const recent = await sweep(setup, counting);
		askedAgo(setup, "world-twin", 3 * DAY_MS);
		const old = await sweep(setup, counting);

		expect(recent.taken, "taken while its twin was asked for").toEqual([]);
		expect(recent.kept, "no attempt was made on it").toEqual([]);
		expect(asked, "its provider was asked only once both were old").toBe(1);
		expect(old.taken.map((one) => one.path)).toEqual([path]);
		expect(setup.memory.recall(), "both records are gone").toEqual([]);
	});

	it("is refused when its provider fails to remove it, its record left saying a removal stopped, and the run takes no more", async () => {
		const setup = await setUp();
		const older = heldSnapshot(setup, "stuck", 3 * DAY_MS);
		const newer = heldSnapshot(setup, "behind");

		const outcome = await sweep(
			setup,
			elsewhere(undefined, async () => {
				throw new Error("its removal failed");
			}),
		);

		expect(outcome.taken).toEqual([]);
		expect(outcome.refused.map((one) => one.path)).toEqual([older]);
		expect(existsSync(older) && existsSync(newer), "both stand").toBe(true);
		const records = new Map(
			setup.memory.recall().map((one) => [one.path, one]),
		);
		// Stopped: marked, with no sweep's lock to say it is still going, so
		// whoever asks for it next finishes the removal and cuts it afresh.
		expect(records.get(older)?.going, "a stopped removal's mark").toEqual(
			expect.not.objectContaining({ lock: expect.anything() }),
		);
		expect(
			records.get(older)?.going,
			"the first is marked",
		).not.toBeUndefined();
		expect(records.get(newer)?.going, "the one behind it").toBeUndefined();
	});

	it("is kept, its record naming its session again, when its provider fails saying the tree stands, and the run takes no more", async () => {
		const setup = await setUp();
		const older = heldSnapshot(setup, "stuck", 3 * DAY_MS);
		heldSnapshot(setup, "behind");
		const byPath = (records: ReturnType<typeof setup.memory.recall>) =>
			[...records].sort((one, two) => (one.path < two.path ? -1 : 1));
		const before = byPath(setup.memory.recall());
		let asked = 0;

		const outcome = await sweep(
			setup,
			elsewhere(undefined, async () => {
				asked += 1;
				throw Object.assign(new Error("it stands"), { treeStands: true });
			}),
		);

		expect(outcome.refused).toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: older,
			why: "its release left it standing: it stands",
		});
		expect(asked, "the releases asked").toBe(1);
		expect(
			byPath(setup.memory.recall()),
			"the records, as before the mark",
		).toEqual(before);
	});

	it("refuses its own session while it is being removed, as any other", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "going");
		let refusal: unknown;
		const provider = elsewhere(undefined, async (held) => {
			// Its holder lists its trees as the removal runs.
			refusal = await setup.memory
				.rememberHeldByUs(held, machineWithUs)
				.catch((error: unknown) => error);
		});

		const outcome = await sweep(setup, provider);

		expect(refusal, "the holder's ask").toBeInstanceOf(TreeGoing);
		expect(outcome.taken.map((one) => one.path)).toEqual([path]);
	});

	it("takes no more than its share a run, least recently asked for first, and says how many it left", async () => {
		const setup = await setUp();
		heldSnapshot(setup, "a", 3 * DAY_MS);
		heldSnapshot(setup, "b", 2 * DAY_MS);
		// Made last and asked for longest ago, so the order made can't
		// stand in for the order asked.
		const oldest = heldSnapshot(setup, "c", 5 * DAY_MS);

		const outcome = await sweep(setup, elsewhere(undefined), { idleTakes: 1 });

		expect(outcome.taken.map((one) => one.path)).toEqual([oldest]);
		expect(outcome.idleProvidedLeft).toBe(2);
	});
});
