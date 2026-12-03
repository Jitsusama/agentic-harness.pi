/**
 * The way to a tree through folders fenced commands can write: every
 * level from the top of the confinement down to the tree must be a real
 * folder, never a link, so none can be swapped in to aim a cut, or the
 * hand-over of a standing tree, anywhere the worker can write (ISXEG8
 * and 1OGSE7's rounds 000032 and 000001 on #2660, 2 December).
 */

import { lstatSync, realpathSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { displayPath } from "../../ui/path.ts";

/**
 * Why the way from `top` down to `path` can't be trusted, or nothing
 * when every level standing is a real folder. Only the deepest levels
 * may be missing, all of them from the first that is: a missing level
 * with something below it, a link (one leading nowhere included), any
 * other thing, or a level that can't be read refuses.
 */
export function wayRefused(top: string, path: string): string | undefined {
	const steps = relative(top, path);
	if (steps.startsWith("..") || steps.startsWith(sep)) {
		return `${displayPath(path)} doesn't lie under ${displayPath(top)}, where this session's trees go, so nothing is cut there.`;
	}
	const levels = [top];
	for (const step of steps === "" ? [] : steps.split(sep)) {
		levels.push(join(levels.at(-1) ?? top, step));
	}
	let gone = false;
	for (const level of levels) {
		let found: ReturnType<typeof lstatSync> | undefined;
		try {
			found = lstatSync(level, { throwIfNoEntry: false });
		} catch (error) {
			return `${displayPath(level)} can't be read, so nothing is cut through it: ${error instanceof Error ? error.message : String(error)}.`;
		}
		if (found === undefined) {
			gone = true;
			continue;
		}
		if (gone) {
			return `${displayPath(level)} stands below a folder that isn't there, so nothing is cut through it.`;
		}
		if (found.isSymbolicLink()) {
			return `${displayPath(level)} is a link, so nothing is cut through it: fenced commands can write there, and a link could aim the cut anywhere. Remove the link, or start the session again.`;
		}
		if (!found.isDirectory()) {
			return `${displayPath(level)} isn't a folder, so nothing is cut through it.`;
		}
	}
	return undefined;
}

/**
 * Why the tree git made at `path` isn't where it was asked for, or
 * nothing when it really lies there under `top`: checked once it is
 * made, since the way can change between the last check and git's cut.
 */
export function madeElsewhere(top: string, path: string): string | undefined {
	try {
		const real = realpathSync(path);
		const meant = join(realpathSync(top), relative(top, path));
		return real === meant
			? undefined
			: `The tree asked for at ${displayPath(path)} was made at ${real}, outside where this session's trees go, and has been taken out again.`;
	} catch (error) {
		return `Where the tree at ${displayPath(path)} was made can't be read, so it has been taken out again: ${error instanceof Error ? error.message : String(error)}.`;
	}
}
