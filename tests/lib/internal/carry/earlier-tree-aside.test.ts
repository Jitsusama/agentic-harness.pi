/**
 * What becomes of a folder that was moved as a tree came to be put
 * aside and isn't the one judged the session's own: it goes back into
 * the folder it came out of, whatever that folder's name leads to by
 * then, and where it can't, that is said, and never as the session's
 * earlier tree. The instant before each rename is reached by a rename
 * that is told of first.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carryOf } from "../../../../lib/internal/carry/arrival-holds.ts";
import {
	asideUnready,
	NOT_JUDGED,
	notOwnEarlier,
	putAside,
	putBack,
} from "../../../../lib/internal/carry/earlier-tree.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import {
	NOT_HELD,
	OPEN_FILES,
} from "../../../../lib/internal/carry/held-folder.ts";
import { roomTree } from "../../../../lib/internal/carry/room-tree.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { SESSION } from "./support/arriving.ts";
import { exec, folder, removeAll } from "./support/machines.ts";
import { arriveOn, printOf, returningTo } from "./support/room.ts";

/** What is done as a rename is asked, before it is made; it may throw. */
const renaming = vi.hoisted(
	(): { before?: (from: string, to: string) => void } => ({}),
);
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		renameSync: ((from, to) => {
			renaming.before?.(String(from), String(to));
			return fs.renameSync(from, to);
		}) as typeof fs.renameSync,
	};
});

const made: string[] = [];
afterEach(() => {
	renaming.before = undefined;
	removeAll(made);
});

/** A folder nobody judged at a tree's place, and where trees are put aside. */
function placeTaken() {
	const trees = folder(made, "trees");
	const aside = join(trees, ".returned");
	mkdirSync(aside);
	const path = join(trees, "app", "src");
	mkdirSync(path, { recursive: true });
	writeFileSync(join(path, "theirs.txt"), "another's\n");
	const kept = join(aside, "app+src.earlier-7");
	return { trees, aside, path, kept };
}

/** Does `once` as something is renamed to `to`, the first time. */
function asItIsMovedTo(to: string, once: () => void): void {
	renaming.before = (_from, asked) => {
		if (asked !== to) return;
		renaming.before = undefined;
		once();
	};
}

/** Does `once` as what lies at `from` is renamed, the first time. */
function asItIsMovedFrom(from: string, once: () => void): void {
	renaming.before = (asked) => {
		if (asked !== from) return;
		renaming.before = undefined;
		once();
	};
}

/** Another's folder elsewhere, and the place's folder made a link to it. */
function linkedElsewhere(trees: string, path: string): string {
	const elsewhere = join(folder(made, "elsewhere"), "app");
	mkdirSync(join(elsewhere, "src"), { recursive: true });
	writeFileSync(join(elsewhere, "src", "another.txt"), "another's\n");
	renameSync(dirname(path), join(trees, "app-moved"));
	symlinkSync(elsewhere, dirname(path));
	return elsewhere;
}

/** A system that names no open file as a path, as `heldFolder` is told of one. */
const noOpenFiles = () => null;

/** Why a case skips where a folder can't be held open: only Linux names an open file as a path. */
const BY_NAME = "this system names no open file as a path";
const holdsOpen = OPEN_FILES !== null && existsSync(OPEN_FILES);

describe("a folder moved as a tree came to be put aside that isn't the one judged", () => {
	it("is put back where it stood, and nothing is put aside", () => {
		const { trees, aside, path } = placeTaken();

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({ refused: NOT_JUDGED });
		expect(readdirSync(path), "what stands at the place").toEqual([
			"theirs.txt",
		]);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	it("is put back where it is no folder at all, and said to be", () => {
		const { trees, aside, path } = placeTaken();
		renameSync(path, join(trees, "elsewhere"));
		writeFileSync(path, "a file where the tree stood\n");

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({ refused: NOT_JUDGED });
		expect(readFileSync(path, "utf8")).toBe("a file where the tree stood\n");
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	it("is named where it lies, where it couldn't be put back", () => {
		const { trees, aside, path, kept } = placeTaken();
		asItIsMovedFrom(kept, () => {
			throw new Error("EACCES: the disk won't have it back");
		});

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own, and it couldn't be put back, so it lies at ${kept}: EACCES: the disk won't have it back`,
			lies: kept,
		});
		expect(readdirSync(kept), "what lies there").toEqual(["theirs.txt"]);
		expect(existsSync(path), "anything at the place").toBe(false);
	});

	// The rename would take a folder from wherever the link leads, one
	// no fence may grant the session, so nothing is renamed at all.
	it("is not moved at all where the folder its place lies in leads elsewhere before the first rename", () => {
		const { trees, aside, path } = placeTaken();
		const elsewhere = linkedElsewhere(trees, path);
		const judged = standsAs(join(elsewhere, "src"));
		const renamed: string[] = [];
		renaming.before = (from) => renamed.push(from);

		const put = putAside(path, trees, aside, 7, judged ?? "");

		expect(put).toEqual({
			refused: `The folder its place lies in, ${dirname(path)}, ${NOT_HELD}, so the tree this session left there before isn't moved through it.`,
		});
		expect(renamed, "what it renamed").toEqual([]);
		expect(readdirSync(join(elsewhere, "src")), "where the link leads").toEqual(
			["another.txt"],
		);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	// A link put above the place between the two renames would take the
	// second wherever it leads: a folder written where no fence grants.
	it("goes back into the folder it came out of, not through a link put above the place by then, and that is said", ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const { trees, aside, path, kept } = placeTaken();
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		asItIsMovedFrom(kept, () => {
			renameSync(dirname(path), join(trees, "app-moved"));
			symlinkSync(elsewhere, dirname(path));
		});

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own. It was moved back into the folder it came out of, which lies at "${join(trees, "app-moved")}" by now, not at ${dirname(path)}.`,
		});
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
		expect(
			readdirSync(join(trees, "app-moved", "src")),
			"the folder it came out of",
		).toEqual(["theirs.txt"]);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	// A link put above the place between the look and the first rename
	// would have a folder taken from wherever it leads, one no fence
	// grants, and put where fenced commands write.
	it("takes nothing from where a link put above the place for the first rename leads, and is put back where it stood", ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const { trees, aside, path, kept } = placeTaken();
		let elsewhere = "";
		asItIsMovedTo(kept, () => {
			elsewhere = linkedElsewhere(trees, path);
			// The folder is back under its name by the second rename.
			asItIsMovedFrom(kept, () => {
				rmSync(dirname(path));
				renameSync(join(trees, "app-moved"), dirname(path));
			});
		});

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({ refused: NOT_JUDGED });
		expect(readdirSync(join(elsewhere, "src")), "where the link led").toEqual([
			"another.txt",
		]);
		expect(readdirSync(path), "what stands at the place").toEqual([
			"theirs.txt",
		]);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	it("is the one judged still where a link was put above the place for the rename, and nothing where that leads is moved", ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const { trees, aside, path, kept } = placeTaken();
		const judged = standsAs(path);
		let elsewhere = "";
		asItIsMovedTo(kept, () => {
			elsewhere = linkedElsewhere(trees, path);
		});

		const put = putAside(path, trees, aside, 7, judged ?? "");

		expect(put).toEqual({ at: kept });
		expect(readdirSync(kept), "what was put aside").toEqual(["theirs.txt"]);
		expect(readdirSync(join(elsewhere, "src")), "where the link led").toEqual([
			"another.txt",
		]);
	});

	// Only Linux names an open file as a path. Elsewhere the renames go
	// by the place's name, and one that led elsewhere by the second is
	// said.
	it("goes back by the place's name on a system that names no open file, and is said to lie wherever that led", () => {
		const { trees, aside, path, kept } = placeTaken();
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		asItIsMovedFrom(kept, () => {
			renameSync(dirname(path), join(trees, "app-moved"));
			symlinkSync(elsewhere, dirname(path));
		});

		const put = putAside(path, trees, aside, 7, "1:2:3", noOpenFiles());

		expect(put).toEqual({
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own. It was moved back by the name of its place, ${path}, which led elsewhere by then, so it lies wherever that name led and not where it stood.`,
		});
		expect(readdirSync(join(elsewhere, "src")), "where the name led").toEqual([
			"theirs.txt",
		]);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	it("is put back where it stood on such a system too, and refused through a link there", () => {
		const { trees, aside, path } = placeTaken();

		const put = putAside(path, trees, aside, 7, "1:2:3", noOpenFiles());
		const elsewhere = linkedElsewhere(trees, path);
		const linked = putAside(path, trees, aside, 8, "1:2:3", noOpenFiles());

		expect(put).toEqual({ refused: NOT_JUDGED });
		expect(linked).toEqual({
			refused: `The folder its place lies in, ${dirname(path)}, ${NOT_HELD}, so the tree this session left there before isn't moved through it.`,
		});
		expect(readdirSync(join(elsewhere, "src")), "where the link leads").toEqual(
			["another.txt"],
		);
	});

	it("is left aside where it is the one judged, under its place and the time", () => {
		const { trees, aside, path, kept } = placeTaken();
		const judged = standsAs(path);

		const put = putAside(path, trees, aside, 7, judged ?? "");

		expect(judged, "the folder judged").toEqual(expect.any(String));
		expect(put).toEqual({ at: kept });
		expect(readdirSync(kept)).toEqual(["theirs.txt"]);
	});
});

describe("a tree put aside that goes back, the carried one having found no place", () => {
	it("lies at its place again", () => {
		const { trees, aside, path, kept } = placeTaken();
		putAside(path, trees, aside, 7, standsAs(path) ?? "");

		const left = putBack(kept, path);

		expect(left, "what it says is left").toBeUndefined();
		expect(readdirSync(path)).toEqual(["theirs.txt"]);
		expect(readdirSync(aside), "what lies aside").toEqual([]);
	});

	// By its name alone, the session's own tree would land wherever a
	// link put above its place leads.
	it.each([
		["", undefined],
		[" on a system that names no open file", noOpenFiles],
	])(
		"stays aside, and is said to, where the folder its place lies in is a link by then%s",
		(_, open) => {
			const { trees, aside, path, kept } = placeTaken();
			putAside(path, trees, aside, 7, standsAs(path) ?? "");
			const elsewhere = join(folder(made, "elsewhere"), "app");
			mkdirSync(elsewhere);
			renameSync(dirname(path), join(trees, "app-moved"));
			symlinkSync(elsewhere, dirname(path));

			const left = putBack(kept, path, open?.());

			expect(left).toBe(
				`the tree this session left there before is kept whole at ${kept}, since the folder its place lies in, ${dirname(path)}, ${NOT_HELD}, and nothing is moved through it`,
			);
			expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
			expect(readdirSync(kept), "what lies aside").toEqual(["theirs.txt"]);
		},
	);

	// The folder is held from the look to the rename: a link put at its
	// name between the two takes the session's tree nowhere.
	it("goes into the folder that was looked at, though a link is put at that folder's name as it is moved", ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const { trees, aside, path, kept } = placeTaken();
		putAside(path, trees, aside, 7, standsAs(path) ?? "");
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		asItIsMovedFrom(kept, () => {
			renameSync(dirname(path), join(trees, "app-moved"));
			symlinkSync(elsewhere, dirname(path));
		});

		const left = putBack(kept, path);

		expect(left, "what it says is left").toBeUndefined();
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
		expect(
			readdirSync(join(trees, "app-moved", "src")),
			"the folder it came out of",
		).toEqual(["theirs.txt"]);
	});

	// A process on Linux that can't name its open files holds nothing:
	// by the name alone, a fenced command on a room turns where it goes.
	it("stays aside where open files should be named here and aren't", () => {
		const { trees, aside, path, kept } = placeTaken();
		putAside(path, trees, aside, 7, standsAs(path) ?? "");

		const left = putBack(kept, path, join(folder(made, "system"), "fd"));

		expect(left).toContain(`${dirname(path)}, ${NOT_HELD}, and nothing is`);
		expect(readdirSync(kept), "what lies aside").toEqual(["theirs.txt"]);
		expect(existsSync(path), "something stands at its place").toBe(false);
	});

	it("stays aside where the disk won't have it back, saying what the disk said", () => {
		const { trees, aside, path, kept } = placeTaken();
		putAside(path, trees, aside, 7, standsAs(path) ?? "");
		asItIsMovedFrom(kept, () => {
			throw new Error("EACCES: the disk won't have it back");
		});

		const left = putBack(kept, path);

		expect(left).toBe(
			`the tree this session left there before is kept whole at ${kept}, since it couldn't be put back: EACCES: the disk won't have it back`,
		);
	});
});

describe("the room's folder for trees put aside", () => {
	// A link at the folder it lies in would have it made, and a tree
	// then renamed, wherever that link leads.
	it("isn't ready where the folder it lies in is a link, and nothing is made where that leads", () => {
		const trees = folder(made, "trees");
		const elsewhere = folder(made, "elsewhere");
		const work = join(trees, ".pi-work");
		symlinkSync(elsewhere, work);

		const unready = asideUnready(join(work, ".returned"));

		expect(unready).toBe(
			`The room's folder for trees put aside lies past a link at ${work}, which would send what an arrival writes wherever it leads, so no tree is put aside through it.`,
		);
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
	});

	it("is made, with the folder it lies in, where neither stands", () => {
		const aside = join(folder(made, "trees"), ".pi-work", ".returned");

		expect(asideUnready(aside), "why it isn't ready").toBeUndefined();
		expect(readdirSync(aside), "what it holds").toEqual([]);
	});
});

// The move is held to the folder looked at before the tree was read.
// Asked about whichever stands there by then, the records could vouch
// for a folder swapped in for the asking and out again before the move.
describe("the folder a returning session's records are asked about", () => {
	it("is the one looked at before the tree was read, which the move is held to", async () => {
		const { room, from, tree } = await returningTo(made);
		const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
		if (handed === undefined) throw new Error("no tree was carried");
		const before = standsAs(tree);
		const seen: (string | undefined)[] = [];
		const notOwn = (one?: string) => {
			seen.push(one);
			return undefined;
		};

		await roomTree(
			exec,
			handed,
			from,
			tree,
			room,
			() => 60,
			() => undefined,
			notOwn,
		);

		expect(before, "the folder that stood there").toEqual(expect.any(String));
		expect(seen.at(-1), "what the last asking was handed").toBe(before);
	});

	it("isn't the session's own where the records name another folder than the one seen, whatever stands there as they are asked", async () => {
		const { room, records, from, tree, named } = await returningTo(made);
		const carry = carryOf(readHandover(doneFileOf(from, SESSION))?.at);
		const holding = {
			records,
			home: room.home,
			session: SESSION,
			...(carry === undefined ? {} : { carry }),
		};
		const asked = (seen?: string) =>
			notOwnEarlier(
				holding,
				named,
				tree,
				() => false,
				() => [],
				seen,
			);

		expect(carry, "the carry arriving").toEqual(expect.any(String));
		expect(
			asked(standsAs(tree)),
			"the folder its arrival made",
		).toBeUndefined();
		expect(asked("1:2:3")).toBe(
			"the work tool's records don't say an arrival made the folder that stands there, so it may be one put there since, which stays until a person moves it out of the place",
		);
	});
});

describe("a returning session's tree as another folder is moved in its stead and can't be put back", () => {
	it("says where that folder lies as stranded, never as the tree the session left", async () => {
		const back = await returningTo(made);
		const { room, from, tree, stood } = back;
		const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
		if (handed === undefined) throw new Error("no tree was carried");
		const moved = join(folder(made, "moved"), "src");

		const refused = await roomTree(
			exec,
			handed,
			from,
			tree,
			room,
			() => 60,
			() => {
				// Another folder takes the place once the tree is judged, and
				// what is moved from there can't be moved back.
				renameSync(tree, moved);
				mkdirSync(tree);
				writeFileSync(join(tree, "theirs.txt"), "another's\n");
				renaming.before = (asked) => {
					if (!asked.startsWith(room.aside)) return;
					throw new Error("EACCES: the disk won't have it back");
				};
				return undefined;
			},
			() => undefined,
		);

		const [kept, ...more] = readdirSync(room.aside);
		expect(more, "one folder lies aside").toEqual([]);
		const lies = join(room.aside, kept ?? "");
		expect(refused).toMatchObject({
			did: "refused",
			why: expect.stringContaining(
				`and it couldn't be put back, so it lies at ${lies}: EACCES: the disk won't have it back`,
			),
			stranded: lies,
		});
		expect(refused, "it isn't the session's tree").not.toHaveProperty(
			"earlier",
		);
		expect(readdirSync(lies), "what lies there").toEqual(["theirs.txt"]);
		expect(printOf(moved), "everything in the tree it left").toBe(stood);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	// It is another's folder, lying where nothing else says: an arrival
	// killed among its later trees has said no line of it yet.
	it("is told of at once by the arrival, before the line of its tree is said", async () => {
		const { room, records, from, tree } = await returningTo(made);
		const moved = join(folder(made, "moved"), "src");
		let asked = 0;
		const heard: unknown[] = [];

		const {
			whole,
			said,
			tree: line,
		} = await arriveOn(made, room, from, {
			records,
			// Asked last each time the tree is judged, as it is found and
			// again once the carried one is made: another folder takes the
			// place then, and what is moved from there can't be moved back.
			working: () => {
				asked += 1;
				if (asked !== 2) return [];
				renameSync(tree, moved);
				mkdirSync(tree);
				writeFileSync(join(tree, "theirs.txt"), "another's\n");
				renaming.before = (asked) => {
					if (!asked.startsWith(room.aside)) return;
					throw new Error("EACCES: the disk won't have it back");
				};
				return [];
			},
			moved: (told, lines) => heard.push({ told, lines }),
		});

		expect(whole, "it arrived whole").toBe(false);
		expect(line).toMatchObject({
			did: "refused",
			stranded: expect.stringContaining(room.aside),
		});
		expect(line, "it isn't the session's tree").not.toHaveProperty("earlier");
		expect(heard).toEqual([
			{ told: line, lines: said.findIndex((one) => one === line) },
		]);
	});
});
