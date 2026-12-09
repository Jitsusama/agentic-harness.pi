/**
 * A file set aside under a second name while other calls set the same
 * file aside and the word it is moved on may be taken back: it always
 * has a name, and another file that took one of its names keeps it.
 */

import {
	existsSync,
	linkSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type SettingAside,
	setAsideNamed,
} from "../../../../lib/internal/carry/second-name.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const FILE = "s.done.json";
const ASIDE = "s.carry-dropped.json";

/** A folder holding the file to set aside, and what setting it aside needs. */
function standing(more: Partial<SettingAside> = {}) {
	const dir = folder(made, "second-name");
	const file = join(dir, FILE);
	const aside = join(dir, ASIDE);
	writeFileSync(file, "the carry's\n");
	const setting: SettingAside = {
		file,
		aside,
		meant: (path) => readFileSync(path, "utf8") === "the carry's\n",
		said: () => true,
		...more,
	};
	return { dir, file, aside, setting };
}

/** What the file at `path` holds, or nothing where none is there. */
const held = (path: string) =>
	existsSync(path) ? readFileSync(path, "utf8") : undefined;

describe("a file set aside under a second name", () => {
	it("stands under that name alone, with nothing else left beside it", () => {
		const { dir, file, aside, setting } = standing();

		expect(setAsideNamed(setting), "it was the file meant").toBe(true);

		expect(held(file), "under its first name").toBeUndefined();
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([ASIDE]);
	});

	it("stands as it was, under no second name, where it isn't the file meant", () => {
		const { dir, file, setting } = standing({ meant: () => false });

		expect(setAsideNamed(setting), "it was the file meant").toBe(false);

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	// What was named is judged, not what was read before: another file
	// may have the name by the time it is named again.
	it("judges the file it named, not the one that stood before", () => {
		const judged: string[] = [];
		const { dir, file, setting } = standing({
			meant: (path) => {
				judged.push(readFileSync(path, "utf8"));
				return false;
			},
			name: (from, to) => {
				writeFileSync(from, "a newer carry's\n");
				linkSync(from, to);
			},
		});

		setAsideNamed(setting);

		expect(judged).toEqual(["a newer carry's\n"]);
		expect(held(file)).toBe("a newer carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	it("keeps its first name where the word went before it was named again", () => {
		const { dir, file, setting } = standing({ said: () => false });

		expect(setAsideNamed(setting), "it was the file meant").toBe(true);

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	// Its node takes a word back once the done file is gone, too: the
	// word is read while the first name still stands, and once more
	// after that name went.
	it("reads the word under both names, and again once its first name went", () => {
		const stood: boolean[] = [];
		const { file, setting } = standing();

		setAsideNamed({
			...setting,
			said: () => {
				stood.push(existsSync(file));
				return true;
			},
		});

		expect(stood, "its first name, at each read of the word").toEqual([
			true,
			false,
		]);
	});

	it("has its first name again where the word went as that name was taken away", () => {
		const reads = [true, false];
		const { dir, file, setting } = standing({
			said: () => reads.shift() ?? false,
		});

		expect(setAsideNamed(setting), "it was the file meant").toBe(true);

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	it("takes the first name away where another call had just named it a second time", () => {
		const { dir, file, aside, setting } = standing();
		linkSync(file, aside);

		setAsideNamed(setting);

		expect(readdirSync(dir)).toEqual([ASIDE]);
	});
});

// Two starts of one session, or a start and the session still open,
// set one carry aside a moment apart while its node takes the word
// back. Each restores by a name of its own, so neither takes a name
// away on the strength of one the other is removing.
describe("a file two calls set aside as the word is taken back", () => {
	// The other read the word gone: it gave the file its first name
	// again and took the second away. This one read the word a moment
	// before that, and takes the first name away after.
	it("keeps a name where the other took the second name back before this one took the first away", () => {
		const reads = [true, false];
		const { dir, file, aside, setting } = standing();

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) rmSync(aside);
				return reads.shift() ?? false;
			},
		});

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	// A whole second call inside this one's first read of the word: it
	// finds the word gone and restores, and this one, which read the
	// word a moment before, goes on to take the first name away.
	it("keeps a name where a whole other call restored it between this one's two reads", () => {
		const reads = [true, false];
		const { dir, file, setting } = standing();

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2)
					setAsideNamed({ ...setting, said: () => false });
				return reads.shift() ?? false;
			},
		});

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	// The other restored the first name from its own and took the second
	// away, as this one's first name went.
	it("keeps a name where the other restored it as this one took the first name away", () => {
		const reads = [true, false];
		const { dir, file, aside, setting } = standing({
			said: () => reads.shift() ?? false,
		});

		setAsideNamed({
			...setting,
			unname: (path) => {
				rmSync(path);
				linkSync(aside, file);
				rmSync(aside);
			},
		});

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});
});

describe("a name another file has by the time it is taken away", () => {
	// A carry writes its done file by a rename into place, at any
	// moment: looked at and then removed, the name taken away could be
	// the newer carry's.
	it("stays that file's, where it took the first name since the file was named again", () => {
		const reads = [true, true];
		const { dir, file, aside, setting } = standing();
		const newer = join(dir, "newer");

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					// The same words, as a copy of the done file holds: only
					// which file it is tells them apart.
					writeFileSync(newer, "the carry's\n");
					renameSync(newer, file);
				}
				return reads.shift() ?? false;
			},
		});

		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
		expect(lstatSync(file).ino, "two files").not.toBe(lstatSync(aside).ino);
	});

	it("stays that file's, and the file keeps its second name, where the word went and a newer file has the first", () => {
		const reads = [true, false];
		const { dir, file, aside, setting } = standing({
			said: () => reads.shift() ?? false,
		});

		setAsideNamed({
			...setting,
			unname: (path) => {
				rmSync(path);
				writeFileSync(file, "a newer carry's\n");
			},
		});

		expect(held(file)).toBe("a newer carry's\n");
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});

	it("stays that file's, where it took the second name as the first was given back", () => {
		const reads = [true, false];
		const { dir, file, aside, setting } = standing();
		const other = join(dir, "other");

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 1) {
					writeFileSync(other, "another carry's, set aside\n");
					renameSync(other, aside);
				}
				return reads.shift() ?? false;
			},
		});

		expect(held(file)).toBe("the carry's\n");
		expect(held(aside)).toBe("another carry's, set aside\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});

	// A folder can't be named twice, so one found under the name is
	// moved back rather than linked.
	it("stays a folder's, where one took the first name since the file was named again", () => {
		const reads = [true, true];
		const { dir, file, aside, setting } = standing();

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					rmSync(file);
					mkdirSync(join(file, "held"), { recursive: true });
				}
				return reads.shift() ?? false;
			},
		});

		expect(existsSync(join(file, "held")), "the folder and what it holds").toBe(
			true,
		);
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});
});

describe("a second name another file already has", () => {
	// Two calls doing so a moment apart each take the earlier one's
	// place: removed first and then named, the second call's removal
	// would take the first call's fresh name.
	it("is taken in one step, the name never empty", () => {
		const there: boolean[] = [];
		const { dir, aside, setting } = standing();
		writeFileSync(aside, "an earlier carry's\n");

		setAsideNamed({
			...setting,
			name: (from, to) => {
				there.push(existsSync(aside));
				linkSync(from, to);
			},
		});

		expect(there, "a file under the second name, at each naming").toEqual([
			true,
			true,
			true,
		]);
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([ASIDE]);
	});

	it("throws, the file standing and no name of its own left, where that is a folder holding something", () => {
		const { dir, file, aside, setting } = standing();
		mkdirSync(join(aside, "held"), { recursive: true });

		expect(() => setAsideNamed(setting)).toThrow(/EISDIR|ENOTEMPTY|EEXIST/);

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});

	it("throws where the file is gone, naming nothing", () => {
		const { dir, file, setting } = standing();
		rmSync(file);

		expect(() => setAsideNamed(setting)).toThrow(/ENOENT/);

		expect(readdirSync(dir)).toEqual([]);
	});
});
