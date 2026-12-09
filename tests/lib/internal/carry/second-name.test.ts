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
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	NameSwapped,
	NeverNamed,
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

/** What a naming that the disk refuses with `code` throws. */
const refused = (code: string) =>
	Object.assign(new Error(`${code}: link`), { code });

/**
 * A file outside the folder, holding what the carry's does, as one a
 * link there could lead to; and how many names it has.
 */
function hidden() {
	const path = join(folder(made, "hidden"), "key");
	writeFileSync(path, "the carry's\n");
	return { path, names: () => lstatSync(path).nlink };
}

/** Names a file again as a system does that follows a link to what it leads to. */
const following = (from: string, to: string) =>
	linkSync(realpathSync(from), to);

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

	// Judged by its first name, the file named would be left with no
	// name at all once the call's own went.
	it("is set aside by the name the call gave it, where another file took its first name just after", () => {
		let named = 0;
		const { dir, file, aside, setting } = standing({
			name: (from, to) => {
				linkSync(from, to);
				named += 1;
				if (named > 1) return;
				const newer = join(dir, "newer");
				writeFileSync(newer, "a newer carry's\n");
				renameSync(newer, file);
			},
		});

		expect(setAsideNamed(setting), "it was the file meant").toBe(true);

		expect(held(aside)).toBe("the carry's\n");
		expect(held(file), "the newer file keeps the name").toBe(
			"a newer carry's\n",
		);
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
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

	it("throws, the file standing under its first name alone, where the disk won't name it a second time", () => {
		const { dir, file, aside, setting } = standing();

		expect(() =>
			setAsideNamed({
				...setting,
				name: (from, to) => {
					if (to === aside) throw refused("EPERM");
					linkSync(from, to);
				},
			}),
		).toThrow(/EPERM/);

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});
});

// Naming a link again names what it leads to on some systems, so a
// link under the first name would have a file anywhere on the disk
// named in this folder, where a fenced command reads it.
describe("a link under the first name", () => {
	it("is left as it is, and nothing is named, though it leads to what reads as the file meant", () => {
		const { dir, file, setting } = standing();
		const { path, names } = hidden();
		rmSync(file);
		symlinkSync(path, file);

		expect(setAsideNamed(setting), "it was the file meant").toBe(false);

		expect(lstatSync(file).isSymbolicLink(), "the link stands").toBe(true);
		expect(readdirSync(dir)).toEqual([FILE]);
		expect(names(), "names of the file it leads to").toBe(1);
	});

	it("has the file it leads to named no longer than the look after, where it took the name as the file was named", () => {
		const { path, names } = hidden();
		const { dir, file, setting } = standing({
			name: (from, to) => {
				rmSync(from);
				symlinkSync(path, from);
				following(from, to);
			},
		});

		expect(setAsideNamed(setting), "it was the file meant").toBe(false);

		expect(lstatSync(file).isSymbolicLink(), "the link stands").toBe(true);
		expect(readdirSync(dir)).toEqual([FILE]);
		expect(names(), "names of the file it leads to").toBe(1);
	});

	// Moved away with the name and found another's, it is moved back:
	// named back, the file it leads to would keep that name for good.
	it("is moved back, the file it leads to never named, where it took the name since the file was named again", () => {
		const reads = [true, true];
		const { path, names } = hidden();
		const { dir, file, aside, setting } = standing({ name: following });

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					rmSync(file);
					symlinkSync(path, file);
				}
				return reads.shift() ?? false;
			},
		});

		expect(lstatSync(file).isSymbolicLink(), "the link stands").toBe(true);
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
		expect(names(), "names of the file it leads to").toBe(1);
	});
});

// The call's own name lies in the folder too. A link put over it once
// had the file it leads to named there for good, with nothing said.
// So it is looked at before each of the four namings made from it.
describe("a link put over the call's own name for the file", () => {
	/** Puts a link to `path` over the name a call in `dir` gave the file. */
	function swapped(dir: string, path: string): void {
		const own = readdirSync(dir).find((name) =>
			/^s\.carry-dropped\.json\.[0-9a-f-]{36}$/u.test(name),
		);
		if (own === undefined) throw new Error("the call has no name of its own");
		rmSync(join(dir, own));
		symlinkSync(path, join(dir, own));
	}
	const ENDED = /no longer names it, so nothing more was named from it$/u;

	it("has the file it leads to never named the second name, put there while the file was judged", () => {
		const { path, names } = hidden();
		const { dir, file, setting } = standing({ name: following });

		expect(() =>
			setAsideNamed({
				...setting,
				meant: () => {
					swapped(dir, path);
					return true;
				},
			}),
		).toThrow(ENDED);

		expect(held(file), "under its first name").toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
		expect(names(), "names of the file it leads to").toBe(1);
	});

	// Another file has the second name, so the file is named beside it
	// and renamed over it: the naming after the one that found it there.
	it("has the file it leads to never renamed over another file's second name, put there once that was found", () => {
		const { path, names } = hidden();
		const { dir, file, aside, setting } = standing();
		writeFileSync(aside, "another's\n");

		expect(() =>
			setAsideNamed({
				...setting,
				name: (from, to) => {
					if (to === aside) swapped(dir, path);
					following(from, to);
				},
			}),
		).toThrow(NameSwapped);

		expect(held(file), "under its first name").toBe("the carry's\n");
		expect(held(aside), "the other file's name").toBe("another's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
		expect(names(), "names of the file it leads to").toBe(1);
	});

	// Its first name is gone by then, so the file is left under its
	// second alone, which the kind thrown lets a caller say.
	it("has the file it leads to never given the first name back, put there as the word went", () => {
		const reads = [true];
		const { path, names } = hidden();
		const { dir, aside, setting } = standing({ name: following });

		expect(() =>
			setAsideNamed({
				...setting,
				said: () => {
					if (reads.length === 0) swapped(dir, path);
					return reads.shift() ?? false;
				},
			}),
		).toThrow(NameSwapped);

		expect(held(aside), "under its second name").toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([ASIDE]);
		expect(names(), "names of the file it leads to").toBe(1);
	});

	// Another call took the second name away meanwhile, so this one
	// would give the file its first again as it ends.
	it("has the file it leads to never named as the call ends, put there once both names went", () => {
		const reads = [true, true];
		const { path, names } = hidden();
		const { dir, aside, setting } = standing({ name: following });

		expect(() =>
			setAsideNamed({
				...setting,
				said: () => {
					if (reads.length === 1) {
						rmSync(aside);
						swapped(dir, path);
					}
					return reads.shift() ?? false;
				},
			}),
		).toThrow(NameSwapped);

		expect(readdirSync(dir)).toEqual([]);
		expect(names(), "names of the file it leads to").toBe(1);
	});

	// Its own name removed says the same as one swapped: nothing there
	// is the file any more.
	it("ends the same where the call's own name is gone, and no link there", () => {
		const { dir, file, setting } = standing();

		expect(() =>
			setAsideNamed({
				...setting,
				meant: (own) => {
					rmSync(own);
					return true;
				},
			}),
		).toThrow(NameSwapped);

		expect(held(file), "under its first name").toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});
});

// Nothing was named then, so a person's rename by hand is the very
// move that failed: a caller tells that apart by the kind thrown.
describe("a file the disk won't name a second time", () => {
	it("stands as it did, the call saying what the naming said, as its own kind", () => {
		const { dir, file, setting } = standing({
			name: () => {
				throw refused("EPERM");
			},
		});

		let thrown: unknown;
		try {
			setAsideNamed(setting);
		} catch (error) {
			// Looked at below.
			thrown = error;
		}

		expect(thrown).toBeInstanceOf(NeverNamed);
		expect((thrown as Error).message).toBe("EPERM: link");
		expect(held(file), "under its first name").toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	// Named once, a later naming that fails is no such thing: the file
	// has a name of the call's by then, and the second may stand.
	it("throws what the disk said, as no kind of its own, where a later naming fails", () => {
		let named = 0;
		const { setting } = standing({
			name: (from, to) => {
				named += 1;
				if (named > 1) throw refused("EPERM");
				linkSync(from, to);
			},
		});

		let thrown: unknown;
		try {
			setAsideNamed(setting);
		} catch (error) {
			// Looked at below.
			thrown = error;
		}

		expect(thrown).not.toBeInstanceOf(NeverNamed);
		expect((thrown as Error).message).toBe("EPERM: link");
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

	// The word went and was said again between the two calls' reads:
	// the other read it gone and took the second name away, and this
	// one read it standing, twice, and took the first.
	it("keeps a name where the other took the second name away as this one, reading the word said again, took the first", () => {
		const { dir, file, aside, setting } = standing();

		setAsideNamed({
			...setting,
			unname: (path) => {
				rmSync(path);
				rmSync(aside);
			},
		});

		expect(held(file)).toBe("the carry's\n");
		expect(readdirSync(dir)).toEqual([FILE]);
	});

	it("keeps its second name where the other took that away and a newer file has the first by then", () => {
		const { dir, file, aside, setting } = standing();

		setAsideNamed({
			...setting,
			unname: (path) => {
				rmSync(path);
				rmSync(aside);
				writeFileSync(file, "a newer carry's\n");
			},
		});

		expect(held(file)).toBe("a newer carry's\n");
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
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

	// The other call read the word gone and gave the file its first
	// name back from its own, into the place this call had just moved
	// the newer carry's done file out of: removed for that, the newer
	// carry's file would stand nowhere.
	it("stays that file's, where another call gave the file its first name back as this one moved the newer file away", () => {
		const reads = [true, false];
		const { dir, file, aside, setting } = standing();
		const newer = join(dir, "newer");

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					writeFileSync(newer, "a newer carry's\n");
					renameSync(newer, file);
				}
				return reads.shift() ?? false;
			},
			name: (from, to) => {
				if (to === file && from.endsWith(".taken")) {
					linkSync(aside, file);
					rmSync(aside);
				}
				linkSync(from, to);
			},
		});

		expect(held(file)).toBe("a newer carry's\n");
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});

	// A carry newer still placed its done file as the newer one was
	// moved away: the newest keeps the name, as it would have taken it
	// from the one before.
	it("makes way for a third file that has the name by the time it is given back", () => {
		const reads = [true, true];
		const { dir, file, aside, setting } = standing();
		const newer = join(dir, "newer");

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					writeFileSync(newer, "a newer carry's\n");
					renameSync(newer, file);
				}
				return reads.shift() ?? false;
			},
			name: (from, to) => {
				if (to === file && from.endsWith(".taken"))
					writeFileSync(file, "the newest carry's\n");
				linkSync(from, to);
			},
		});

		expect(held(file)).toBe("the newest carry's\n");
		expect(held(aside)).toBe("the carry's\n");
		expect(readdirSync(dir).sort()).toEqual([ASIDE, FILE].sort());
	});

	// Removed for that, the newer carry's done file would stand nowhere:
	// what a disk won't name there again is moved back.
	it("stays that file's, where the disk won't name the newer file there again", () => {
		const reads = [true, true];
		const { dir, file, aside, setting } = standing();
		const newer = join(dir, "newer");

		setAsideNamed({
			...setting,
			said: () => {
				if (reads.length === 2) {
					writeFileSync(newer, "a newer carry's\n");
					renameSync(newer, file);
				}
				return reads.shift() ?? false;
			},
			name: (from, to) => {
				if (to === file && from.endsWith(".taken")) throw refused("EPERM");
				linkSync(from, to);
			},
		});

		expect(held(file)).toBe("a newer carry's\n");
		expect(held(aside)).toBe("the carry's\n");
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

	// The file that had the second name went as this call found it
	// there: read as this call's own under that name, the file would be
	// left with no second name and its first taken away.
	it("is taken all the same where the file that had it went as it was found there", () => {
		const { dir, aside, setting } = standing();
		writeFileSync(aside, "an earlier carry's\n");
		let found = false;

		setAsideNamed({
			...setting,
			name: (from, to) => {
				if (to === aside && !found) {
					found = true;
					rmSync(aside);
					throw refused("EEXIST");
				}
				linkSync(from, to);
			},
		});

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
