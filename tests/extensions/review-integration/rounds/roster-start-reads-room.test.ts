/**
 * A roster round starts when it is asked, whatever its machine reads:
 * the reading goes into its answer and holds nothing. What each
 * platform reads is pinned in round-room-by-platform.test.ts; this pins
 * that the start is wired to it, so reverting the wiring fails here.
 *
 * On 4 December 2026 a round waited five minutes on a Mac's memory
 * while its person watched, and he ruled the waiting out.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	awaitRosterStart,
	ROOM_ROUND,
} from "../../../../extensions/review-integration/tools/ask-round.ts";

/**
 * The longest a start may take here and still count as at once: slack
 * for a loaded machine's disk, far under the half minute between looks
 * a held round used to wait.
 */
const AT_ONCE_MS = 5_000;

let root: string;
const was: Record<string, string | undefined> = {};
const HOMES = ["XDG_STATE_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"] as const;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "roster-start-"));
	for (const name of HOMES) {
		was[name] = process.env[name];
		process.env[name] = join(root, name);
	}
});

afterEach(() => {
	for (const name of HOMES) {
		const value = was[name];
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	rmSync(root, { recursive: true, force: true });
});

/** A machine that reads short of memory for as long as it is asked. */
const short = {
	said: "the kernel's memory pressure level is 2, at or past warning",
	readings: ["the Mac's memory"],
	passable: false,
};

describe("a roster round's start", () => {
	it("comes at once on a machine that reads short, and says what it read", async () => {
		let asked = 0;
		const began = Date.now();

		const start = await awaitRosterStart("owner/repo#1", undefined, "council", {
			short: async () => {
				asked += 1;
				return short;
			},
			startedUnjudged: () => undefined,
		});

		expect(start.cancelled, "started, not held").toBeUndefined();
		expect(start.release).toBeDefined();
		expect(Date.now() - began).toBeLessThan(AT_ONCE_MS);
		expect(asked, "the machine was read once, never waited on").toBe(1);
		expect(start.said).toBe(
			"It started though this machine read short: the kernel's memory pressure level is 2, at or past warning. No round waits on that now; one whose reviewers should run elsewhere names a room in the review config.",
		);
		await start.release?.();
	});

	it("comes at once for each of five rounds asked together on a short machine", async () => {
		const began = Date.now();

		const starts = await Promise.all(
			Array.from({ length: 5 }, (_, each) =>
				awaitRosterStart(`owner/repo#${each}`, undefined, "council", {
					short: async () => short,
					startedUnjudged: () => undefined,
				}),
			),
		);

		expect(Date.now() - began).toBeLessThan(AT_ONCE_MS);
		for (const start of starts) {
			expect(start.cancelled).toBeUndefined();
			await start.release?.();
		}
	});

	it("says nothing of a machine with room", async () => {
		const start = await awaitRosterStart("owner/repo#1", undefined, "council", {
			short: async () => undefined,
			startedUnjudged: () => undefined,
		});

		expect(start.said).toBeUndefined();
		await start.release?.();
	});

	it("starts all the same when the machine can't be read, saying nothing of it", async () => {
		const start = await awaitRosterStart("owner/repo#1", undefined, "council", {
			short: async () => {
				throw new Error("no reading");
			},
			startedUnjudged: () => undefined,
		});

		expect(start.cancelled).toBeUndefined();
		expect(start.said).toBeUndefined();
		await start.release?.();
	});

	it("says a start its room couldn't judge", async () => {
		const start = await awaitRosterStart("owner/repo#1", undefined, "council", {
			short: async () => undefined,
			startedUnjudged: () => "It started unjudged.",
		});

		expect(start.said).toBe("It started unjudged.");
		await start.release?.();
	});

	it("says nothing of this machine for a round whose reviewers run on a room", async () => {
		const start = await awaitRosterStart(
			"owner/repo#1",
			undefined,
			"council",
			ROOM_ROUND,
		);

		expect(start.cancelled).toBeUndefined();
		expect(start.said).toBeUndefined();
		await start.release?.();
	});

	it("says only that it was stopped when stopped before it started", async () => {
		const start = await awaitRosterStart(
			"owner/repo#1",
			AbortSignal.abort(),
			"council",
			{
				short: async () => short,
				startedUnjudged: () => "It started unjudged.",
			},
		);

		expect(start.cancelled).toBe("It was stopped before it took a start.");
		expect(start.said).toBeUndefined();
	});

	it("is refused, unread, on a machine whose config says it runs no rounds", async () => {
		let asked = 0;

		const start = await awaitRosterStart(
			"owner/repo#1",
			undefined,
			"council",
			{
				short: async () => {
					asked += 1;
					return undefined;
				},
				startedUnjudged: () => undefined,
			},
			{},
			async () => "rounds run on the Mac",
		);

		expect(start.cancelled).toBe(
			"This machine runs no review rounds: rounds run on the Mac",
		);
		expect(asked).toBe(0);
	});
});
