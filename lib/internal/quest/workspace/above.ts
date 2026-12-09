/**
 * The READMEs of the quests above one, as a carry brought them here.
 *
 * A quest's orchestrator, its standing rules and the groups above it
 * are worked out by reading each README up its `parent` chain, and a
 * machine a session was carried to holds its quest alone: on
 * 8 December the first session carried to a room woke outside its
 * lead's orchestration, with none of its standing rules. So a carry
 * takes the README of each quest above its own (carry/above.ts), and
 * the machine arriving lays them here.
 *
 * They lie beside the quests' scratches, in a folder of their own that
 * the fence binds read-only, and never in the quests root: nothing
 * there is then listed as a quest that lives on this machine, and a
 * quest that does live here is never written over. A reader takes the
 * quests root's README where one stands and the copy only where none
 * does. A copy is as old as the carry that brought it.
 */

import { lstatSync } from "node:fs";
import { join } from "node:path";
import { isId, prefixOf } from "../creation/id.ts";

/** The folder beside the quests' scratches the copies lie in. */
export const ABOVE = ".above";

/** Whether `id` is a quest's id, which names a folder and nothing else. */
export function isQuest(id: string): boolean {
	return isId(id) && prefixOf(id) === "QEST";
}

/** Where the copies brought for `quest` lie, under the scratches at `workspaces`. */
export function aboveOf(workspaces: string, quest: string): string {
	return join(workspaces, ABOVE, quest);
}

/**
 * The copy of `id`'s README brought for `quest`, by where it lies, or
 * nothing where either is no quest's id.
 */
export function aboveReadme(
	workspaces: string,
	quest: string,
	id: string,
): string | undefined {
	return isQuest(quest) && isQuest(id)
		? join(aboveOf(workspaces, quest), id, "README.md")
		: undefined;
}

/** A README found for a quest, and whether it is a carried copy. */
export interface ReadmeFound {
	readonly path: string;
	readonly copy: boolean;
}

/** The session's own quest and the scratches, where its copies lie. */
export interface CarriedFor {
	readonly workspaces: string;
	readonly quest: string;
}

/**
 * Where `id`'s README is read from: the quests root's where one stands
 * or no copy does, else the copy brought for `carried`'s quest. Only a
 * plain file counts as either, never a link.
 */
export function readmeFor(
	quests: string,
	id: string,
	carried?: CarriedFor,
): ReadmeFound {
	const own = { path: join(quests, id, "README.md"), copy: false };
	if (carried === undefined || plain(own.path)) return own;
	const copy = aboveReadme(carried.workspaces, carried.quest, id);
	return copy !== undefined && plain(copy) ? { path: copy, copy: true } : own;
}

function plain(path: string): boolean {
	try {
		return lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
	} catch {
		// A folder above it that can't be searched: no README to read.
		return false;
	}
}
