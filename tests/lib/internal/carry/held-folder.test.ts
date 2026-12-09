/**
 * A folder held open for renames: what is moved into it lands in the
 * folder that was opened, whatever its name leads to since, and a
 * folder that is a link, or lies past one, is not held at all.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type HeldFolder,
	heldFolder,
	OPEN_FILES,
	saidOfHeld,
} from "../../../../lib/internal/carry/held-folder.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A folder of its own, and another a link may lead to. */
function places() {
	const root = folder(made, "trees");
	const dir = join(root, "app");
	mkdirSync(dir);
	const elsewhere = join(folder(made, "elsewhere"), "app");
	mkdirSync(elsewhere);
	return { root, dir, elsewhere };
}

/** A folder held under the open file's path `at`, lying at `lies`. */
const heldAt = (at: string, lies?: string): HeldFolder => ({
	at,
	lies: () => lies,
	close: () => undefined,
});

// A line an arrival says is read once the arrival has ended, when its
// open files name nothing.
describe("what a rename through a held folder said of why it failed", () => {
	const failed = (at: string) =>
		new Error(`ENOENT: no such file, rename '/made/x' -> '${at}/src'`);

	it("names the folder by the place it was held at, never by its open file", () => {
		const held = heldAt("/proc/self/fd/23");

		expect(saidOfHeld(held, "/trees/app", failed(held.at))).toBe(
			"ENOENT: no such file, rename '/made/x' -> '/trees/app/src'",
		);
	});

	it("names it each time it is said", () => {
		const held = heldAt("/proc/self/fd/23");

		expect(
			saidOfHeld(held, "/trees/app", `${held.at}/a and ${held.at}/b`),
		).toBe("/trees/app/a and /trees/app/b");
	});

	// A folder's name is a done file's word, and may hold the marks a
	// replacement reads as what it matched.
	it.each(["/trees/$&", "/trees/$'", "/trees/$`", "/trees/$$"])(
		"puts a place named %s in as it is spelled",
		(place) => {
			const held = heldAt("/proc/self/fd/23");

			expect(saidOfHeld(held, place, failed(held.at))).toBe(
				`ENOENT: no such file, rename '/made/x' -> '${place}/src'`,
			);
		},
	);

	it("says a folder held by its name as it was said", () => {
		const held = heldAt("/trees/app");

		expect(saidOfHeld(held, "/trees/app", failed(held.at))).toBe(
			"ENOENT: no such file, rename '/made/x' -> '/trees/app/src'",
		);
	});
});

/** A system that names no open file as a path, as `heldFolder` is told of one. */
const noOpenFiles = () => null;

// Only Linux names an open file as a path, which is what holds a folder.
const holdsOpen = OPEN_FILES !== null && existsSync(OPEN_FILES);

// A room is Linux, and by its name alone a fenced command there turns
// where a folder leads: nothing is held rather than held so.
describe("a folder asked for where open files should be named and aren't", () => {
	it("is none, though it is a folder of its own", () => {
		const { dir } = places();

		expect(heldFolder(dir, join(folder(made, "system"), "fd"))).toBeUndefined();
	});

	// Asked of the disk, a Linux whose open files aren't in view would
	// read as a system that names none, and hold by name after all.
	it("is asked for on every Linux, whether or not its open files are in view", () => {
		expect(OPEN_FILES).toBe(
			process.platform === "linux" ? "/proc/self/fd" : null,
		);
	});
});

describe.skipIf(!holdsOpen)("a folder held open", () => {
	it("takes what is renamed into it, though a link stands under its name by then", () => {
		const { root, dir, elsewhere } = places();
		const tree = join(root, "src");
		mkdirSync(tree);
		writeFileSync(join(tree, "kept.txt"), "kept\n");

		const held = heldFolder(dir);
		renameSync(dir, join(root, "app-moved"));
		symlinkSync(elsewhere, dir);
		if (held !== undefined) renameSync(tree, join(held.at, "src"));
		const lies = held?.lies();
		held?.close();

		expect(held?.byName, "held by its name alone").toBeUndefined();
		expect(lies, "where it lies by now").toBe(join(root, "app-moved"));
		expect(readdirSync(join(root, "app-moved", "src"))).toEqual(["kept.txt"]);
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
	});

	it("gives up what is renamed out of it, not what a link under its name leads to", () => {
		const { root, dir, elsewhere } = places();
		mkdirSync(join(dir, "src"));
		mkdirSync(join(elsewhere, "src"));
		writeFileSync(join(elsewhere, "src", "another.txt"), "another's\n");

		const held = heldFolder(dir);
		renameSync(dir, join(root, "app-moved"));
		symlinkSync(elsewhere, dir);
		if (held !== undefined) {
			renameSync(join(held.at, "src"), join(root, "taken"));
		}
		held?.close();

		expect(readdirSync(join(root, "taken")), "what was taken").toEqual([]);
		expect(readdirSync(join(elsewhere, "src")), "where the link leads").toEqual(
			["another.txt"],
		);
	});

	// Its open file's number is free once it is let go, and whatever
	// the process opens next may take it: nothing is asked of it after.
	it("says where it lies for as long as it is held", () => {
		const { dir } = places();

		const held = heldFolder(dir);
		const before = held?.lies();
		held?.close();

		expect(before, "while it is held").toBe(dir);
	});

	it.each([
		[
			"a link to a folder",
			(dir: string, elsewhere: string) => {
				renameSync(dir, `${dir}-moved`);
				symlinkSync(elsewhere, dir);
				return dir;
			},
		],
		[
			"a folder that lies past a link",
			(dir: string, elsewhere: string) => {
				mkdirSync(join(elsewhere, "below"));
				symlinkSync(elsewhere, join(dir, "linked"));
				return join(dir, "linked", "below");
			},
		],
		[
			"a file",
			(dir: string) => {
				writeFileSync(join(dir, "file"), "no folder\n");
				return join(dir, "file");
			},
		],
		["nothing at all", (dir: string) => join(dir, "missing")],
	])("is none where its path names %s", (_, at) => {
		const { dir, elsewhere } = places();

		const held = heldFolder(at(dir, elsewhere));
		held?.close();

		expect(held).toBeUndefined();
	});
});

describe("a folder held on a system that names no open file as a path", () => {
	it("is held by its name alone, and says so", () => {
		const { dir } = places();

		const held = heldFolder(dir, noOpenFiles());
		held?.close();

		expect(held).toMatchObject({ at: dir, byName: true });
		expect(held?.lies(), "where it lies").toBe(dir);
	});

	it("says where its name leads once that is elsewhere", () => {
		const { root, dir, elsewhere } = places();

		const held = heldFolder(dir, noOpenFiles());
		renameSync(dir, join(root, "app-moved"));
		symlinkSync(elsewhere, dir);

		expect(held?.lies(), "where its name leads").toBe(elsewhere);
	});

	it.each([
		[
			"a link to a folder",
			(dir: string, elsewhere: string) => {
				renameSync(dir, `${dir}-moved`);
				symlinkSync(elsewhere, dir);
				return dir;
			},
		],
		["nothing at all", (dir: string) => join(dir, "missing")],
	])("is none where its path names %s", (_, at) => {
		const { dir, elsewhere } = places();

		expect(heldFolder(at(dir, elsewhere), noOpenFiles())).toBeUndefined();
	});
});
