/**
 * Whether anything says a seat's start made again would begin where
 * its conversation was made, over real folders.
 */

import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	BEGINS_UNTOLD,
	BEGINS_WHERE_HELD_ENV,
	beginsElsewhere,
} from "../../../../lib/internal/reload/begins-held.ts";

const NAME = "sprout-1796760210339-73680d05";
const made: string[] = [];

afterEach(async () => {
	for (const dir of made.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

/**
 * A seat on a room: its record in the folder a start reads, or in one
 * of its own beneath where a carry brought it; its folder plain, or a
 * zone under a sprout's name, with a tree there or none.
 */
function seat({
	carried = false,
	sprout = false,
	tree = sprout,
}: {
	carried?: boolean;
	sprout?: boolean;
	tree?: boolean;
} = {}) {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "begins-held-")));
	made.push(root);
	const reads = join(root, "sessions");
	const lies = carried ? join(reads, "--world-trees-a-tree--") : reads;
	mkdirSync(lies, { recursive: true });
	const record = join(lies, "log.jsonl");
	writeFileSync(record, "{}\n");
	const src = sprout ? join(root, `w-${NAME}`, "src") : join(root, "plain");
	const folder = sprout ? join(src, "system", "zone") : src;
	mkdirSync(folder, { recursive: true });
	if (tree) {
		mkdirSync(join(src, ".git"));
		writeFileSync(join(src, ".git", "HEAD"), `ref: refs/heads/${NAME}\n`);
	}
	return { folder, record, reads };
}

describe("a start made again on a room", () => {
	it("begins where the conversation was made on a room that says so", () => {
		expect(
			beginsElsewhere(seat(), { [BEGINS_WHERE_HELD_ENV]: "1" }),
		).toBeUndefined();
	});

	it("begins there for a seat a carry brought, whose launcher asks where", () => {
		expect(beginsElsewhere(seat({ carried: true }), {})).toBeUndefined();
	});

	it("begins there for a seat in the tree cut under its sprout's name", () => {
		expect(beginsElsewhere(seat({ sprout: true }), {})).toBeUndefined();
	});

	it("may begin elsewhere for a seat nothing vouches for", () => {
		expect(beginsElsewhere(seat(), {})).toBe(BEGINS_UNTOLD);
	});

	it.each([
		["no", "0"],
		["yes in another word", "true"],
		["so with more", "1 "],
	])("may begin elsewhere where its room says %s", (_what, said) => {
		expect(beginsElsewhere(seat(), { [BEGINS_WHERE_HELD_ENV]: said })).toBe(
			BEGINS_UNTOLD,
		);
	});

	it("may begin elsewhere under a sprout's name where no tree was cut", () => {
		expect(beginsElsewhere(seat({ sprout: true, tree: false }), {})).toBe(
			BEGINS_UNTOLD,
		);
	});

	it("may begin elsewhere in a tree no sprout's name leads to", () => {
		expect(beginsElsewhere(seat({ tree: true }), {})).toBe(BEGINS_UNTOLD);
	});

	it("may begin elsewhere where nothing says which folder it runs in", () => {
		const { record, reads } = seat();

		expect(beginsElsewhere({ folder: undefined, record, reads }, {})).toBe(
			BEGINS_UNTOLD,
		);
	});

	it("may begin elsewhere where it has no record yet", () => {
		const { folder, reads } = seat();

		expect(beginsElsewhere({ folder, record: undefined, reads }, {})).toBe(
			BEGINS_UNTOLD,
		);
	});
});
