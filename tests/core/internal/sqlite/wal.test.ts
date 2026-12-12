/**
 * A database turned to a write-ahead log by several openers at once.
 * The turning takes the whole file, and the driver's own wait does not
 * cover it: of eight that opened a fresh file together, one in sixty
 * was told "SQLITE_BUSY: database is locked" at once (12 December
 * 2026, 5 of 320).
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, openDb } from "../../../../lib/core/internal/sqlite/db.ts";
import { turnedToWal } from "../../../../lib/core/internal/sqlite/wal.ts";

/** How many open the file together, and how many files are tried. */
const OPENERS = 8;
const FILES = 40;

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "sqlite-wal-"));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** An error as the driver gives one, with its `code`. */
function refusal(code: string): Error {
	return Object.assign(new Error(`${code}: said by the driver`), { code });
}

/**
 * A database whose turning is answered by `turning`, asked in order
 * and its last answer repeated; every statement asked is kept.
 */
function answering(turning: readonly (Error | undefined)[]): {
	readonly db: Db;
	readonly asked: string[];
} {
	const asked: string[] = [];
	let turn = 0;
	const db: Db = {
		run: async () => ({ changes: 0 }),
		all: async () => [],
		close: async () => undefined,
		exec: async (sql) => {
			asked.push(sql);
			if (!sql.includes("journal_mode")) return;
			const answer = turning[Math.min(turn, turning.length - 1)];
			turn += 1;
			if (answer) throw answer;
		},
	};
	return { db, asked };
}

describe("turnedToWal", () => {
	it("turns a fresh file for each of several that open it at once", async () => {
		const refused: string[] = [];
		const modes = new Set<string>();

		for (let nth = 0; nth < FILES; nth += 1) {
			const file = join(root, `store-${nth}.sqlite`);
			await Promise.all(
				Array.from({ length: OPENERS }, async () => {
					const db = await openDb(file);
					await turnedToWal(db).catch((error) => refused.push(String(error)));
					const [row] = await db.all<{ journal_mode: string }>(
						"PRAGMA journal_mode",
					);
					modes.add(row?.journal_mode ?? "none");
					await db.close();
				}),
			);
		}

		expect(refused).toEqual([]);
		expect([...modes]).toEqual(["wal"]);
	});

	it("has the database wait on a lock before it is turned", async () => {
		const { db, asked } = answering([undefined]);

		await turnedToWal(db);

		expect(asked.map((sql) => sql.split(" ")[1])).toEqual([
			"busy_timeout",
			"journal_mode",
		]);
	});

	it("asks again where the file is locked, until it is turned", async () => {
		const locked = refusal("SQLITE_BUSY");
		const { db, asked } = answering([locked, locked, undefined]);

		await turnedToWal(db);

		expect(asked.filter((sql) => sql.includes("journal_mode"))).toHaveLength(3);
	});

	it("gives the lock's refusal once it has waited its whole wait", async () => {
		const locked = refusal("SQLITE_BUSY");
		const { db, asked } = answering([locked]);

		await expect(turnedToWal(db, { waitsMs: 60 })).rejects.toBe(locked);

		expect(
			asked.filter((sql) => sql.includes("journal_mode")).length,
		).toBeGreaterThan(1);
	});

	it("gives any other refusal at once", async () => {
		const other = refusal("SQLITE_CANTOPEN");
		const { db, asked } = answering([other]);

		await expect(turnedToWal(db)).rejects.toBe(other);

		expect(asked.filter((sql) => sql.includes("journal_mode"))).toHaveLength(1);
	});
});
