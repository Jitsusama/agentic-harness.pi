/**
 * The note a sweep keeps while one tree's work is being put aside.
 *
 * To put a tree's work aside the sweep moves the tree, forgets its
 * record and has git stage all it holds, the index copied beside
 * itself first. A run that ends in the middle, as a host stopping
 * does, would leave all three as they were at that moment: a tree
 * under a name nothing knows, no record, and an index that no longer
 * says what its session had staged. So the sweep writes here which
 * tree is going before any of it, beside its own lock, where nothing
 * a session's shell runs may write, and the next run reads it first
 * and puts the index, the tree and the record back.
 */

import {
	existsSync,
	lstatSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { HeldTree } from "./broker.ts";
import { plainWords } from "./stranded.ts";
import { INDEX_BEFORE } from "./sweep-put-aside.ts";
import { type MovedAside, putBack } from "./sweep-take.ts";

/** The note's name, beside the sweep's lock. */
export const ASIDE_GOING = "aside-going.json";

/** Why a tree a run ended on, part way through putting aside, is kept. */
export const CAME_HOME =
	"a run ended while its work was being put aside; it is back where it was";

/** A tree whose work is being put aside: its record, and where it is. */
export interface GoingAside {
	tree: HeldTree;
	moved: MovedAside;
}

/** Note in `dir` that `going` is being put aside. */
export function noteGoing(dir: string, going: GoingAside): void {
	// Whole or not at all, so a run ended as it writes leaves no half.
	const next = join(dir, `${ASIDE_GOING}.next`);
	writeFileSync(next, JSON.stringify(going));
	renameSync(next, join(dir, ASIDE_GOING));
}

/** Drop the note in `dir`: what it named is settled and said. */
export function clearGoing(dir: string): void {
	rmSync(join(dir, ASIDE_GOING), { force: true });
}

/** What became of the tree a note named. */
export interface CameHome {
	path: string;
	/** Why it is kept, back at its path. */
	kept?: string;
	/** Why it could not be put back, and where it is left. */
	refused?: string;
}

/**
 * Put back the tree the note in `dir` names, where a run ended while
 * its work was being put aside: its index as it was copied, the tree
 * at its path, its record through `remember`. Says what became of it,
 * or nothing where no note stands or the tree is aside no longer; the
 * note is spent either way.
 */
export function bringHome(
	dir: string,
	remember: (tree: HeldTree) => void,
): CameHome | undefined {
	const going = noted(dir);
	try {
		if (going === undefined) return undefined;
		const { tree, moved } = going;
		if (!existsSync(moved.aside)) {
			// Put back, or gone with its work held. One put back as the
			// run ended may be without its record, which is written again
			// where its git folder is still the one the note names.
			if (namesGitDir(tree.path, moved.gitDir)) remember(tree);
			return undefined;
		}
		try {
			indexBack(moved.gitDir);
			const back = putBack(moved, tree.path);
			if (!back.home) {
				return { path: tree.path, refused: `${ENDED}; ${back.why}` };
			}
			remember(tree);
			return {
				path: tree.path,
				kept: back.why === undefined ? CAME_HOME : `${CAME_HOME}; ${back.why}`,
			};
		} catch (error) {
			return { path: tree.path, refused: `${ENDED}: ${messageOf(error)}` };
		}
	} finally {
		clearGoing(dir);
	}
}

/** How a refusal of one opens. */
const ENDED = "a run ended while its work was being put aside";

/** The note in `dir`, where one stands that reads as one. */
function noted(dir: string): GoingAside | undefined {
	try {
		const read: unknown = JSON.parse(
			readFileSync(join(dir, ASIDE_GOING), "utf8"),
		);
		const { tree, moved } = read as Partial<GoingAside>;
		const whole =
			typeof tree?.path === "string" &&
			typeof moved?.aside === "string" &&
			typeof moved.gitDir === "string" &&
			typeof moved.back === "string" &&
			moved.aside.startsWith(`${tree.path}.going-`);
		return whole ? (read as GoingAside) : undefined;
	} catch {
		return undefined;
	}
}

/** Whether the tree at `path` is the one whose git folder is `gitDir`. */
function namesGitDir(path: string, gitDir: string): boolean {
	try {
		return (
			readFileSync(join(path, ".git"), "utf8").trim() === `gitdir: ${gitDir}`
		);
	} catch {
		return false;
	}
}

/**
 * Put the index in `gitDir` back from the copy kept beside it, where
 * a plain file stands there, and drop the lock a git that was stopped
 * left: the tree is aside, so no other git works in it.
 */
function indexBack(gitDir: string): void {
	const copy = join(gitDir, INDEX_BEFORE);
	if (!existsSync(copy) || !lstatSync(copy).isFile()) return;
	rmSync(join(gitDir, "index.lock"), { force: true });
	renameSync(copy, join(gitDir, "index"));
}

function messageOf(error: unknown): string {
	return plainWords(error instanceof Error ? error.message : String(error));
}
