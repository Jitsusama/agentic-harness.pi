/**
 * The holds a session's sharing of its quest's notes owes the record
 * of holds: each is written once, at the next sharing that can write
 * it, in the session that marked it or a later one.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createSharing,
	type Sharing,
} from "../../../extensions/memory-integration/shared.ts";
import type { HeldEntry } from "../../../lib/memory/held-log.ts";
import type { MemoryStore } from "../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../lib/memory/store.ts";
import { quietFor, until } from "../../support/until.ts";

const QUEST = "QEST-20261204-OWED01";
const SCOPE = { kind: "quest", id: QUEST } as const;
/** A GitHub token's shape, made here so no file holds one. */
const TOKEN = `github_pat_${"a1B2c3D4".repeat(4)}`;
/** What a quest's log is told where the record of holds wasn't written. */
const UNRECORDED =
	"What the drop rule held of this quest's notes was not recorded: the record of holds can't be written. The next reading or sharing of them on this machine tries again.";
/** What it is told where the store couldn't say what it owes the record. */
const UNASKED =
	"What this machine's memory owes the record of holds for this quest couldn't be read: its store didn't answer. A hold it owes stays owed, and the next sharing of the quest's notes on this machine asks again.";
/** Longer than a read of a store in memory takes, by a wide margin. */
const STORE_READS_WITHIN_MS = 20;
/** The sharing is told its quest's record, so the session is asked nothing. */
const ctx = {} as ExtensionContext;

let root: string;
let questDir: string;
let store: MemoryStore;
let logged: string[];
let held: HeldEntry[];
let sharing: Sharing;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "sharing-owed-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	store = await openMemoryStore(":memory:");
	logged = [];
	held = [];
	sharing = sharingWith({});
});
afterEach(async () => {
	await store.close();
	rmSync(root, { recursive: true, force: true });
});

/** A session's sharing on room-4, logging and recording into the test's lists. */
function sharingWith(deps: Parameters<typeof createSharing>[0]): Sharing {
	return createSharing({
		record: async () => ({ quest: QUEST, dir: questDir }),
		machine: () => "room-4",
		log: (_dir, line) => {
			logged.push(`quest: ${line}`);
		},
		held: async (entries) => {
			held.push(...entries);
		},
		...deps,
	});
}

describe("the holds a quest's sharing owes the record of holds", () => {
	// The round on #2755, B: a fact is marked held once, so the holds a
	// failed record didn't take were said to be tried again and never were.
	it("records at its next sharing the holds a record that couldn't be written didn't take", async () => {
		const answers = [false, false, true];
		const asked: HeldEntry[][] = [];
		const failing = sharingWith({
			held: async (entries) => {
				asked.push([...entries]);
				return answers[asked.length - 1];
			},
		});
		const leaving = (fact: number) => ({
			quest: QUEST,
			way: "leaving",
			reason: "credential",
			fact,
		});
		const one = await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		await failing.share(store, ctx);
		const two = await store.retain({ scope: SCOPE, text: `two ${TOKEN}` });
		await failing.share(store, ctx);
		await failing.share(store, ctx);
		await failing.share(store, ctx);

		expect(asked, "each owed until the record took it, and not after").toEqual([
			[leaving(one.id)],
			[leaving(one.id), leaving(two.id)],
			[leaving(one.id), leaving(two.id)],
		]);
		expect(
			logged.filter((line) => line.includes("was not recorded")),
			"told once",
		).toEqual([`quest: ${UNRECORDED}`]);
	});

	// The round on #2755, C: a hold was owed in the session alone, so a
	// session that ended before the record could be written took it along.
	it("records in a later session the holds an earlier one's record didn't take", async () => {
		const earlier = sharingWith({ held: async () => false });
		const one = await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		await earlier.share(store, ctx);

		await sharing.share(store, ctx);
		await sharing.share(store, ctx);

		expect(held, "written once, by the session that could").toEqual([
			{ quest: QUEST, way: "leaving", reason: "credential", fact: one.id },
		]);
		expect(await store.owed(SCOPE)).toEqual([]);
	});

	// The round on #2767, A: a store that couldn't say what it owes
	// threw out of the sharing, so a retain that took read as failed.
	it("still answers its sharing where the store can't say what it owes", async () => {
		await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		vi.spyOn(store, "owed").mockRejectedValueOnce(new Error("SQLITE_BUSY"));

		const says = await sharing.share(store, ctx);

		expect(says).toContain("are held back from its other machines");
		expect(held, "nothing was written").toEqual([]);
		// The second round on #2767, B: the record was said unwritable
		// where it was never asked.
		expect(logged).toContain(`quest: ${UNASKED}`);
		expect(logged).not.toContain(`quest: ${UNRECORDED}`);
		await sharing.share(store, ctx);
		expect(held, "written at the next sharing").toHaveLength(1);
	});

	it("writes a hold once where a second sharing begins while the first is writing the record", async () => {
		const one = await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		let written = (): void => undefined;
		const writing = new Promise<void>((done) => {
			written = done;
		});
		const asked: HeldEntry[][] = [];
		const slow = sharingWith({
			held: async (entries) => {
				asked.push([...entries]);
				await writing;
			},
		});

		const first = slow.share(store, ctx);
		await until("the first is writing the record", () => asked.length === 1);
		const second = slow.share(store, ctx);
		// Proving nothing happens: the second finds the hold owed still
		// and would ask the record within a few reads of the store.
		await quietFor(STORE_READS_WITHIN_MS, 5);
		written();
		await Promise.all([first, second]);

		expect(asked, "the second waited, and found nothing owed").toEqual([
			[{ quest: QUEST, way: "leaving", reason: "credential", fact: one.id }],
		]);
	});
});
