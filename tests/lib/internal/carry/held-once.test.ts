/**
 * One folder is one tree to a carry, however many ways the work tool's
 * records spell it (lib/internal/carry/held-once.ts): a room's home
 * reaches the trees its sessions share through a link, so one record
 * names a tree under home and another by where the link leads.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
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

	it("keeps the first spelling where neither lies under home, nor where home's link leads", () => {
		const elsewhere = standing(join(root, "disk", "elsewhere", "app"));
		const linked = join(root, "linked");
		symlinkSync(elsewhere, linked);

		expect(heldOnce([linked, elsewhere], home)).toEqual([linked]);
		expect(heldOnce([elsewhere, linked], home)).toEqual([elsewhere]);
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
			underHome,
			join(underHome, "pkg"),
			join(home, "world", "trees", "app", "src2"),
		]);
	});
});

// A room's work tool cuts a tree in the trees its sessions share and
// records it by where it lies on the room's disk, which no done file
// can name under home: so a carry spells it as home's link reaches it.
describe("a tree its records spell only as home's link to the shared trees leads", () => {
	it("is spelled under home, by that link", () => {
		expect(heldOnce([onDisk], home)).toEqual([underHome]);
	});

	it("is spelled so by its name there too", () => {
		const whole = standing(join(root, "disk", "trees", "whole"));

		expect(heldOnce([whole], home)).toEqual([
			join(home, "world", "trees", "whole"),
		]);
	});

	it("is spelled so where home's link reaches the shared trees by a link more", () => {
		const hop = join(root, "hop");
		symlinkSync(join(root, "disk", "trees"), hop);
		const far = standing(join(root, "far-home"));
		mkdirSync(join(far, "world"));
		symlinkSync(hop, join(far, "world", "trees"));

		expect(heldOnce([onDisk], far)).toEqual([
			join(far, "world", "trees", "app", "src"),
		]);
	});

	it("is spelled from home as it was handed, where home is reached through a link", () => {
		const linkedHome = join(root, "home-link");
		symlinkSync(home, linkedHome);
		const named = join(linkedHome, "world", "trees", "app", "src");

		expect(heldOnce([onDisk], linkedHome)).toEqual([named]);
		expect(heldOnce([underHome], linkedHome)).toEqual([named]);
	});

	// A fenced command can put a link at its own tree's name, or above
	// it, in the shared trees. Spelled by where that leads, the tree
	// would carry another session's place as its name: so only a record
	// that spells each folder down from the shared trees as it lies is
	// spelled by home's link.
	it("stays as it was spelled where a link stands at its name in the shared trees, or above it there", () => {
		const shared = join(root, "disk", "trees");
		const atName = join(standing(join(shared, "mine")), "src");
		symlinkSync(onDisk, atName);
		const above = join(shared, "lane");
		symlinkSync(join(shared, "app"), above);

		expect(heldOnce([atName], home)).toEqual([atName]);
		expect(heldOnce([join(above, "src")], home)).toEqual([join(above, "src")]);
	});

	// A link above the tree may lead back to the shared trees themselves,
	// at once or by a folder outside them: what the record names below
	// it then lies at another place there, which its record never
	// spelled.
	it.each([
		[
			"at once",
			(shared: string) => {
				symlinkSync(shared, join(shared, "loop"));
				return join(shared, "loop", "src");
			},
		],
		[
			"by a folder outside them",
			(shared: string) => {
				const out = standing(join(root, "out"));
				symlinkSync(shared, join(out, "back"));
				symlinkSync(out, join(shared, "away"));
				return join(shared, "away", "back", "src");
			},
		],
		[
			"from a folder in them that a link outside names",
			(shared: string) => {
				const inner = standing(join(shared, "inner"));
				symlinkSync(shared, join(inner, "up"));
				symlinkSync(inner, join(root, "alias"));
				return join(root, "alias", "up", "src");
			},
		],
		[
			"at the very place a link outside names",
			(shared: string) => {
				symlinkSync(shared, join(shared, "inner"));
				symlinkSync(join(shared, "inner"), join(root, "alias"));
				return join(root, "alias", "src");
			},
		],
		[
			"from outside them",
			(shared: string) => {
				symlinkSync(shared, join(root, "hop"));
				return join(root, "hop", "src");
			},
		],
		[
			"from a folder that isn't home, named as home's link is",
			(shared: string) => {
				const other = standing(join(root, "other", "world"));
				symlinkSync(shared, join(other, "trees"));
				return join(other, "trees", "src");
			},
		],
	])(
		"stays as it was spelled where a link above it leads to the shared trees, %s",
		(_, recorded) => {
			const shared = join(root, "disk", "trees");
			standing(join(shared, "src"));
			const tree = recorded(shared);

			expect(heldOnce([tree], home)).toEqual([tree]);
		},
	);

	it("stays as it was spelled where a link outside the shared trees names it", () => {
		const linked = join(root, "linked");
		symlinkSync(onDisk, linked);
		// One whose last folders are named as the tree's are, too.
		const alike = join(standing(join(root, "elsewhere", "app")), "src");
		symlinkSync(onDisk, alike);

		expect(heldOnce([alike], home)).toEqual([alike]);
		expect(heldOnce([linked], home)).toEqual([linked]);
	});

	it("keeps its place among the others", () => {
		const cut = standing(join(home, "trees", "cut"));
		const other = standing(join(home, "src", "other"));

		expect(heldOnce([cut, onDisk, other], home)).toEqual([
			cut,
			underHome,
			other,
		]);
	});

	it("stays as it was spelled where it is gone, is the shared trees themselves, or is the folder they lie in", () => {
		const above = join(root, "disk");
		const shared = join(above, "trees");
		const gone = join(shared, "gone", "src");

		expect(heldOnce([gone, shared, above], home)).toEqual([
			gone,
			shared,
			above,
		]);
		expect(heldOnce([`${shared}${sep}`], home)).toEqual([`${shared}${sep}`]);
	});

	it("stays as it was spelled on a machine whose home has no such link", () => {
		const bare = standing(join(root, "bare-home"));

		expect(heldOnce([onDisk], bare)).toEqual([onDisk]);
	});

	// A hidden folder there is the room's own: the broker's trees on a
	// room whose home lies off its disk, or what an arrival is making.
	// No machine takes a tree by such a name.
	it("stays as it was spelled where any folder down to it from the shared trees is hidden", () => {
		const shared = join(root, "disk", "trees");
		const own = standing(join(shared, ".work", "lane", "trees", "cut"));
		const inside = standing(join(shared, "app", ".cache"));
		const twoDots = standing(join(shared, "..cache", "src"));
		const last = standing(join(shared, "app", "..x"));

		expect(heldOnce([own, inside, twoDots, last], home)).toEqual([
			own,
			inside,
			twoDots,
			last,
		]);
	});

	// A record that names a tree under home is a done file's name for
	// it already, so it is left as the record has it.
	it("stays as it was spelled where a record names it under home through another link there", () => {
		const other = join(home, "mine");
		symlinkSync(onDisk, other);

		expect(heldOnce([other], home)).toEqual([other]);
	});

	// So is one under a home that lies in the shared trees itself, which
	// home's link would reach by a longer name.
	it("stays as it was spelled under a home that lies in the shared trees", () => {
		const shared = join(root, "disk", "trees");
		const inner = standing(join(shared, "house"));
		mkdirSync(join(inner, "world"));
		symlinkSync(shared, join(inner, "world", "trees"));
		const tree = standing(join(inner, "src", "app"));

		expect(heldOnce([tree], inner)).toEqual([tree]);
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
