/**
 * The turns the sweep gives the other providers' ended trees, as World's
 * are: those never judged first, then the least recently judged, read
 * and written beside the sweep's lock.
 */

import {
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import {
	OTHERS_JUDGED,
	othersTurnsAt,
} from "../../../../lib/core/work/sweep-others-turns.ts";
import {
	disposeAll,
	elsewhere,
	exec,
	machineWithUs,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

const folders: string[] = [];

afterEach(() => {
	disposeAll();
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

type Setup = Awaited<ReturnType<typeof setUp>>;

/** A minute, which one judgement spends in these cases. */
const MINUTE = 60_000;

/**
 * Have `setup`'s memory hand its records back by key. A listing comes in
 * the folder's own order, creation order on tmpfs and btrfs and by hash
 * on ext4, so no naming of the files can settle it.
 */
function listedByKey(setup: Setup): void {
	const recall = setup.memory.recall.bind(setup.memory);
	setup.memory.recall = () =>
		[...recall()].sort((one, two) =>
			one.identity.key < two.identity.key ? -1 : 1,
		);
}

/** Other providers' trees under `keys`, each left alone two days. */
function settledTrees(setup: Setup, keys: readonly string[]): string[] {
	return keys.map((key) => {
		const tree = setup.elsewhereTree(key);
		settleFolder(tree);
		return tree;
	});
}

/**
 * Sweeps of `setup`, each with a minute that one judgement through
 * `provider` spends, its clock moving a minute a judgement, the first
 * `failing` asks for the providers failing.
 */
function boundedRuns(
	setup: Setup,
	provider: (held: HeldTree) => Promise<string | undefined>,
	failing = 0,
) {
	let clock = 0;
	let asked = 0;
	const judging: TreeProvider = {
		...elsewhere(undefined),
		whyKept: async (held) => {
			clock += MINUTE;
			return await provider(held);
		},
	};
	const started = Date.now();
	return () =>
		sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machineWithUs,
			busyAmong: async () => new Set(),
			providers: () => {
				asked += 1;
				if (asked <= failing) throw new Error("no providers today");
				return [judging];
			},
			awake: () => clock,
			// Apart by the run, as the turns are told apart by when.
			now: () => started + clock,
			stopsJudgingAt: clock + MINUTE,
		});
}

/** The paths a run judged and kept or took. */
function judgedBy(outcome: {
	kept: readonly { path: string }[];
	taken: readonly { path: string }[];
}): string[] {
	return [...outcome.kept, ...outcome.taken].map((one) => one.path);
}

describe("the other providers' trees, judged in turn", () => {
	it("judges first, in its next run, a tree a bounded run left unjudged behind one it kept", async () => {
		// In the broker's order, each run judged the kept tree at its front
		// again and ran out before the spent one behind it, for good.
		const setup = await setUp();
		listedByKey(setup);
		const [kept, spent] = settledTrees(setup, ["a-kept", "b-spent"]);
		const run = boundedRuns(setup, async (held) =>
			held.path === kept ? "its provider keeps it" : undefined,
		);

		const first = await run();
		const second = await run();

		expect(judgedBy(first), "the first run judged the first listed").toEqual([
			kept,
		]);
		expect(first.othersLeft, "the first run left one").toBe(1);
		expect(
			second.taken.map((one) => one.path),
			"the next run took the tree never judged",
		).toEqual([spent]);
		expect(existsSync(kept ?? ""), "the kept tree stands").toBe(true);
	});

	it("judges next the tree judged longest ago, once every tree has had a turn", async () => {
		const setup = await setUp();
		listedByKey(setup);
		const trees = settledTrees(setup, ["a", "b", "c"]);
		const run = boundedRuns(setup, async () => "its provider keeps it");

		const judged: string[][] = [];
		for (let turn = 0; turn < 4; turn += 1) judged.push(judgedBy(await run()));

		expect(judged, "the turns went round in the order they were taken").toEqual(
			[[trees[0]], [trees[1]], [trees[2]], [trees[0]]],
		);
	});

	it("gives a tree whose judging threw its turn, so the next run judges the one behind it", async () => {
		// Kept at no turn, it went first in every run, and failed each.
		const setup = await setUp();
		listedByKey(setup);
		const [failing, behind] = settledTrees(setup, ["a-failing", "b-behind"]);
		const run = boundedRuns(setup, async () => "its provider keeps it", 1);

		await expect(run(), "the fault went unsaid").rejects.toThrow(
			"no providers today",
		);
		const next = await run();

		expect(
			next.kept.map((one) => one.path),
			"the next run judged the failed tree first again",
		).toEqual([behind]);
		expect(next.kept.map((one) => one.path)).not.toContain(failing);
	});
});

describe("the turns file", () => {
	/** A folder for one case's turns file. */
	function folder(): string {
		const made = realpathSync(mkdtempSync(join(tmpdir(), "others-turns-")));
		folders.push(made);
		return made;
	}

	const trees = [{ path: "/t/a" }, { path: "/t/b" }, { path: "/t/c" }];

	it("orders trees as listed when the file is torn", () => {
		const file = join(folder(), OTHERS_JUDGED);
		writeFileSync(file, '{"/t/a": 5');

		expect(othersTurnsAt(file).inTurn(trees)).toEqual(trees);
	});

	it("orders trees as listed when the file holds something else", () => {
		const file = join(folder(), OTHERS_JUDGED);
		writeFileSync(file, JSON.stringify({ "/t/c": "yesterday" }));

		expect(othersTurnsAt(file).inTurn(trees)).toEqual(trees);
	});

	it("writes only the trees still standing, read back in turn", () => {
		const file = join(folder(), OTHERS_JUDGED);
		const turns = othersTurnsAt(file);
		turns.judged("/t/a", 2);
		turns.judged("/t/b", 1);
		turns.judged("/t/gone", 3);

		turns.save(["/t/a", "/t/b", "/t/c"]);

		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			"/t/a": 2,
			"/t/b": 1,
		});
		expect(
			othersTurnsAt(file)
				.inTurn(trees)
				.map((one) => one.path),
		).toEqual(["/t/c", "/t/b", "/t/a"]);
	});

	it("loses only the order when its folder is gone", () => {
		const file = join(folder(), "gone", OTHERS_JUDGED);
		const turns = othersTurnsAt(file);
		turns.judged("/t/a", 1);

		expect(() => turns.save(["/t/a"])).not.toThrow();
		expect(existsSync(file), "no turns file was written").toBe(false);
	});
});
