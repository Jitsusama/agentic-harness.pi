/**
 * The name a carried tree's record is filed under
 * (lib/internal/carry/arrival-holds.ts). A record's file, its lock
 * and the file it is staged in are each named by that key, and a done
 * file, which a fenced command can write, names the place the key is
 * made of: so the key fits a name on disk however long the place, and
 * carries enough of the path's print that no place can be chosen
 * whose key is another tree's.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { holdArrived } from "../../../../lib/internal/carry/arrival-holds.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrive";

/** Writes a tree an arrival made at `place` under a home down; answers what was said and written. */
async function writtenFor(...place: string[]) {
	const home = folder(made, "arriving");
	const tree = join(home, ...place);
	mkdirSync(tree, { recursive: true });
	const records = join(folder(made, "records"), "cut");
	const unheld = await holdArrived(
		{ records, home, session: SESSION },
		tree,
		true,
	);
	const keys = createTreeMemory(records)
		.recall()
		.map((one) => one.identity.key);
	return { tree, records, unheld, keys };
}

describe("the name a carried tree's record is filed under", () => {
	// The longest name a disk takes is 255 bytes, and a record's staged
	// file adds a process, eight letters and two endings to the key.
	it("fits a name on disk for a place far longer than one, so the tree is written down", async () => {
		const long = (letter: string) => letter.repeat(200);

		const { tree, records, unheld, keys } = await writtenFor(
			"src",
			long("a"),
			long("b"),
			"app-topic",
		);

		const print = createHash("sha256").update(tree).digest("hex");
		expect(unheld, "what it says is unheld").toBeUndefined();
		expect(keys).toEqual([expect.stringMatching(/-b+-app-topic-[0-9a-f]+$/)]);
		expect(keys[0]?.endsWith(`-${print.slice(0, 32)}`), "its print").toBe(true);
		expect(keys[0]?.length, "the key's length").toBeLessThanOrEqual(140);
		expect(readdirSync(records), "the record's file").toEqual([
			`${keys[0]}.json`,
		]);
	});

	// Thirty-two bits of a print are found again in minutes by whoever
	// writes a done file, and a record under a tree's key that names
	// another tree keeps that tree from ever being written down.
	it("carries half the path's print, which no chosen place can be made to share", async () => {
		const { tree, keys } = await writtenFor("src", "app");

		const print = createHash("sha256").update(tree).digest("hex");
		expect(keys).toEqual([`carried-src-app-${print.slice(0, 32)}`]);
	});
});
