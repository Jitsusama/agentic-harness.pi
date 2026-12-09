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
 * A room's own work tool spells a tree only the second way. It cuts a
 * repository the room keeps a store of in those shared trees, and
 * records it by where it lies on the room's disk, outside home: each
 * session working in such a repository holds one of its own. Named so, a
 * carry to another room was refused for it before it began, though
 * that room makes a tree at that very place, so no such session could
 * leave a room at all. So a folder no record spells under home is
 * spelled here as home's link to the shared trees reaches it, where it
 * does, and the carry names it under home as it names one that came
 * so. A tree nowhere that link leads stays as its record spelled it,
 * and so does one in a hidden folder there: that is the room's own,
 * as the broker's trees are on a room whose home lies off its disk,
 * and no machine takes a tree by a hidden name, so spelled under home
 * it would pass the look before a carry and be refused once it had
 * arrived (room-takes.ts). So does one its record names through a
 * link, at its name or on the way down to it: a fenced command can
 * put a link at its own tree's name in the shared trees, and spelled
 * by where that leads the carry would name another session's place
 * as this one's tree. Only a record that spells each folder down from
 * the shared trees as it lies, and names nothing in them on its way to
 * them, is spelled by home's link; the cost is
 * that a tree recorded through a link of its own stays refused for a
 * room, as it was.
 *
 * The folders are read as the carry begins. A link moved between that
 * and the carry's git is not seen, as no tree's place is.
 */

import { realpathSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { ROOM_TREES_LINK } from "./arrival-place.ts";
import { underHome, withinHome } from "./handover.ts";

/** The folder `path` leads to, every link in it followed, where one stands. */
function leadsTo(path: string): string | undefined {
	try {
		return realpathSync(path);
	} catch {
		// Gone or out of reach: it leads nowhere that can be told.
		return undefined;
	}
}

/**
 * The folder `path` leads to, every link in it followed, or `path` as
 * it was spelled where nothing stands there or it can't be read.
 */
export function folderAt(path: string): string {
	return leadsTo(path) ?? path;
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

/** Whether a folder `path` lies in, however far up, leads to `folder` or into it. */
function liesIn(path: string, folder: string): boolean {
	for (let up = dirname(path); up !== dirname(up); up = dirname(up)) {
		const led = leadsTo(up);
		if (led === folder || led?.startsWith(`${folder}${sep}`)) return true;
	}
	return false;
}

/**
 * The tree at `path` as `home`'s link to a room's shared trees reaches
 * it; nothing where it is gone, home has no such folder, it lies
 * nowhere inside what that leads to, a folder down to it from there
 * is hidden, or `path` doesn't spell those folders as they lie.
 */
function reachedFromHome(path: string, home: string): string | undefined {
	const link = join(home, ...ROOM_TREES_LINK);
	const shared = leadsTo(link);
	const folder = leadsTo(path);
	if (shared === undefined || folder === undefined) return undefined;
	const inside = relative(shared, folder);
	// One rule says all three: the shared trees themselves are no folder
	// down, each way out of them begins with `..`, and a hidden folder
	// begins with a dot as well.
	const plain = inside
		.split(sep)
		.every((part) => part !== "" && !part.startsWith("."));
	// As it lies: the path ends in those very folders, so no link stands
	// at any of them; what it names above them leads to the shared
	// trees; and nothing it names above that does, or leads into them,
	// so it doesn't go down into them and back up by a link there.
	const above = path.slice(0, -inside.length - 1);
	const asItLies =
		path.endsWith(`${sep}${inside}`) &&
		leadsTo(above) === shared &&
		!liesIn(above, shared);
	return plain && asItLies ? join(link, inside) : undefined;
}

/**
 * `trees` with each folder once, where it first came: of the paths
 * that lead to one folder, the first spelled under `home`, and else
 * the first, spelled as home's link to a room's shared trees reaches
 * it where that does.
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
	return [...chosen.values()].map((tree) =>
		spelledUnder(tree, home) ? tree : (reachedFromHome(tree, home) ?? tree),
	);
}
