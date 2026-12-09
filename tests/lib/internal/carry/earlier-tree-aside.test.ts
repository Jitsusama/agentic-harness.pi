/**
 * What becomes of a folder that was moved as a tree came to be put
 * aside and isn't the one judged the session's own: it goes back by
 * the place's name, and where it can't, or the name leads elsewhere by
 * then, that is said, and never as the session's earlier tree. The
 * instant between the two renames is reached by a rename that is told
 * of first.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	NOT_JUDGED,
	putAside,
} from "../../../../lib/internal/carry/earlier-tree.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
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

describe("a folder moved as a tree came to be put aside that isn't the one judged", () => {
	it("is put back by the place's name, and nothing is put aside", () => {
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
		asItIsMovedTo(path, () => {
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
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(join(elsewhere, "src"), { recursive: true });
		writeFileSync(join(elsewhere, "src", "another.txt"), "another's\n");
		renameSync(dirname(path), join(trees, "app-moved"));
		symlinkSync(elsewhere, dirname(path));
		const judged = standsAs(join(elsewhere, "src"));
		const renamed: string[] = [];
		renaming.before = (from) => renamed.push(from);

		const put = putAside(path, trees, aside, 7, judged ?? "");

		expect(put).toEqual({
			refused: `The folder its place lies in, ${dirname(path)}, leads elsewhere by now, so the tree this session left there before isn't moved through it.`,
		});
		expect(renamed, "what it renamed").toEqual([]);
		expect(readdirSync(join(elsewhere, "src")), "where the link leads").toEqual(
			["another.txt"],
		);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
	});

	// A link put above the place between the two renames takes the
	// second wherever it leads.
	it("is said to lie elsewhere where the place's name led elsewhere by the time it was put back", () => {
		const { trees, aside, path } = placeTaken();
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		asItIsMovedTo(path, () => {
			renameSync(dirname(path), join(trees, "app-moved"));
			symlinkSync(elsewhere, dirname(path));
		});

		const put = putAside(path, trees, aside, 7, "1:2:3");

		expect(put).toEqual({
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own. It was moved back by the name of its place, ${path}, which led elsewhere by then, so it lies wherever that name led and not where it stood.`,
		});
		expect(readdirSync(join(elsewhere, "src")), "where the name led").toEqual([
			"theirs.txt",
		]);
		expect(readdirSync(aside), "what was put aside").toEqual([]);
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
			() => {
				// Another folder takes the place once the tree is judged, and
				// what is moved from there can't be moved back.
				renameSync(tree, moved);
				mkdirSync(tree);
				writeFileSync(join(tree, "theirs.txt"), "another's\n");
				renaming.before = (asked, to) => {
					if (to !== tree || !asked.startsWith(room.aside)) return;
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
				renaming.before = (asked, to) => {
					if (to !== tree || !asked.startsWith(room.aside)) return;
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
