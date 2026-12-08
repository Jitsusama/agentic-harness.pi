/**
 * The READMEs of the quests above a carried one: gathered where it
 * leaves, named in its done file, and laid where it arrives.
 *
 * A carry takes one quest, and what a session is told of its place,
 * its orchestrator, that quest's standing rules and the groups above
 * it, is read from each README up its `parent` chain
 * (quest/workspace/above.ts). So the carry takes those READMEs too,
 * the nearest first, each whole, and the arrival lays them beside the
 * quests' scratches as copies.
 *
 * The chain stops at a quest whose README isn't here, names another
 * quest, is longer than {@link ABOVE_LARGEST}, or keeps its documents
 * home (kept-home.ts): of such a quest no more than its id leaves its
 * machine, so neither it nor what is above it goes.
 *
 * Read on the other machine, what a done file names is trusted for
 * nothing: a fenced command can write the handover, so each is checked
 * again there, and one that doesn't hold up is left out, never
 * turning the done file away.
 */

import { lstatSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { removeTree } from "../files/remove-tree.ts";
import { parseQuestFrontMatter } from "../quest/documents/frontmatter.ts";
import { readmeKeepsHome } from "../quest/documents/kept-home.ts";
import {
	ABOVE,
	aboveOf,
	isQuest,
	readmeFor,
} from "../quest/workspace/above.ts";
import { writeWhole } from "../write-whole.ts";

/** One quest above the carried one, and its README as it stood. */
export interface CarriedAbove {
	readonly quest: string;
	readonly readme: string;
}

/** How many quests above one a carry takes, as far as presence follows parents. */
export const MOST_ABOVE = 8;

/** The longest README a carry takes, in characters. */
export const ABOVE_LARGEST = 1024 * 1024;

/**
 * The README of each quest above `quest`, the nearest first, as `read`
 * gives each by id.
 */
export function readmesAbove(
	quest: string,
	read: (id: string) => string | undefined,
): CarriedAbove[] {
	const above: CarriedAbove[] = [];
	const seen = new Set([quest]);
	let next = parentIn(read(quest));
	while (next !== undefined && !seen.has(next) && above.length < MOST_ABOVE) {
		const readme = read(next);
		if (readme === undefined || !holdsUp({ quest: next, readme })) break;
		above.push({ quest: next, readme });
		seen.add(next);
		next = parentIn(readme);
	}
	return above;
}

/**
 * The README of each quest above `quest` as this machine holds them:
 * the quests root's at `quests`, or, where a carry brought `quest`
 * here and is carrying it on, the copies that carry laid beside the
 * scratches at `workspaces`.
 */
export function readmesAboveHere(
	quests: string,
	workspaces: string,
	quest: string,
): CarriedAbove[] {
	return readmesAbove(quest, (id) => {
		try {
			return readFileSync(
				readmeFor(quests, id, { workspaces, quest }).path,
				"utf8",
			);
		} catch {
			// No README of it here: the chain stops below it.
			return undefined;
		}
	});
}

/** The parent a README names, where it is a quest's id. */
function parentIn(readme: string | undefined): string | undefined {
	const parent = readme
		? parseQuestFrontMatter(readme)?.frontMatter.parent
		: undefined;
	return parent && isQuest(parent) ? parent : undefined;
}

/** Whether `one` may go, and be laid: a README of that quest, not kept home. */
function holdsUp(one: CarriedAbove): boolean {
	return (
		isQuest(one.quest) &&
		one.readme.length <= ABOVE_LARGEST &&
		!readmeKeepsHome(one.readme) &&
		parseQuestFrontMatter(one.readme)?.frontMatter.id === one.quest
	);
}

/**
 * The READMEs a done file's `above` names that hold up, each quest
 * once, at most {@link MOST_ABOVE}; nothing where it names none, as
 * one from an older harness.
 */
export function aboveIn(said: unknown): CarriedAbove[] | undefined {
	if (!Array.isArray(said)) return undefined;
	const above: CarriedAbove[] = [];
	for (const one of said) {
		if (above.length === MOST_ABOVE) break;
		if (!isCarriedAbove(one) || !holdsUp(one)) continue;
		if (above.some((had) => had.quest === one.quest)) continue;
		above.push({ quest: one.quest, readme: one.readme });
	}
	return above;
}

function isCarriedAbove(value: unknown): value is CarriedAbove {
	if (typeof value !== "object" || value === null) return false;
	const { quest, readme } = value as Record<string, unknown>;
	return typeof quest === "string" && typeof readme === "string";
}

/**
 * Lays `above` as `quest`'s copies beside the scratches at
 * `workspaces`, in place of any an earlier carry laid. Throws, laying
 * nothing, where `quest` is no quest's id or the folder they go in, or
 * the one above it, is a link or no folder.
 */
export function layAbove(
	workspaces: string,
	quest: string,
	above: readonly CarriedAbove[],
): void {
	if (!isQuest(quest)) throw new Error(`${quest} is no quest's id.`);
	const root = join(workspaces, ABOVE);
	mkdirSync(root, { recursive: true, mode: 0o700 });
	folderItself(root);
	const into = aboveOf(workspaces, quest);
	if (lstatSync(into, { throwIfNoEntry: false })) {
		folderItself(into);
		removeTree(into);
	}
	if (above.length === 0) return;
	mkdirSync(into, { mode: 0o700 });
	for (const one of above) {
		mkdirSync(join(into, one.quest), { mode: 0o700 });
		writeWhole(join(into, one.quest, "README.md"), one.readme);
	}
}

/** Throws unless `path` is a folder itself, not a link to one. */
function folderItself(path: string): void {
	if (lstatSync(path).isDirectory()) return;
	throw new Error(
		`${path} is a link or no folder, so no README is laid through it.`,
	);
}
