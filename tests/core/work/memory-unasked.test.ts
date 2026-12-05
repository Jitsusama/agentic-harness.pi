/**
 * A tree marked going whoever holds it, once nobody has asked for it
 * since a time: what the sweep does to a snapshot a session still open
 * pinned and left, before its provider removes it.
 */

import { mkdirSync, mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Owner, ProcessFacts } from "../../../lib/core/process/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	type RemovalLock,
	removalLock,
} from "../../../lib/core/work/sweep-lock.ts";

let root: string;
let cut: string;
let lock: RemovalLock;

/** A session still open, which holding a tree as ended would refuse. */
const OPEN: Owner = { pid: 4001, startedAt: 1000 };
const facts: ProcessFacts = {
	alive: (pid) => pid === process.pid || pid === OPEN.pid,
	startedAt: async (pid) => {
		if (pid === process.pid) return 5000;
		return pid === OPEN.pid ? OPEN.startedAt : undefined;
	},
};

/** A day back, which every record written here is asked after. */
const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "work-memory-unasked-"));
	cut = join(root, "cut");
	const made = removalLock(join(root, "sweep.lock"));
	if (made === undefined) throw new Error("no lock could be made");
	lock = made.lock;
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A snapshot on disk that a session still open holds, under `key`. */
function held(key: string, more: Partial<HeldTree> = {}): HeldTree {
	const path = join(root, "snapshot");
	mkdirSync(path, { recursive: true });
	return {
		identity: { key, shareable: true },
		path,
		providerId: "elsewhere",
		owners: [OPEN],
		...more,
	};
}

/** Date the record under `key` as last asked for at `at`. */
function askedAt(key: string, at: number): void {
	const when = new Date(at);
	utimesSync(join(cut, `${key}.json`), when, when);
}

it("marks one its session still holds, and answers it as it was", async () => {
	const memory = createTreeMemory(cut);
	const tree = held("snapshot");
	memory.remember(tree);
	// Asked first, while nothing is marked: the open session alone
	// refuses a hold that waits for every session to end.
	const whileHeld = await memory.holdWhileUnheld(tree.path, lock, facts);

	const before = await memory.holdWhileUnasked(
		tree.path,
		lock,
		Date.now() + 1000,
		facts,
	);

	expect(before, "as it was, unmarked").toEqual(tree);
	expect(memory.recall()[0]?.going, "the record's mark").toEqual(
		expect.objectContaining({ lock }),
	);
	expect(
		whileHeld,
		"which a hold of an ended session's tree refused",
	).toBeUndefined();
});

it("marks every record of one filed under two keys", async () => {
	const memory = createTreeMemory(cut);
	memory.remember(held("snapshot"));
	memory.remember(held("twin"));

	await memory.holdWhileUnasked(
		join(root, "snapshot"),
		lock,
		Date.now() + 1000,
		facts,
	);

	expect(
		memory.recall().map((one) => one.going !== undefined),
		"each record is marked",
	).toEqual([true, true]);
});

it("leaves one used since, as a reader sent to it by path dates it", async () => {
	const memory = createTreeMemory(cut);
	const since = Date.now() - DAY_MS;
	const tree = held("snapshot", { usedAt: since + 1 });
	memory.remember(tree);
	askedAt("snapshot", since - 1000);

	expect(
		await memory.holdWhileUnasked(tree.path, lock, since, facts),
	).toBeUndefined();
	expect(memory.recall()[0]?.going, "no mark").toBeUndefined();
});

it("leaves one asked for since, by the time its record was written", async () => {
	const memory = createTreeMemory(cut);
	const since = Date.now() - DAY_MS;
	const tree = held("snapshot", { usedAt: since - 1000 });
	memory.remember(tree);
	memory.remember(held("twin", { usedAt: since - 1000 }));
	askedAt("snapshot", since - 1000);
	askedAt("twin", since + 1000);

	expect(
		await memory.holdWhileUnasked(tree.path, lock, since, facts),
	).toBeUndefined();
	expect(
		memory.recall().map((one) => one.going),
		"no mark on either record",
	).toEqual([undefined, undefined]);
});

it("leaves one a removal already marked, which is that removal's to end", async () => {
	const memory = createTreeMemory(cut);
	const tree = held("snapshot");
	memory.remember(tree);
	const since = Date.now() + 1000;
	await memory.holdWhileUnasked(tree.path, lock, since, facts);
	const marked = memory.recall()[0]?.going;

	expect(
		await memory.holdWhileUnasked(tree.path, lock, since, facts),
	).toBeUndefined();
	expect(memory.recall()[0]?.going, "the first mark stands").toEqual(marked);
});

it("answers nothing for a path no record names", async () => {
	const memory = createTreeMemory(cut);

	expect(
		await memory.holdWhileUnasked(join(root, "absent"), lock, 0, facts),
	).toBeUndefined();
});
