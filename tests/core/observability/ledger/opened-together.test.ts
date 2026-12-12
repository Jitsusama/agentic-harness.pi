/**
 * A ledger opened by several at once. Every session on a machine opens
 * the one ledger, and on its first day, or the first day of a release
 * that adds a column, several bring the same file forward together.
 * Each must end with a ledger: of eight that opened a fresh one at
 * once, most were refused with "duplicate column name" (12 December
 * 2026, 874 of 1,200).
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDb } from "../../../../lib/core/internal/sqlite/db.ts";
import { openTurnStore } from "../../../../lib/core/observability/ledger/index.ts";

/** How many open the ledger together, and how many times over. */
const OPENERS = 8;
const TIMES = 10;

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** A path no ledger stands at yet. */
function fresh(): string {
	const folder = mkdtempSync(join(tmpdir(), "ledger-opened-"));
	folders.push(folder);
	return join(folder, "ledger.db");
}

/** Open the ledger at `path` for each of several at once; who was refused. */
async function openedTogether(path: string): Promise<string[]> {
	const opened = await Promise.allSettled(
		Array.from({ length: OPENERS }, () => openTurnStore(path)),
	);
	const refused: string[] = [];
	for (const one of opened) {
		if (one.status === "rejected") refused.push(String(one.reason));
		else await one.value.close();
	}
	return refused;
}

describe("a ledger opened by several at once", () => {
	it("opens for each where none stood, with its views", async () => {
		const refused: string[] = [];
		const paths = Array.from({ length: TIMES }, fresh);

		for (const path of paths) refused.push(...(await openedTogether(path)));

		expect(refused).toEqual([]);
		for (const path of paths) {
			const db = await openDb(path, { readOnly: true });
			expect(await db.all("SELECT * FROM turn_facts")).toEqual([]);
			await db.close();
		}
	});

	it("opens for each where one stands, making its views again", async () => {
		const path = fresh();
		await (await openTurnStore(path)).close();
		const refused: string[] = [];

		for (let nth = 0; nth < TIMES; nth += 1) {
			refused.push(...(await openedTogether(path)));
		}

		expect(refused).toEqual([]);
		const db = await openDb(path, { readOnly: true });
		expect(await db.all("SELECT * FROM turn_facts")).toEqual([]);
		await db.close();
	});
});
