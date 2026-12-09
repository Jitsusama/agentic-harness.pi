/**
 * One folder is one tree to a carry, however many ways the work tool's
 * records spell it (lib/internal/carry/held-once.ts): a room's home
 * reaches the trees its sessions share through a link, so one record
 * names a tree under home and another by where the link leads.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	folderAt,
	heldOnce,
} from "../../../../lib/internal/carry/held-once.ts";

let root: string;
let home: string;
/** A tree on the room's disk, and the same folder as home's link names it. */
let onDisk: string;
let underHome: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "held-once-"));
	home = join(root, "home");
	const shared = join(root, "disk", "trees");
	onDisk = join(shared, "app", "src");
	mkdirSync(onDisk, { recursive: true });
	mkdirSync(join(home, "world"), { recursive: true });
	symlinkSync(shared, join(home, "world", "trees"));
	underHome = join(home, "world", "trees", "app", "src");
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A folder made at `path`. */
function standing(path: string): string {
	mkdirSync(path, { recursive: true });
	return path;
}

describe("the trees a carry takes, each folder once", () => {
	it.each([
		["first", () => [underHome, onDisk]],
		["last", () => [onDisk, underHome]],
	])(
		"keeps the spelling under home of a folder named twice, where it comes %s",
		(_, held) => {
			expect(heldOnce(held(), home)).toEqual([underHome]);
		},
	);

	it("keeps each folder where it first came, among others", () => {
		const cut = standing(join(home, "trees", "cut"));
		const other = standing(join(home, "src", "other"));

		expect(heldOnce([cut, onDisk, other, underHome], home)).toEqual([
			cut,
			underHome,
			other,
		]);
	});

	it("keeps the first spelling where neither lies under home", () => {
		const linked = join(root, "linked");
		symlinkSync(onDisk, linked);

		expect(heldOnce([linked, onDisk], home)).toEqual([linked]);
		expect(heldOnce([onDisk, linked], home)).toEqual([onDisk]);
	});

	it("keeps the first spelling where both lie under home", () => {
		const real = standing(join(home, "src", "app"));
		const linked = join(home, "src", "linked");
		symlinkSync(real, linked);

		expect(heldOnce([linked, real], home)).toEqual([linked]);
	});

	// A tree gone from the machine leads nowhere, so nothing says it is
	// another's folder: it stays, for what carries it to say it is gone.
	it("keeps a tree that is gone, as it was spelled, and once", () => {
		const gone = join(home, "src", "gone");

		expect(heldOnce([gone, underHome, gone], home)).toEqual([gone, underHome]);
	});

	it("takes no tree for another's that merely lies beside or inside it", () => {
		const inside = standing(join(onDisk, "pkg"));
		const beside = standing(join(root, "disk", "trees", "app", "src2"));

		expect(heldOnce([onDisk, inside, beside], home)).toEqual([
			onDisk,
			inside,
			beside,
		]);
	});
});

describe("the folder a path leads to", () => {
	it("is one folder for every spelling of it", () => {
		expect(folderAt(underHome)).toBe(folderAt(onDisk));
	});

	it("is the path as it was spelled where nothing stands there", () => {
		const gone = join(home, "src", "gone");

		expect(folderAt(gone)).toBe(gone);
	});
});
