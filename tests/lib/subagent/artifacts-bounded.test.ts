/**
 * A sweep of run folders that takes a bounded amount: it stops at
 * the most it may, oldest first, says so in a stamp beside the runs,
 * and holds the next one off.
 */

import { existsSync } from "node:fs";
import { mkdtemp, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ReviewerArtifactsStore } from "../../../lib/subagent/artifacts.ts";

const HOUR = 60 * 60 * 1000;

async function tempStore(): Promise<ReviewerArtifactsStore> {
	return new ReviewerArtifactsStore(
		await mkdtemp(join(tmpdir(), "bounded-runs-")),
	);
}

/** A finished run last touched so many minutes ago, holding some bytes. */
async function finished(
	store: ReviewerArtifactsStore,
	id: string,
	minutesAgo: number,
	bytes = 0,
): Promise<string> {
	const paths = store.paths(id, "fast");
	await store.writeJsonAtomic(paths.resultPath, { ok: true });
	if (bytes > 0)
		await writeFile(join(paths.runDir, "transcript"), "t".repeat(bytes));
	const when = new Date(Date.now() - minutesAgo * 60_000);
	await utimes(paths.runDir, when, when);
	return paths.runDir;
}

/** The bytes of the one file a finished run holds unless given more. */
async function resultBytes(
	store: ReviewerArtifactsStore,
	id: string,
): Promise<number> {
	return (await stat(store.paths(id, "fast").resultPath)).size;
}

/** Every finished run is past its window: only a bound keeps one. */
const all = { maxAgeMs: -1, maxRuns: 0 };

describe("a bounded sweep of run folders", () => {
	it("stops at the most entries it may take, oldest first, and says so", async () => {
		const store = await tempStore();
		const newest = await finished(store, "newest", 1);
		const oldest = await finished(store, "oldest", 30);
		const middle = await finished(store, "middle", 10);

		// A run here is its folder, the reviewers folder, one reviewer's
		// and a result: four entries, so the second run reaches five.
		const swept = await store.cleanupTerminalRuns({
			...all,
			bounded: { most: { entries: 5, bytes: 1_000_000 }, everyMs: HOUR },
		});

		expect(swept).toMatchObject({ removed: 2, kept: 1, full: true });
		expect(existsSync(oldest), `${oldest} went first`).toBe(false);
		expect(existsSync(middle), `${middle} went next`).toBe(false);
		expect(existsSync(newest), `${newest} waits for the next`).toBe(true);
		const stamp = JSON.parse(
			await readFile(join(store.stateDir, ".runs-swept.json"), "utf-8"),
		);
		expect(stamp, "the stamp says it stopped full").toMatchObject({
			removed: 2,
			full: true,
		});
		expect(stamp.ended >= stamp.began, "and when it began and ended").toBe(
			true,
		);
	});

	it("stops at the most bytes it may take", async () => {
		const store = await tempStore();
		const newest = await finished(store, "newest", 1, 600);
		const oldest = await finished(store, "oldest", 30, 600);
		const middle = await finished(store, "middle", 10, 600);
		const result = await resultBytes(store, "oldest");

		const swept = await store.cleanupTerminalRuns({
			...all,
			bounded: { most: { entries: 1_000, bytes: 1_000 }, everyMs: HOUR },
		});

		expect(swept).toMatchObject({ removed: 2, kept: 1, full: true });
		expect(existsSync(newest), `${newest} waits for the next`).toBe(true);
		expect(existsSync(oldest) || existsSync(middle), "the older two went").toBe(
			false,
		);
		// Each run held a transcript of 600 bytes and its result.
		const took = swept.bytes ?? 0;
		expect(took, "the bytes it says went").toBe(2 * (600 + result));
		const stamp = JSON.parse(
			await readFile(join(store.stateDir, ".runs-swept.json"), "utf-8"),
		);
		expect(stamp.bytes, "and its stamp says the same").toBe(took);
	});

	it("takes all there is under the most, and says nothing of full", async () => {
		const store = await tempStore();
		await finished(store, "one", 5);
		const held = await resultBytes(store, "one");
		expect(held > 0, `the run's one file holds ${held} bytes`).toBe(true);

		const swept = await store.cleanupTerminalRuns({
			...all,
			bounded: { most: { entries: 1_000, bytes: 1_000_000 }, everyMs: HOUR },
		});

		expect(swept).toEqual({
			removed: 1,
			kept: 0,
			held: 0,
			warnings: [],
			bytes: held,
		});
	});

	it("is held off for its interval by the sweep before, then runs", async () => {
		const store = await tempStore();
		// A day between sweeps, so only its having stopped full can be
		// what lets the next one run an hour on.
		const bounded = {
			most: { entries: 1, bytes: 1_000_000 },
			everyMs: 24 * HOUR,
		};
		const began = Date.now();
		const at = (ms: number) => ({ ...all, bounded, now: new Date(began + ms) });
		await finished(store, "older", 30);
		const newer = await finished(store, "newer", 10);

		const first = await store.cleanupTerminalRuns(at(0));
		const soon = await store.cleanupTerminalRuns(at(HOUR - 1));

		expect(first, "the first takes one and is full").toMatchObject({
			removed: 1,
			full: true,
		});
		expect(soon, "within the hour nothing is swept").toEqual({
			removed: 0,
			kept: 0,
			held: 0,
			warnings: [],
			heldOff: true,
		});
		expect(existsSync(newer), `${newer} still stands`).toBe(true);

		const hourOn = await store.cleanupTerminalRuns(at(HOUR));

		expect(hourOn.removed, "an hour on the next takes one").toBe(1);
		expect(existsSync(newer), `${newer} is gone`).toBe(false);
	});

	it("is held off for the caller's interval by a sweep that took all there was", async () => {
		const store = await tempStore();
		const bounded = {
			most: { entries: 1_000, bytes: 1_000_000 },
			everyMs: 3 * HOUR,
		};
		const began = Date.now();
		const at = (ms: number) => ({ ...all, bounded, now: new Date(began + ms) });
		await finished(store, "first", 30);
		const held = await resultBytes(store, "first");

		const first = await store.cleanupTerminalRuns(at(0));
		const later = await finished(store, "later", 10);
		const hourOn = await store.cleanupTerminalRuns(at(HOUR));
		const threeOn = await store.cleanupTerminalRuns(at(3 * HOUR));

		expect(first, "it took the one and was not full").toEqual({
			removed: 1,
			kept: 0,
			held: 0,
			warnings: [],
			bytes: held,
		});
		expect(hourOn.heldOff, "an hour on it is still held off").toBe(true);
		expect(threeOn.removed, "at its interval the next runs").toBe(1);
		expect(existsSync(later), `${later} is gone`).toBe(false);
	});

	it("sweeps once for starts that come together in one process", async () => {
		// A host starts every conversation it holds at once, each before
		// any has stamped: each would take a sweep's worth.
		const store = await tempStore();
		const bounded = { most: { entries: 1, bytes: 1_000_000 }, everyMs: HOUR };
		const runs = [
			await finished(store, "oldest", 30),
			await finished(store, "middle", 20),
			await finished(store, "newest", 10),
		];

		const first = store.cleanupTerminalRuns({ ...all, bounded });
		const second = store.cleanupTerminalRuns({ ...all, bounded });

		expect(second, "the sweep under way is the one answered").toBe(first);
		expect((await second).removed, "one sweep's worth went").toBe(1);
		// The sharing itself is what the identity above shows: two
		// sweeps racing for the same oldest run would leave two as well.
		expect(
			runs.filter((run) => existsSync(run)).length,
			"two of the three still stand",
		).toBe(2);
	});

	it("leaves a sweep with no bound as it was: all it may, and no stamp", async () => {
		const store = await tempStore();
		await finished(store, "older", 30);
		await finished(store, "newer", 10);

		const first = await store.cleanupTerminalRuns(all);
		await finished(store, "later", 10);
		const again = await store.cleanupTerminalRuns(all);

		expect(first.removed, "both went at once").toBe(2);
		expect(again.removed, "and a sweep straight after runs").toBe(1);
		expect(
			existsSync(join(store.stateDir, ".runs-swept.json")),
			"no stamp is left",
		).toBe(false);
	});
});
