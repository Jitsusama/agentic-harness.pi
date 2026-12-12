/**
 * A fresh run store opened by several at once. Two conversations of one
 * host, or two sessions on a machine's first day, each bring the same
 * new file forward as they start, and each must end with a store. On 12
 * December 2026 a host's second conversation said "SQLITE_ERROR:
 * duplicate column name: metered" at its start: both had read the
 * columns before either added one.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	openRunStore,
	type RunRecord,
} from "../../../lib/core/observability/index.ts";

/** How many open the store together. */
const OPENERS = 8;

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** A path no store stands at yet. */
function fresh(): string {
	const folder = mkdtempSync(join(tmpdir(), "run-store-"));
	folders.push(folder);
	return join(folder, "runs.db");
}

/** One subagent's run, named by `subagentId`. */
function run(subagentId: string): RunRecord {
	return {
		runId: "council-1",
		subagentId,
		kind: "council",
		model: "a-model",
		persona: "a-reviewer",
		verifyOutcome: "passed",
		retriesToValid: 1,
		warningCount: 0,
		exitCode: 0,
		tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2 },
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		startedAt: 1,
		thinkingLevel: null,
		subagentSessionIds: null,
		sessionId: null,
		cwd: null,
		repo: null,
		endedAt: null,
	};
}

describe("a fresh run store, opened by several at once", () => {
	it("opens for each, and each writes to it", async () => {
		const path = fresh();

		const opened = await Promise.allSettled(
			Array.from({ length: OPENERS }, () => openRunStore(path)),
		);

		expect(
			opened.flatMap((one) =>
				one.status === "rejected" ? [String(one.reason)] : [],
			),
		).toEqual([]);
		const stores = opened.flatMap((one) =>
			one.status === "fulfilled" ? [one.value] : [],
		);
		await Promise.all(
			stores.map((store, nth) => store.recordRun(run(`reader-${nth}`))),
		);
		expect(await stores[0]?.queryRuns()).toHaveLength(OPENERS);
		await Promise.all(stores.map((store) => store.close()));
	});

	it("opens again for each once it stands, changing nothing", async () => {
		const path = fresh();
		const first = await openRunStore(path);
		await first.recordRun(run("reader-0"));
		await first.close();

		const stores = await Promise.all(
			Array.from({ length: OPENERS }, () => openRunStore(path)),
		);

		expect(await stores[0]?.queryRuns()).toHaveLength(1);
		await Promise.all(stores.map((store) => store.close()));
	});
});
