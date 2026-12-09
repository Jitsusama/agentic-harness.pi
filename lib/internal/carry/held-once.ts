/**
 * One folder is one tree to a carry.
 *
 * The work tool's records name a tree by a path, and two of them may
 * spell one folder two ways. A cloud room's home reaches the trees its
 * sessions share through a link: an arrival files a tree as its done
 * file names it, under home, and a pi there reads its folder by its
 * real path, so the work tool files the tree it takes up as the link
 * leads (arrival-holds.ts). A carry that took each spelling for a tree
 * would bundle the folder twice, and name it once outside home, where
 * no machine puts a tree: a carry to another room was refused for it
 * before it began, and one to a desk arrived not whole, its session
 * already ended on the room.
 *
 * So what a carry takes is folded here by the folder each path leads
 * to. Where a folder is spelled more than once, the spelling under
 * home stands, since a done file names a tree from home and a room
 * takes one nowhere else; where several lie under home, or none, the
 * first as the records gave them. A path nothing stands at leads
 * nowhere and is no other tree's folder: it stays as it was spelled,
 * for what carries it to say it is gone (stays-here.ts).
 *
 * The folders are read as the carry begins. A link moved between that
 * and the carry's git is not seen, as no tree's place is.
 */

import { realpathSync } from "node:fs";
import { underHome, withinHome } from "./handover.ts";

/**
 * The folder `path` leads to, every link in it followed, or `path` as
 * it was spelled where nothing stands there or it can't be read.
 */
export function folderAt(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// Gone or out of reach: it is compared as it was named.
		return path;
	}
}

/**
 * The folder a tree named `path` leads to, whether it was named whole
 * or from `home` as a done file names one (`~/src/x`).
 */
export function folderNamed(path: string, home: string): string {
	return folderAt(underHome(path, home));
}

/** Whether `path`, as it is spelled, lies under `home`. */
function spelledUnder(path: string, home: string): boolean {
	return withinHome(path, home).startsWith("~");
}

/**
 * `trees` with each folder once, where it first came: of the paths
 * that lead to one folder, the first spelled under `home`, and else
 * the first.
 */
export function heldOnce(trees: readonly string[], home: string): string[] {
	const chosen = new Map<string, string>();
	for (const tree of trees) {
		const folder = folderAt(tree);
		const earlier = chosen.get(folder);
		if (
			earlier === undefined ||
			(!spelledUnder(earlier, home) && spelledUnder(tree, home))
		) {
			chosen.set(folder, tree);
		}
	}
	return [...chosen.values()];
}
