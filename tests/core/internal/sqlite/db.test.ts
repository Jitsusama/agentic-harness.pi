/**
 * How a database is opened: to write, to read, and as a file nothing
 * changes while it is read.
 */
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../../../../lib/core/internal/sqlite/db.ts";

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "sqlite-db-"));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** A logged store in `folder`, closed, holding one row. */
async function store(folder: string): Promise<string> {
	await mkdir(folder, { recursive: true });
	const file = join(folder, "store.sqlite");
	const db = await openDb(file);
	await db.exec(
		"PRAGMA journal_mode = WAL; CREATE TABLE said (word TEXT); INSERT INTO said VALUES ('one')",
	);
	await db.close();
	return file;
}

describe("openDb", () => {
	it("reads a store opened as one nothing changes, and makes no file beside it", async () => {
		const folder = join(root, "kept");
		const file = await store(folder);

		const db = await openDb(file, { immutable: true });
		const rows = await db.all<{ word: string }>("SELECT word FROM said");
		const while_open = readdirSync(folder);
		await db.close();

		expect(rows).toEqual([{ word: "one" }]);
		expect(while_open, "while it is open").toEqual(["store.sqlite"]);
		expect(readdirSync(folder), "once closed").toEqual(["store.sqlite"]);
	});

	it("makes a log and a shared-memory file where the same store is only opened to read", async () => {
		// Why a store nobody may touch is opened the other way.
		const folder = join(root, "read");
		const file = await store(folder);

		const db = await openDb(file, { readOnly: true });
		await db.all("SELECT word FROM said");
		const while_open = readdirSync(folder).sort();
		await db.close();

		expect(while_open).toEqual([
			"store.sqlite",
			"store.sqlite-shm",
			"store.sqlite-wal",
		]);
	});

	it("refuses a write to a store opened as one nothing changes", async () => {
		const file = await store(join(root, "kept"));
		const db = await openDb(file, { immutable: true });

		await expect(db.run("INSERT INTO said VALUES ('two')")).rejects.toThrow();
		await db.close();
	});

	it("opens one whose folder's name holds what an address would read as its own", async () => {
		const file = await store(join(root, "a?b#c%20d e"));

		const db = await openDb(file, { immutable: true });
		const rows = await db.all<{ word: string }>("SELECT word FROM said");
		await db.close();

		expect(rows).toEqual([{ word: "one" }]);
	});

	it("fails where no file stands, and makes none", async () => {
		const file = join(root, "none.sqlite");

		await expect(openDb(file, { immutable: true })).rejects.toThrow();
		expect(existsSync(file), "the open made a file").toBe(false);
	});
});
