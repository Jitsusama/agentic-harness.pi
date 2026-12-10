/**
 * A sweep asked to tally its reads tells its runner where they went,
 * by step, after the line of what it did; one not asked says nothing
 * more than it did.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sweepAndLog } from "../../../extensions/work-integration/sweep.ts";
import type { Exec } from "../../../lib/core/exec/index.ts";

// As the library's sweep does: it asks git through the exec it is given.
vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: { exec: Exec; statusExec: Exec }) => {
		await deps.exec("git", ["-C", tmpdir(), "rev-parse", "--git-dir"]);
		await deps.exec("git", ["-C", tmpdir(), "rev-parse", "--git-dir"]);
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
	expect(told[1]).toMatch(
		/^its reads by step: git rev-parse 2 calls \d+\.\d s/,
	);
});

it("tells a runner that didn't ask nothing of its reads", async () => {
	const told = await toldOf(false);

	expect(told).toHaveLength(1);
	expect(told[0]).toMatch(/^ran in \d+ s: took 0 trees, kept 0/);
});
