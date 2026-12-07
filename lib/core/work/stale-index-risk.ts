/**
 * What stands in a tree where bringing its index up to its branch
 * would write, which git itself says nothing of: the look
 * `stale-index.ts` takes before it lets git bring one up.
 */

import { lstatSync, readdirSync, type Stats } from "node:fs";
import { dirname, resolve } from "node:path";

/** What is at `path`, a link there not followed, or why nothing can be seen. */
function found(path: string): Stats | "nothing" | "under a file" {
	try {
		return lstatSync(path);
	} catch (error) {
		const code =
			typeof error === "object" && error !== null
				? Reflect.get(error, "code")
				: undefined;
		if (code === "ENOENT") return "nothing";
		if (code === "ENOTDIR") return "under a file";
		throw error;
	}
}

/** What stands at `path`: a folder, something else, or nothing that can be seen. */
function standing(
	path: string,
): "folder" | "other" | "nothing" | "under a file" {
	const there = found(path);
	if (typeof there === "string") return there;
	return there.isDirectory() ? "folder" : "other";
}

/**
 * The first link on the way to `path` from `top`, named from the
 * top, or nothing. `known` keeps what each folder asked of answered,
 * since the files of one folder are asked of one after another.
 */
function linkAbove(
	top: string,
	path: string,
	known: Map<string, string | undefined>,
): string | undefined {
	const above = dirname(path);
	if (above === ".") return undefined;
	if (known.has(above)) return known.get(above);
	let link = linkAbove(top, above, known);
	if (link === undefined) {
		const there = found(resolve(top, above));
		if (typeof there !== "string" && there.isSymbolicLink()) link = above;
	}
	known.set(above, link);
	return link;
}

/**
 * What bringing the index at `top` up would put back or write over,
 * where git itself says nothing: of the paths that differ between
 * the index and the branch, the `held` ones that are `gone` from the
 * tree, which would come back, and those the tree holds no file for
 * that have something `inTheWay`, which would be written over. A
 * path under a file is in the way unless that file is one the tree
 * holds, which git judges as any other it holds. A file the branch
 * takes away may be gone here as well, so those are told apart by
 * asking the branch. Beside them, what git does speak of but the
 * tree's holder can't mend by the way a refusal of git's names: the
 * `held` ones `turned` to a folder. And the `links` on the way to
 * any of the paths, which git takes away to make a folder of its own
 * and a look at the path would follow.
 *
 * Left to git, which loses nothing there: a link the tree holds and
 * all below it, and a folder no file stands in but ones the tree
 * holds. Each was tried against git 2.56: it takes a held link away
 * and leaves what it pointed at, and refuses a link that isn't the
 * one the index has.
 *
 * Only what git is `sure` to hold against the tree counts as held
 * for those: a file or a link of the index that differs from the
 * branch by its own name. Git lists more as held and holds none of
 * it against what stands there (each tried against git 2.56): at a
 * submodule's entry it looks at nothing, and takes a file or a link
 * standing there away at exit 0; a file only meant to be added has
 * no words in the index, and git keeps its folder and leaves the
 * branch's file out, so a commit would take that file away; where
 * the branch has an empty file of its name, git leaves the index
 * as it was with no word, whatever stands there and whatever git
 * was told to assume of it. A diff against the branch reads such
 * an entry as none, so one listed where that diff has none is one,
 * `onlyMeant`: where the branch has a file of its name it is
 * refused as `meant` before anything is looked at, under whatever
 * mark git lists it, since with the skip bit on it git lists it as
 * one the tree doesn't hold and does the same.
 * What git does with such an entry doesn't turn on what stands: with
 * its file gone, or its folder, or the skip bit on it, the branch's
 * file is left out all the same. So a path the branch made a file
 * has an entry `below` it wherever the index lists one there that
 * isn't among the `named`: those the diff named itself that are no
 * submodule's and read as text. A name
 * that isn't text reads alike for two files, so it is never sure.
 *
 * At a submodule the branch moved on, one of `modules`, a folder is
 * what git leaves standing and nothing is what a seat may leave:
 * git keeps the folder with all in it and makes an empty one where
 * none stands. One checked out there is `filled`: git brings
 * nothing up inside it, and a record's own staging would put its
 * entry back to the commit it stands at, the branch's move undone.
 * Something else standing there is in the way. A file standing
 * where a folder above it was, git refuses. Where the branch made
 * the submodule a file or a link it is none of `modules`: git takes
 * a folder standing there away with all in it, exit 0, no word
 * (each tried against git 2.56).
 *
 * A file the sparse checkout skips is looked at as any other: a skip
 * bit set by hand on a file the patterns take in is cleared as the
 * index is brought up, and git then writes the file, taking a link
 * above it away with no word. One the branch left alone isn't
 * asked about: git clears its bit and writes nothing there, a link
 * above it kept. A name that differs from a held one by case alone
 * is looked at as any other too, which only git's own setting could
 * tell from another file.
 *
 * A folder with a file in it the tree doesn't hold is not left to
 * git: under a sparse checkout git says it "would lose untracked
 * files", exits 0 and takes the folder away with the file, and one
 * it ignores goes with no word (tried against git 2.56).
 */
export function atRisk(
	top: string,
	differing: readonly string[],
	held: ReadonlySet<string>,
	sure: ReadonlySet<string>,
	modules: ReadonlySet<string>,
	listed: ReadonlySet<string>,
	named: ReadonlySet<string>,
	onlyMeant: ReadonlySet<string>,
): {
	gone: string[];
	turned: string[];
	inTheWay: string[];
	links: string[];
	filled: string[];
	below: string[];
	meant: string[];
} {
	const listsOnlyNamed = (path: string): boolean => {
		const under = `${path}/`;
		for (const one of listed) {
			if (one.startsWith(under) && !named.has(one)) return false;
		}
		return true;
	};
	const holdsOnlyHeld = (path: string): boolean => {
		try {
			return readdirSync(resolve(top, path), { withFileTypes: true }).every(
				(entry) => {
					const below = `${path}/${entry.name}`;
					return entry.isDirectory() ? holdsOnlyHeld(below) : sure.has(below);
				},
			);
		} catch {
			// A folder that can't be read may hold anything.
			return false;
		}
	};
	const gone: string[] = [];
	const turned: string[] = [];
	const inTheWay: string[] = [];
	const filled: string[] = [];
	const below: string[] = [];
	const meant: string[] = [];
	const links = new Set<string>();
	const known = new Map<string, string | undefined>();
	for (const path of differing) {
		if (onlyMeant.has(path)) {
			meant.push(path);
			continue;
		}
		const link = linkAbove(top, path, known);
		if (link !== undefined) {
			if (!sure.has(link)) links.add(link);
			continue;
		}
		const there = standing(resolve(top, path));
		if (modules.has(path)) {
			if (there === "other") inTheWay.push(path);
			else if (
				there === "folder" &&
				standing(resolve(top, path, ".git")) !== "nothing"
			) {
				filled.push(path);
			}
		} else if (held.has(path)) {
			if (there === "folder") turned.push(path);
			else if (there !== "other") gone.push(path);
			else if (!sure.has(path)) inTheWay.push(path);
		} else if (there === "under a file") {
			let above = dirname(path);
			while (
				above !== "." &&
				standing(resolve(top, above)) === "under a file"
			) {
				above = dirname(above);
			}
			if (!sure.has(above)) inTheWay.push(path);
		} else if (there === "other") inTheWay.push(path);
		else if (!listsOnlyNamed(path)) below.push(path);
		else if (there === "folder" && !holdsOnlyHeld(path)) inTheWay.push(path);
	}
	return { gone, turned, inTheWay, links: [...links], filled, below, meant };
}
