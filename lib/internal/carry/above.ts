/**
 * The READMEs of the quests above a carried one: gathered where it
 * leaves, named in its done file, and laid where it arrives.
 *
 * A carry takes one quest, and what a session is told of its place,
 * its orchestrator, that quest's standing rules and the groups above
 * it, is read from each README up its `parent` chain, and from the
 * orchestrator any of them names from outside it
 * (quest/workspace/above.ts, quest/fields/orchestration.ts). So the
 * carry takes those READMEs too, the nearest first, each whole, and
 * the arrival lays them beside the quests' scratches as copies.
 *
 * A chain stops at a quest whose README isn't here, names another
 * quest, names a parent or an orchestrator by anything but a quest's
 * id, is longer than {@link ABOVE_LARGEST}, or keeps its documents
 * home (kept-home.ts): of such a quest no more than its id leaves its
 * machine, so neither it nor what is above it goes. Each such quest
 * is named with why ({@link aboveGathered}), so the session is told
 * before it leaves which of its lead's rules it arrives without.
 *
 * Read on the other machine, what a done file names is trusted for
 * nothing: a fenced command can write the handover, so each is checked
 * again there, and one that doesn't hold up is left out, never
 * turning the done file away. That check is of its shape: whose words
 * a README holds, nothing on the machine arriving can tell.
 */

import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
} from "node:fs";
import { join } from "node:path";
import type { QuestFrontMatter } from "../../quest/types.ts";
import { removeTree } from "../files/remove-tree.ts";
import { parseQuestFrontMatter } from "../quest/documents/frontmatter.ts";
import { readmeKeepsHome } from "../quest/documents/kept-home.ts";
import { namedOrchestrator } from "../quest/fields/orchestration.ts";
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

/**
 * How many of those a done file names are looked at for the ones that
 * hold up: a done file may be 64 MiB of them, and each is parsed.
 */
const MOST_LOOKED_AT = MOST_ABOVE * 4;

/** The longest README a carry takes, in characters. */
export const ABOVE_LARGEST = 1024 * 1024;

/** A quest above the carried one whose README a carry leaves, and why. */
export interface AboveLeft {
	readonly quest: string;
	/** Why, as the session is told it: the end of a sentence. */
	readonly why: string;
}

/** What a carry takes of the quests above one, and what it leaves. */
export interface AboveGathered {
	/** The README of each it takes, the nearest first. */
	readonly above: CarriedAbove[];
	/** Each it names and doesn't take; none above one of these is looked at. */
	readonly left: AboveLeft[];
}

/**
 * The README of each quest above `quest`, the nearest first, as `read`
 * gives each by id: the orchestrator a README names, which wins over
 * its parents while it orchestrates, then its parent, and so on up
 * from each one taken. With them, each quest so named whose README
 * isn't taken, and why: the chain stops there, so what is above it is
 * neither taken nor named.
 */
export function aboveGathered(
	quest: string,
	read: (id: string) => string | undefined,
): AboveGathered {
	const above: CarriedAbove[] = [];
	const left: AboveLeft[] = [];
	const seen = new Set([quest]);
	const next = namedIn(read(quest));
	for (let at = 0; at < next.length; at++) {
		const id = next[at] ?? "";
		if (seen.has(id)) continue;
		seen.add(id);
		if (above.length >= MOST_ABOVE) {
			left.push({
				quest: id,
				why: `a carry takes the READMEs of ${MOST_ABOVE} quests above one and no more`,
			});
			continue;
		}
		const readme = read(id);
		const why = whyLeft(id, readme);
		if (readme === undefined || why !== undefined) {
			left.push({ quest: id, why: why ?? NONE_HERE });
			continue;
		}
		above.push({ quest: id, readme });
		next.push(...namedIn(readme));
	}
	return { above, left: left.slice(0, 0) };
}

/** The README of each quest above `quest` that a carry takes ({@link aboveGathered}). */
export function readmesAbove(
	quest: string,
	read: (id: string) => string | undefined,
): CarriedAbove[] {
	return aboveGathered(quest, read).above;
}

/**
 * What a carry takes and leaves of the quests above `quest` as this
 * machine holds them: the quests root's at `quests`, or, where a carry
 * brought `quest` here and is carrying it on, the copies that carry
 * laid beside the scratches at `workspaces`.
 */
export function aboveGatheredHere(
	quests: string,
	workspaces: string,
	quest: string,
): AboveGathered {
	return aboveGathered(quest, (id) => {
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

/** The README of each quest above `quest` as this machine holds them. */
export function readmesAboveHere(
	quests: string,
	workspaces: string,
	quest: string,
): CarriedAbove[] {
	return aboveGatheredHere(quests, workspaces, quest).above;
}

/** The quests a README names above its own: its orchestrator, then its parent. */
function namedIn(readme: string | undefined): string[] {
	const said = readme ? parseQuestFrontMatter(readme)?.frontMatter : undefined;
	return said ? namedAbove(said).filter(isQuest) : [];
}

/** What a README's front matter names above it, whatever it is named by. */
function namedAbove(said: QuestFrontMatter): string[] {
	return [namedOrchestrator(said), said.parent].flatMap((one) =>
		one ? [one] : [],
	);
}

/**
 * Whether `one` may go, and be laid: a README of that quest, not kept
 * home, naming nothing above it by anything but a quest's id, since a
 * reader follows those names into the quests root.
 */
function holdsUp(one: CarriedAbove): boolean {
	return whyLeft(one.quest, one.readme) === undefined;
}

/** Why a README that isn't on this machine is left. */
const NONE_HERE = "this machine holds no README of it";

/**
 * Why the README `readme` of `quest` may not go or be laid, as the end
 * of a sentence, or nothing where it may; nothing too where there is
 * none to judge.
 */
function whyLeft(
	quest: string,
	readme: string | undefined,
): string | undefined {
	if (readme === undefined) return undefined;
	if (!isQuest(quest)) return "it is named by what is no quest's id";
	if (readme.length > ABOVE_LARGEST) {
		return `its README is longer than the ${ABOVE_LARGEST} characters a carry takes`;
	}
	if (readmeKeepsHome(readme)) return "it keeps its documents home";
	const said = parseQuestFrontMatter(readme)?.frontMatter;
	if (said?.id !== quest) return "its README doesn't name it as its id";
	return namedAbove(said).every(isQuest)
		? undefined
		: "its README names a parent or an orchestrator by what is no quest's id";
}

/**
 * The READMEs a done file's `above` names that hold up, each quest
 * once, at most {@link MOST_ABOVE}, looked for among the first
 * {@link MOST_LOOKED_AT} it names; nothing where it names none, as one
 * from an older harness.
 */
export function aboveIn(said: unknown): CarriedAbove[] | undefined {
	if (!Array.isArray(said)) return undefined;
	const above: CarriedAbove[] = [];
	for (const one of said.slice(0, MOST_LOOKED_AT)) {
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
 *
 * They are laid whole in a folder beside the one they go in, which
 * then takes its place: where one can't be written, what the earlier
 * carry laid stands as it was, since sessions of the quest are reading
 * their lead's rules from it.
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
	const had = lstatSync(into, { throwIfNoEntry: false }) !== undefined;
	if (had) folderItself(into);
	// No quest's id opens with a dot, so no reader takes either for copies.
	const fresh = mkdtempSync(join(root, `.${quest}.new-`));
	const old = `${fresh}.old`;
	try {
		for (const one of above) {
			mkdirSync(join(fresh, one.quest), { mode: 0o700 });
			writeWhole(join(fresh, one.quest, "README.md"), one.readme);
		}
		if (had) renameSync(into, old);
		if (above.length > 0) putInPlace(fresh, into, had ? old : undefined);
	} finally {
		removeTree(fresh);
		removeTree(old);
	}
}

/**
 * Moves `fresh` to `into`, and where that fails puts back `old`, which
 * stood there, before throwing why.
 */
function putInPlace(
	fresh: string,
	into: string,
	old: string | undefined,
): void {
	try {
		renameSync(fresh, into);
	} catch (error) {
		if (old !== undefined) renameSync(old, into);
		throw error;
	}
}

/** Throws unless `path` is a folder itself, not a link to one. */
function folderItself(path: string): void {
	if (lstatSync(path).isDirectory()) return;
	throw new Error(
		`${path} is a link or no folder, so no README is laid through it.`,
	);
}
