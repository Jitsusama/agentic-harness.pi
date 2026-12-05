/**
 * Taking back the snapshots another provider cut, as World's are, from
 * the live sessions that pinned them and left them unasked for a day.
 * Until 5 December only a session's end let one go, and one session on
 * a Mac held 2,100 of them with the disk 96% full.
 */

import { existsSync, utimesSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import {
	type SweepDeps,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	machineWithUs,
	RUNNING,
	settleFolder,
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
/** Two days, past the day a snapshot may go unasked for. */
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * A snapshot another provider cut that a session still running holds,
 * its folder and its record's last ask two days back, or its ask now.
 */
function heldSnapshot(setup: Setup, name: string, asked = "long ago"): string {
	const key = keyOf(name);
	const path = setup.elsewhereTree(key, { shareable: true, owners: [RUNNING] });
	const held = setup.memory.recall().find((one) => one.path === path);
	if (held === undefined) throw new Error("no record of the snapshot");
	setup.memory.remember({ ...held, sessions: ["its-session"] });
	settleFolder(path);
	if (asked === "long ago") {
		const then = new Date(Date.now() - TWO_DAYS_MS);
		utimesSync(recordOf(setup, key), then, then);
	}
	return path;
}

/** The record file of the tree filed under `key`. */
const recordOf = (setup: Setup, key: string): string =>
	join(dirname(setup.lockPath), "cut", `${key}.json`);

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

	it("stays while asked for within the day", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "asked", "now");

		const outcome = await sweep(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(path), "it stands").toBe(true);
	});

	it("stays when its provider keeps it, can't say, or isn't loaded", async () => {
		const { whyKept: _, ...silent } = elsewhere(undefined);
		for (const [how, provider] of Object.entries({
			"it keeps it": elsewhere("it holds uncommitted changes"),
			"it can't say": silent,
			"it isn't loaded": null,
		})) {
			const setup = await setUp();
			const path = heldSnapshot(setup, "kept");

			const outcome = await sweep(setup, provider);

			expect(outcome.taken, how).toEqual([]);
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
		expect(existsSync(worked) && existsSync(wanted), "both stand").toBe(true);
	});

	it("stays when it isn't a snapshot pinned at a commit, which can't be cut again as it was", async () => {
		const setup = await setUp();
		const path = setup.elsewhereTree("worktree-world-a-branch", {
			owners: [RUNNING],
		});
		settleFolder(path);
		const then = new Date(Date.now() - TWO_DAYS_MS);
		utimesSync(recordOf(setup, "worktree-world-a-branch"), then, then);

		const outcome = await sweep(setup);

		expect(outcome.taken).toEqual([]);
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
		expect(outcome.kept).toContainEqual({
			path,
			why: "a session asked for it, or began removing it, since the sweep looked",
		});
		expect(existsSync(path), "it stands").toBe(true);
		expect(
			setup.memory.recall()[0]?.going,
			"its record carries no mark",
		).toBeUndefined();
	});

	it("is refused, its record saying a removal stopped, when its provider fails to remove it", async () => {
		const setup = await setUp();
		const path = heldSnapshot(setup, "stuck");

		const outcome = await sweep(
			setup,
			elsewhere(undefined, async () => {
				throw new Error("its removal failed");
			}),
		);

		expect(outcome.taken).toEqual([]);
		expect(outcome.refused.map((one) => one.path)).toEqual([path]);
		expect(existsSync(path), "it stands").toBe(true);
	});

	it("takes no more than its share a run, oldest first, and says how many it left", async () => {
		const setup = await setUp();
		const paths = ["a", "b", "c"].map((name) => heldSnapshot(setup, name));
		const [oldest] = paths;
		const longer = new Date(Date.now() - 2 * TWO_DAYS_MS);
		utimesSync(recordOf(setup, keyOf("a")), longer, longer);

		const outcome = await sweep(setup, elsewhere(undefined), { idleTakes: 1 });

		expect(outcome.taken.map((one) => one.path)).toEqual([oldest]);
		expect(outcome.idleProvidedLeft).toBe(2);
	});
});
