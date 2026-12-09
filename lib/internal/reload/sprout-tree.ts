/**
 * Whether the tree a sprout's seat runs in is still the one a start
 * made again on its room would take.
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
 * on can't be read. A folder no sprout's name leads to is no such
 * tree, and a sprout's folder with no tree beneath it is cut afresh.
 * A room whose cut takes a tree that has moved says so
 * ({@link CUT_TAKES_MOVED_ENV}), and nothing is looked at there.
 */

import { readFileSync, statSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { FRESH_NAME } from "../../mesh/sprout.ts";

/** Set to `1` by a room whose cut takes a sprout's tree on any branch. */
export const CUT_TAKES_MOVED_ENV = "PI_ROOM_CUT_TAKES_MOVED";

/**
 * A folder named for a sprout: the name a start is given where it
 * brings none, alone or after what its room puts before it.
 */
const NAMED_FOR_A_SPROUT = new RegExp(`(?:^|-)(${FRESH_NAME})$`, "u");

/** The branch a HEAD names, where it names one. */
const ON_A_BRANCH = /^ref: refs\/heads\/(\S+)/u;

/** Where a tree whose own folder is kept elsewhere says it is kept. */
const KEPT_AT = /^gitdir: (.+)/u;

/**
 * Why a start made again would not take the tree `folder` lies in, or
 * nothing where it would or no sprout's tree holds it.
 */
export function treeMoved(
	folder: string | undefined,
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	if (env[CUT_TAKES_MOVED_ENV] === "1") return undefined;
	// A path that isn't whole is another check's to refuse (laid.ts).
	if (folder === undefined || !isAbsolute(folder)) return undefined;
	const parts = folder.split(sep);
	// The outermost such folder is the one its room cut the tree under.
	const at = parts.findIndex((part) => NAMED_FOR_A_SPROUT.test(part));
	const name = NAMED_FOR_A_SPROUT.exec(parts[at] ?? "")?.[1];
	if (name === undefined) return undefined;
	// The tree nearest beneath it, on the way to the folder: one cloned
	// further in is no tree of its room's cutting.
	for (let depth = at + 1; depth <= parts.length; depth++) {
		const head = headOf(parts.slice(0, depth).join(sep));
		if (head === undefined) continue;
		if (head === null) {
			return `its tree was cut as ${name}, and what it stands on can't be read, so whether a start made again would take it can't be told`;
		}
		const branch = ON_A_BRANCH.exec(head)?.[1];
		if (branch === name) return undefined;
		return `its tree was cut as ${name} and stands on ${branch ?? "no branch"}, which a start made again would not take, and would begin outside it`;
	}
	return undefined;
}

/**
 * What the HEAD of the tree rooted at `root` reads; nothing where no
 * tree is rooted there, and null where one is and its HEAD can't be
 * read.
 */
function headOf(root: string): string | null | undefined {
	const dot = join(root, ".git");
	let kept: string;
	try {
		kept = statSync(dot).isDirectory()
			? dot
			: (KEPT_AT.exec(readFileSync(dot, "utf8"))?.[1]?.trim() ?? "");
	} catch {
		// Nothing there: no tree is rooted here.
		return undefined;
	}
	if (kept === "") return null;
	try {
		return readFileSync(
			join(isAbsolute(kept) ? kept : join(root, kept), "HEAD"),
			"utf8",
		);
	} catch {
		return null;
	}
}
