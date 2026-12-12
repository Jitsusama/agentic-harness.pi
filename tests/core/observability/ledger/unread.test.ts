/**
 * The table older code made in a ledger and nothing ever read: what a
 * store says of it, and that dropping it frees its pages without
 * writing over them, and touches nothing in a ledger that has none.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../../../../lib/core/internal/sqlite/db.ts";
import { openTurnStore } from "../../../../lib/core/observability/ledger/index.ts";

let dir: string;
let path: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-unread-"));
	path = join(dir, "ledger.db");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** A word no other row of a ledger holds, to find in the file's bytes. */
const NEEDLE = "needle-of-an-unread-row";

/** Make the table as code before 11 December 2026 did, with `rows` in it. */
async function madeByOlderCode(rows: number): Promise<void> {
	await (await openTurnStore(path)).close();
	const raw = await openDb(path);
	await raw.exec(
		"CREATE TABLE sightings (digest TEXT NOT NULL, session_id TEXT NOT NULL, PRIMARY KEY (digest, session_id))",
	);
	await raw.exec("BEGIN");
	for (let at = 0; at < rows; at += 1) {
		await raw.run("INSERT INTO sightings VALUES (?, ?)", [
			`${NEEDLE}-${at}-${"x".repeat(200)}`,
			`session-${at}`,
		]);
	}
	await raw.exec("COMMIT");
	await raw.close();
}

/** The names of the ledger's tables, read by a connection of its own. */
async function tables(): Promise<string[]> {
	const raw = await openDb(path, { readOnly: true });
	try {
		const rows = await raw.all<{ name: string }>(
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
		);
		return rows.map((row) => row.name);
	} finally {
		await raw.close();
	}
}

describe("a ledger older code opened", () => {
	it("says the top row of the table nothing reads", async () => {
		await madeByOlderCode(3);
		const store = await openTurnStore(path);

		expect(await store.unreadTop()).toBe(3);

		await store.close();
	});

	it("says a table with no row stands at nought", async () => {
		await madeByOlderCode(0);
		const store = await openTurnStore(path);

		expect(await store.unreadTop()).toBe(0);

		await store.close();
	});

	it("has none after the drop, and none again at its next opening", async () => {
		await madeByOlderCode(40);
		const store = await openTurnStore(path);

		const freed = await store.dropUnread();
		await store.close();

		expect(freed, "the pages the drop freed").toBeGreaterThan(0);
		expect(await tables()).not.toContain("sightings");
		await (await openTurnStore(path)).close();
		expect(await tables()).not.toContain("sightings");
	});

	it("fails the next write of a connection older code still holds, in words that name the table", async () => {
		await madeByOlderCode(3);
		const older = await openDb(path);
		const store = await openTurnStore(path);

		await store.dropUnread();

		await expect(
			older.run("INSERT OR IGNORE INTO sightings VALUES (?, ?)", ["d", "s"]),
		).rejects.toThrow(/no such table: sightings/);
		await older.close();
		await store.close();
	});

	it("leaves on the disk what the freed pages held", async () => {
		// A drop that wipes each page writes the whole table again, which
		// at home was gigabytes: the bytes still there say none was wiped.
		// On a build of SQLite that wipes by default this fails without
		// the drop's own setting; on one that doesn't, it holds only
		// that the drop itself writes over nothing.
		await madeByOlderCode(40);
		const store = await openTurnStore(path);

		await store.dropUnread();
		await store.close();

		expect(await tables()).not.toContain("sightings");
		expect(
			readFileSync(path).includes(NEEDLE),
			"the freed pages still hold their bytes",
		).toBe(true);
	});
});

describe("a ledger that never held the table", () => {
	it("says nothing of it, and a drop changes nothing", async () => {
		await (await openTurnStore(path)).close();
		const before = await tables();
		const store = await openTurnStore(path);

		expect(await store.unreadTop()).toBeUndefined();
		expect(await store.dropUnread()).toBeUndefined();

		await store.close();
		expect(await tables()).toEqual(before);
	});
});
