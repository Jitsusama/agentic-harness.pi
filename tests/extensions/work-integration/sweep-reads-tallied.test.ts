/**
 * A sweep asked to tally its reads tells its runner where they went,
 * by step, after the line of what it did or of why it failed; one not
 * asked says nothing more than it did.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sweepAndLog } from "../../../extensions/work-integration/sweep.ts";
import { readsAsked } from "../../../extensions/work-integration/sweep-call.ts";
import type { Exec } from "../../../lib/core/exec/index.ts";

const stand = vi.hoisted(() => ({
	fails: undefined as string | undefined,
	/** Whether each run was handed a reader of what it has read. */
	handed: [] as boolean[],
}));

/** The megabyte, in bytes. */
const MB = 1024 * 1024;

// As the library's sweep does: it asks git through the exec it is given,
// and a tree's status through the one given for statuses.
vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: {
		exec: Exec;
		statusExec: Exec;
		readBytes?: () => number | undefined;
		failedWith?: (reached: object) => void;
	}) => {
		stand.handed.push(typeof deps.readBytes === "function");
		await deps.exec("git", ["-C", tmpdir(), "rev-parse", "--git-dir"]);
		await deps.exec("git", ["-C", tmpdir(), "rev-parse", "--git-dir"]);
		await deps.statusExec("git", [
			"-C",
			tmpdir(),
			"--no-optional-locks",
			"status",
			"--porcelain",
		]);
		if (stand.fails !== undefined) {
			deps.failedWith?.({
				readBytes: { ended: 3 * MB, faulted: 2 * MB },
				stepsMs: { ended: 900 },
			});
			throw new Error(stand.fails);
		}
		return { taken: [], refused: [], kept: [], dropped: [], branches: [] };
	},
}));

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-reads-tallied-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
});
afterEach(() => {
	stand.fails = undefined;
	stand.handed = [];
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** What a runner is told of one sweep, tallied or not. */
async function toldOf(readsTallied: boolean): Promise<string[]> {
	const told: string[] = [];
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
		told: (why) => told.push(why),
		...(readsTallied ? { readsTallied } : {}),
	});
	return told;
}

it("tells a runner that asked where the sweep's reads went, by step, after what it did", async () => {
	const told = await toldOf(true);

	expect(told).toHaveLength(2);
	expect(told[0]).toMatch(/^ran in \d+ s: took 0 trees, kept 0/);
	expect(told[1]).toMatch(/^its reads by step: git /);
	expect(told[1]).toMatch(/git rev-parse 2 calls \d+\.\d s/);
	expect(told[1], "a tree's status, asked by its own exec").toMatch(
		/git status 1 call \d+\.\d s/,
	);
});

it("tells where the reads of a sweep that failed went, after why it failed", async () => {
	stand.fails = "the records can't be read";

	const told = await toldOf(true);

	expect(told).toHaveLength(2);
	expect(told[0]).toBe("failed: the records can't be read");
	expect(told[1]).toMatch(/^its reads by step: git /);
});

it("hands the sweep a reader of what it has read only where its reads are tallied", async () => {
	await toldOf(true);
	await toldOf(false);

	expect(stand.handed, "the timer's run, then one by hand").toEqual([
		true,
		false,
	]);
});

// One machine's nightly unit starts the runner as a run by hand, to
// take a backlog, and its line said nothing of its reads for a night.
it("tallies a run by hand's reads where its cgroup is its own", () => {
	const byHand = { PI_SWEEP_BY_HAND: "1" };

	const alone = () => true;

	expect(
		readsAsked({}, { alone: () => false }),
		"the timer's run, as before",
	).toEqual({ readsTallied: true });
	expect(
		readsAsked(byHand, { alone }),
		"by hand, in a unit of its own, asked again at its end",
	).toEqual({ readsTallied: true, readsStillOwn: alone });
	expect(
		readsAsked(byHand, { alone: () => false }),
		"by hand, in its starter's cgroup",
	).toEqual({ readsTallied: false });
});

// The night this was written for said nothing of its reads and nothing
// of why: a run that withholds the count says so, once.
it("says why a run by hand counts no reads, and only such a run", () => {
	const byHand = { PI_SWEEP_BY_HAND: "1" };
	const told: string[] = [];
	const hears = { told: (why: string) => told.push(why) };

	readsAsked({}, { alone: () => false, ...hears });
	readsAsked(byHand, { alone: () => true, ...hears });
	expect(told, "the timer's run, and one in a unit of its own").toEqual([]);
	readsAsked(byHand, { alone: () => false, ...hears });

	expect(told).toEqual([
		"counts no reads by step: its cgroup holds other programs or cgroups, whose reads would be laid on its steps; a unit of its own gives the count",
	]);
});

it("says after its reads that its cgroup stopped being its own", async () => {
	const told: string[] = [];
	const asked: string[] = [];
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
		told: (why) => told.push(why),
		readsTallied: true,
		readsStillOwn: () => {
			asked.push(`after ${told.length} lines`);
			return false;
		},
	});

	expect(asked, "asked once, after the reads were said").toEqual([
		"after 2 lines",
	]);
	expect(told).toHaveLength(3);
	expect(told[2]).toBe(
		"its cgroup held more than this run by its end, so the reads above may count another program's",
	);
});

it("says nothing more of a cgroup still its own, or of reads not tallied", async () => {
	const told: string[] = [];
	let asked = 0;
	const still = (own: boolean) => () => {
		asked += 1;
		return own;
	};
	const asks = {
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
		told: (why: string) => told.push(why),
	};

	await sweepAndLog({
		...asks,
		readsTallied: true,
		readsStillOwn: still(true),
	});
	await sweepAndLog({ ...asks, readsStillOwn: still(false) });

	expect(told.filter((line) => line.includes("cgroup"))).toEqual([]);
	expect(asked, "asked only where reads were tallied").toBe(1);
});

it("writes on a failed sweep's line what it had read by step and share", async () => {
	stand.fails = "the records can't be read";

	await toldOf(true);

	const log = join(
		root,
		"state",
		"pi",
		"agentic-harness.pi",
		"work",
		"sweep.log",
	);
	const line = JSON.parse(readFileSync(log, "utf8").trim()) as {
		failed: unknown;
		readMb: unknown;
		stepsMs: unknown;
	};
	expect(line.failed).toBe("the records can't be read");
	expect(line.readMb, "megabytes by step and share").toEqual({
		ended: 3,
		faulted: 2,
	});
	expect(line.stepsMs, "the steps' times").toEqual({ ended: 900 });
});

it("tells a runner that didn't ask nothing of its reads", async () => {
	const told = await toldOf(false);

	expect(told).toHaveLength(1);
	expect(told[0]).toMatch(/^ran in \d+ s: took 0 trees, kept 0/);
});
