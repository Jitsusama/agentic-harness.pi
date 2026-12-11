/**
 * Whether the tree a sprout's seat runs in is still the one a start
 * made again on its room would take, and whether a folder lies in
 * such a tree at all.
 *
 * A seat a sprout started on a room runs in a tree cut under the
 * sprout's name, and its room cuts that tree again before every start
 * of its hold, the first and each one made again. The cut takes a
 * tree that stands on the branch of that name as it is, and refuses
 * one that stands on another branch or on none, since it may hold
 * another session's work; the start then begins outside the tree,
 * where pi asks whether to fork the conversation and nobody answers.
 * On 9 December a seat that had checked a change out for review quit
 * for a laid harness and came back so, twice, and a session of the
 * person's own stood on a work branch with the same start ahead of it.
 *
 * So a seat asks for no start where the tree nearest beneath the
 * folder named for its sprout, on the way to the folder it runs in,
 * stands anywhere but on that name's branch; nor where what it stands
 * on can't be read, which a tree that can't be opened, one whose
 * branches are kept as a table, and a HEAD that is no small file all
 * are. A folder no sprout's name leads to is no such tree, and a
 * sprout's folder with no tree beneath it is cut afresh.
 *
 * A room whose cut takes a tree that has moved says so
 * ({@link CUT_TAKES_MOVED_ENV}). That cut still refuses a tree that no
 * longer holds the branch of its sprout's name, since nothing then
 * says the tree is the sprout's, so there the seat looks for that
 * branch alone, where a tree keeps its branches: a file of its name,
 * or a line of the packed ones.
 *
 * Not seen. A start that brought a name of its own, since no shape
 * tells such a name from any other folder's: nothing here stays it,
 * and it asks only where its room says where a start made again
 * begins (begins-held.ts). A seat a carry
 * brought into a folder under a sprout's name is judged by that tree
 * though its hold enters another. And a seat that parks asks nothing
 * of its tree, though its wake is cut the same way.
 */

import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readSync,
	statSync,
} from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { FRESH_NAME } from "../../mesh/sprout.ts";
import { isGone } from "../files/errno.ts";

/** Set to `1` by a room whose cut takes a sprout's tree on any branch. */
export const CUT_TAKES_MOVED_ENV = "PI_ROOM_CUT_TAKES_MOVED";

/**
 * A folder named for a sprout: the name a start is given where it
 * brings none, alone or after what its room puts before it.
 */
const NAMED_FOR_A_SPROUT = new RegExp(`(?:^|-)(${FRESH_NAME})$`, "u");

/** The branch a HEAD names, where it names one. */
const ON_A_BRANCH = /^ref: refs\/heads\/(\S+)$/u;

/** What a branch's own file holds: the commit it stands at. */
const A_COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;

/** What a HEAD names where its tree keeps its branches as a table. */
const KEPT_AS_A_TABLE = ".invalid";

/** Where a tree whose own folder is kept elsewhere says it is kept. */
const KEPT_AT = /^gitdir: (.+)/u;

/** The most a HEAD, or a file that says where a tree is kept, holds. */
const SMALL_BYTES = 4096;

/** The most of a tree's packed branches read to find one. */
const PACKED_BYTES = 16 * 1024 * 1024;

/** The most of a branch's name said. */
const NAME_MOST = 80;

/** Opened to read without waiting on whatever lies there. */
const AT_ONCE = constants.O_RDONLY | constants.O_NONBLOCK;

/**
 * Why a start made again would not take the tree `folder` lies in, or
 * nothing where it would or no sprout's tree holds it.
 */
export function treeMoved(
	folder: string | undefined,
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	// A path that isn't whole is another check's to refuse (laid.ts).
	if (folder === undefined || !isAbsolute(folder)) return undefined;
	const parts = folder.split(sep);
	// The outermost such folder is the one its room cut the tree under.
	const at = parts.findIndex((part) => NAMED_FOR_A_SPROUT.test(part));
	const name = NAMED_FOR_A_SPROUT.exec(parts[at] ?? "")?.[1];
	if (name === undefined) return undefined;
	const unread = `its tree was cut as ${name}, and what it stands on can't be read, so whether a start made again would take it can't be told`;
	const untaken =
		"which a start made again would not take, and would begin outside it";
	// The tree nearest beneath it, on the way to the folder: one cloned
	// further in is no tree of its room's cutting.
	for (let depth = at + 1; depth <= parts.length; depth++) {
		const kept = keptAt(parts.slice(0, depth).join(sep));
		if (kept === undefined) continue;
		const head = kept === null ? null : small(join(kept, "HEAD"));
		if (kept === null || typeof head !== "string") return unread;
		// Its whole word: more after a branch's name names no branch.
		const branch = ON_A_BRANCH.exec(head.trimEnd())?.[1];
		if (branch === KEPT_AS_A_TABLE) return unread;
		if (branch === name) return undefined;
		if (env[CUT_TAKES_MOVED_ENV] !== "1") {
			return `its tree was cut as ${name} and stands on ${said(branch)}, ${untaken}`;
		}
		const holds = holdsBranch(kept, name);
		if (holds === null) return unread;
		return holds
			? undefined
			: `its tree was cut as ${name} and holds no branch of that name, ${untaken}`;
	}
	return undefined;
}

/**
 * Whether `folder` lies in a tree cut under a sprout's name: a tree
 * stands beneath the folder named for its sprout, on the way to it.
 * Its room's cut names such a tree as where a start made again
 * begins; a sprout's folder with no tree beneath names none.
 */
export function inSproutsTree(folder: string | undefined): boolean {
	if (folder === undefined || !isAbsolute(folder)) return false;
	const parts = folder.split(sep);
	const at = parts.findIndex((part) => NAMED_FOR_A_SPROUT.test(part));
	if (at < 0) return false;
	for (let depth = at + 1; depth <= parts.length; depth++) {
		const kept = keptAt(parts.slice(0, depth).join(sep));
		// One that says a tree is there and not where is none to begin in.
		if (kept !== undefined) return kept !== null;
	}
	return false;
}

/** A branch's name as it is said: so far and no further, or that none is. */
function said(branch: string | undefined): string {
	if (branch === undefined) return "no branch";
	return branch.length > NAME_MOST
		? `${branch.slice(0, NAME_MOST)}...`
		: branch;
}

/**
 * Where the tree rooted at `root` keeps what it stands on; nothing
 * where no tree is rooted there, and null where something says one is
 * and it can't be told where.
 */
function keptAt(root: string): string | null | undefined {
	const dot = join(root, ".git");
	let folder: boolean;
	try {
		folder = statSync(dot).isDirectory();
	} catch (error) {
		// Nothing there is no tree; anything else is one that won't open.
		return isGone(error) ? undefined : null;
	}
	if (folder) return dot;
	const says = small(dot);
	const kept = typeof says === "string" ? KEPT_AT.exec(says)?.[1]?.trim() : "";
	if (kept === undefined || kept === "") return null;
	return isAbsolute(kept) ? kept : join(root, kept);
}

/**
 * Whether the tree kept at `kept` holds the branch `name`, as a file
 * of its name or a line of its packed ones, beside another tree's
 * where it says its branches are kept there; null where it can't be
 * told.
 */
function holdsBranch(kept: string, name: string): boolean | null {
	const beside = small(join(kept, "commondir"));
	if (beside === null) return null;
	const at = beside === undefined ? "" : beside.trim();
	const common = isAbsolute(at) ? at : join(kept, at);
	// A file of its name that holds no commit is no branch git would
	// find, and a folder of that name holds longer names, so none.
	const loose = small(join(common, "refs", "heads", name));
	if (typeof loose === "string") {
		return A_COMMIT.test(loose.trimEnd()) ? true : null;
	}
	if (loose === null && !isFolder(join(common, "refs", "heads", name))) {
		return null;
	}
	const packed = small(join(common, "packed-refs"), PACKED_BYTES);
	if (packed === null) return null;
	const line = ` refs/heads/${name}`;
	return (
		packed !== undefined &&
		(packed.includes(`${line}\n`) || packed.endsWith(line))
	);
}

/** Whether a folder lies at `path`. */
function isFolder(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

/**
 * What the file at `path` reads, where it is a file of no more than
 * `most` bytes; nothing where nothing is there, and null where what
 * is there is no such file or can't be read. Opened without waiting,
 * so a pipe laid there holds no reader.
 */
function small(path: string, most = SMALL_BYTES): string | null | undefined {
	let file: number;
	try {
		file = openSync(path, AT_ONCE);
	} catch (error) {
		return isGone(error) ? undefined : null;
	}
	try {
		const lies = fstatSync(file);
		if (!lies.isFile() || lies.size > most) return null;
		const read = Buffer.alloc(lies.size);
		return read.toString("utf8", 0, readSync(file, read, 0, lies.size, 0));
	} catch {
		return null;
	} finally {
		try {
			closeSync(file);
		} catch {
			// What it read stands; nothing here is the caller's to hear.
		}
	}
}
