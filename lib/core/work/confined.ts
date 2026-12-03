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
 * `path` as it really is, resolved once, when that lies inside `lane`,
 * the session's own trees folder, itself reached from `top` through real
 * folders alone; else why not. Whatever then acts on the tree (the cut's
 * cleanup, a release, a sweep's removal) acts on this real path, so a
 * link swapped in afterwards changes nothing it does (ISXEG8, round
 * 000007 on #2660: one rule for every act on a lane's tree). A refusal
 * carries the real path too when it was found, so whatever cleans up
 * acts on that one reading rather than a second.
 */
export function ownReal(
	top: string,
	lane: string,
	path: string,
): { real: string } | { refused: string; real?: string } {
	const real = realOf(path);
	const way = wayRefused(top, lane);
	if (way !== undefined) {
		return real === undefined ? { refused: way } : { refused: way, real };
	}
	const base = realOf(top);
	if (base === undefined || real === undefined) {
		return {
			refused: `Where ${displayPath(path)} really lies can't be read, so nothing acts on it.`,
		};
	}
	const own = join(base, relative(top, lane));
	return real.startsWith(`${own}${sep}`)
		? { real }
		: {
				refused: `${displayPath(path)} really lies at ${real}, outside this session's own trees, so nothing acts on it.`,
				real,
			};
}

/** `path` past every link, or nothing when it can't be followed. */
function realOf(path: string): string | undefined {
	try {
		return realpathSync(path);
	} catch {
		// Gone, or a link that leads nowhere: there is no real path to act
		// on, which each caller refuses.
		return undefined;
	}
}
