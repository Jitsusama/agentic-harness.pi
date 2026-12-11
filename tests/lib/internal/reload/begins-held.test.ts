/**
 * Whether anything says a seat's start made again would begin where
 * its conversation was made, over real folders.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import {
	BEGINS_UNTOLD,
	BEGINS_WHERE_HELD_ENV,
	beginsElsewhere,
} from "../../../../lib/internal/reload/begins-held.ts";
import type { BeginsCarried } from "../../../../lib/internal/reload/laid.ts";

const SESSION = "01a24583-8364-767f-b626-0b2e14c90f66";

const NAME = "sprout-1796760210339-73680d05";
const made: string[] = [];

afterEach(async () => {
	for (const dir of made.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

/**
 * A seat on a room: its record in the folder a start reads, or in the
 * one pi keeps for the tree a carry brought it into, with a launcher
 * that answers `begins` of where it starts; its folder plain, or a
 * zone under a sprout's name, with a tree there or none.
 */
function seat({
	carried = false,
	sprout = false,
	tree = sprout,
	begins = (arrived: string) => arrived,
}: {
	carried?: boolean;
	sprout?: boolean;
	tree?: boolean;
	begins?: (arrived: string) => string | undefined;
} = {}) {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "begins-held-")));
	made.push(root);
	const reads = join(root, "sessions");
	const arrived = join(root, "a-tree");
	mkdirSync(arrived);
	const lies = carried ? sessionFolderOf(reads, arrived) : reads;
	mkdirSync(lies, { recursive: true });
	const record = join(lies, "log.jsonl");
	writeFileSync(
		record,
		`${JSON.stringify({ type: "session", id: SESSION, cwd: arrived })}\n`,
	);
	const asks: BeginsCarried = {
		session: SESSION,
		asks: () => begins(arrived),
	};
	const src = sprout ? join(root, `w-${NAME}`, "src") : join(root, "plain");
	const folder = sprout ? join(src, "system", "zone") : src;
	mkdirSync(folder, { recursive: true });
	if (tree) {
		mkdirSync(join(src, ".git"));
		writeFileSync(join(src, ".git", "HEAD"), `ref: refs/heads/${NAME}\n`);
	}
	return { folder, record, reads, root, asks };
}

describe("a start made again on a room", () => {
	it("begins where the conversation was made on a room that says so", () => {
		expect(
			beginsElsewhere(seat(), { [BEGINS_WHERE_HELD_ENV]: "1" }),
		).toBeUndefined();
	});

	it("begins there for a seat a carry brought, whose launcher asks where", () => {
		const { folder, record, reads, asks } = seat({ carried: true });

		expect(
			beginsElsewhere({ folder, record, reads, begins: asks }, {}),
		).toBeUndefined();
	});

	// Our council, 11 December: a record in a folder of its own was
	// taken for a carry's whatever its launcher said.
	it("may begin elsewhere for a record in a folder of its own that no launcher asks about", () => {
		const { folder, record, reads } = seat({ carried: true });

		expect(beginsElsewhere({ folder, record, reads }, {})).toBe(BEGINS_UNTOLD);
	});

	it("may begin elsewhere for one a carry brought whose launcher is answered another folder", () => {
		const { folder, record, reads, asks } = seat({
			carried: true,
			begins: (arrived) => join(arrived, "..", "another"),
		});

		expect(beginsElsewhere({ folder, record, reads, begins: asks }, {})).toBe(
			BEGINS_UNTOLD,
		);
	});

	it("may begin elsewhere for a plain seat whose records' folder is named through a link", () => {
		const { folder, record, root, asks } = seat();
		const linked = join(root, "linked");
		symlinkSync(join(root, "sessions"), linked);

		expect(
			beginsElsewhere({ folder, record, reads: linked, begins: asks }, {}),
		).toBe(BEGINS_UNTOLD);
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
