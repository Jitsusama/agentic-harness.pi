/**
 * What quests' scratch folders hold, counted here and never removed
 * here.
 *
 * A quest's scratch folder goes when the quest is concluded or
 * retired, whole, at that call and nowhere else. So nothing takes the
 * scratch of a quest that ended before that was so, of one whose
 * scratch was made again after it ended, or of one whose record is
 * gone. This counts how many stand under each thing that can be said
 * of one from the disk and the quests' own records: the numbers a
 * rule that removes them would be chosen from.
 *
 * Each is also counted by two things such a rule would have to weigh,
 * and both are floors. Top a week quiet: neither the folder nor
 * anything lying directly in it was written in seven days, which says
 * nothing of a clone worked in deep inside. A checkout within three
 * folders: a git folder lies in it or up to three folders below it,
 * whose work may be on no remote, so it would have to be kept before
 * the folder went; a clone deeper than that is not seen. Where the
 * look stopped short, at its bound, at its time or at a folder that
 * won't list, the folder is counted as not looked through, never as
 * holding none.
 *
 * It weighs no folder. A scratch folder holds clones and builds, and
 * walking every one costs more than a sweep has to spend; the spend
 * tool's disk report weighs them on asking (footprint.ts).
 *
 * Known wrong: a folder is named a folder by its listing and listed
 * by its path a moment later, so one swapped for a link between the
 * two is followed; it is only ever listed, and its names reach no
 * line. A listing that never answers, as of a mount gone stale, is
 * waited on: the time is read between listings, not during one.
 */
import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../../record.ts";
import { isSealedStatus } from "../status.ts";
import { isQuest } from "./above.ts";
import { questWorkspacesRoot } from "./workspace-root.ts";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** How many folders deep a git folder is looked for, the scratch folder the first. */
const CHECKOUT_LEVELS = 4;

/** The most folders listed below one scratch folder's top in looking for one. */
const CHECKOUT_FOLDERS = 2000;

/** The most entries at one scratch folder's top whose dates are read. */
const TOP_DATED = 2000;

/** How many dates are read between two looks at the time. */
const DATES_A_LOOK = 200;

/** Scratch folders under one thing that can be said of their quest. */
export interface ScratchTally {
	folders: number;
	/** Of those, the ones whose top was written in by nothing for seven days. */
	quietWeek: number;
	/** Of those, the ones a git folder lies in, or up to three folders below. */
	checkouts: number;
	/** Of those, the ones not looked through to the end for one, none found. */
	cut: number;
}

/** Every scratch folder, under the one thing known of its quest. */
export interface QuestScratch {
	/** The folder every scratch folder was looked for in. */
	readonly root: string;
	/**
	 * Why nothing under the root is counted, where that is so: no such
	 * folder, or one that stands and won't list. Every count is then 0
	 * and says nothing of what stands there.
	 */
	readonly rootUnread?: "absent" | "unlistable";
	/** Its quest is concluded or retired. */
	readonly finished: ScratchTally;
	/** Its quest stands under any other status. */
	readonly underWay: ScratchTally;
	/** The quests were read whole and none has its id. */
	readonly questless: ScratchTally;
	/** The quests could not be read whole, so which it is isn't known. */
	readonly unknown: ScratchTally;
	/**
	 * Entries that are no folder named as a quest; counted nowhere
	 * above. One named with a dot is the machine's own, as where
	 * carries stage, and is counted nowhere at all.
	 */
	readonly odd: number;
	/** Quests' folders that would not list; counted nowhere above. */
	readonly unlisted: number;
	/** Quests' folders the time ended before; counted nowhere above. */
	readonly late: number;
}

/** Where a count reads from, and when. */
export interface QuestScratchOptions {
	/** The folder every quest's scratch folder lies in. */
	readonly root?: string;
	/**
	 * Each quest's status by its id, or nothing where the quests could
	 * not be read whole, which is not the same as there being none.
	 */
	readonly statuses: ReadonlyMap<string, string> | undefined;
	readonly now?: number;
	/** The moment, by the clock, past which nothing further is read. */
	readonly until?: number;
	/** The most folders listed below one scratch folder's top. */
	readonly listing?: number;
	/** The clock `until` is read against. */
	readonly clock?: () => number;
}

const none = (): ScratchTally => ({
	folders: 0,
	quietWeek: 0,
	checkouts: 0,
	cut: 0,
});

/**
 * Count each quest's scratch folder, in the order of their names. It
 * never rejects: a root that isn't there or won't list says so and
 * counts none, a folder that won't list is one unlisted, and one that
 * `until` came before is one late.
 */
export async function countQuestScratch(
	options: QuestScratchOptions,
): Promise<QuestScratch> {
	const root = options.root ?? questWorkspacesRoot();
	const now = options.now ?? Date.now();
	const clock = options.clock ?? Date.now;
	const until = options.until ?? Number.POSITIVE_INFINITY;
	const late = () => clock() > until;
	const count = {
		root,
		finished: none(),
		underWay: none(),
		questless: none(),
		unknown: none(),
		odd: 0,
		unlisted: 0,
		late: 0,
	};
	const entries = await entriesOf(root);
	if (typeof entries === "string") return { ...count, rootUnread: entries };
	for (const entry of entries) {
		if (!(entry.isDirectory() && isQuest(entry.name))) {
			if (!entry.name.startsWith(".")) count.odd += 1;
			continue;
		}
		if (late()) {
			count.late += 1;
			continue;
		}
		const seen = await lookedAt(
			join(root, entry.name),
			options.listing ?? CHECKOUT_FOLDERS,
			late,
		);
		if (seen === undefined) {
			count.unlisted += 1;
			continue;
		}
		const status = options.statuses?.get(entry.name);
		const tally =
			options.statuses === undefined
				? count.unknown
				: status === undefined
					? count.questless
					: isSealedStatus(status)
						? count.finished
						: count.underWay;
		tally.folders += 1;
		if (seen.newest < now - WEEK_MS) tally.quietWeek += 1;
		if (seen.checkout) tally.checkouts += 1;
		else if (seen.cut) tally.cut += 1;
	}
	return count;
}

/**
 * A folder's entries by name, links as links; or why there are none
 * to give: no such folder, or one that stands and won't list.
 */
async function entriesOf(
	folder: string,
): Promise<Dirent[] | "absent" | "unlistable"> {
	try {
		const entries = await readdir(folder, { withFileTypes: true });
		return entries.sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT" ? "absent" : "unlistable";
	}
}

/** What one scratch folder shows without being walked whole. */
interface Looked {
	/**
	 * The latest of its own date and each of its top entries', or no
	 * finite date where not every one was read.
	 */
	newest: number;
	/** Whether a git folder was found in it. */
	checkout: boolean;
	/** Whether the look for one stopped short, none found. */
	cut: boolean;
}

/**
 * Look at one scratch folder, following no link; undefined where it
 * is gone or won't list.
 */
async function lookedAt(
	folder: string,
	listing: number,
	late: () => boolean,
): Promise<Looked | undefined> {
	const top = await entriesOf(folder);
	if (typeof top === "string") return undefined;
	const newest = await newestOf(folder, top, late);
	if (newest === undefined) return undefined;
	// Level by level, each level's names read before any folder below
	// it is listed, so a checkout near the top is found before the
	// bound is spent on a deep folder beside it.
	let level: { folder: string; entries: Dirent[] }[] = [
		{ folder, entries: top },
	];
	let listed = 0;
	// Whether a folder on the way would not list: what it holds isn't known.
	let shut = false;
	for (let depth = 1; ; depth += 1) {
		if (level.some((one) => one.entries.some((e) => e.name === ".git"))) {
			return { newest, checkout: true, cut: false };
		}
		if (depth === CHECKOUT_LEVELS) {
			return { newest, checkout: false, cut: shut };
		}
		const below: typeof level = [];
		for (const { folder: within, entries } of level) {
			for (const entry of entries) {
				if (!entry.isDirectory()) continue;
				if (listed >= listing || late()) {
					return { newest, checkout: false, cut: true };
				}
				listed += 1;
				const inside = join(within, entry.name);
				const held = await entriesOf(inside);
				if (held === "unlistable") shut = true;
				if (typeof held !== "string") {
					below.push({ folder: inside, entries: held });
				}
			}
		}
		level = below;
	}
}

/**
 * The latest date among a folder and what lies directly in it;
 * undefined where the folder is gone, and no finite date where its
 * entries are too many to date or the time ended first, so it never
 * reads as quiet on a look that stopped.
 */
async function newestOf(
	folder: string,
	top: readonly Dirent[],
	late: () => boolean,
): Promise<number | undefined> {
	let newest: number;
	try {
		newest = (await lstat(folder)).mtimeMs;
	} catch {
		// Gone between its listing and here: nothing to count.
		return undefined;
	}
	if (top.length > TOP_DATED) return Number.POSITIVE_INFINITY;
	for (const [at, entry] of top.entries()) {
		if (at % DATES_A_LOOK === 0 && at > 0 && late()) {
			return Number.POSITIVE_INFINITY;
		}
		try {
			newest = Math.max(
				newest,
				(await lstat(join(folder, entry.name))).mtimeMs,
			);
		} catch {
			// Gone since it was listed: it dates nothing.
		}
	}
	return newest;
}

/**
 * One line for a journal, naming the root so a wrong one shows: how
 * many were counted of those that stand, every tally, and what was
 * left out and why. A root that gave nothing says that and no count.
 */
export function questScratchLine(count: QuestScratch): string {
	const head = `quests' scratch folders under ${count.root}`;
	if (count.rootUnread === "absent") {
		return `${head}: no such folder, so none stands there`;
	}
	if (count.rootUnread === "unlistable") {
		return `${head}: that folder won't list, so none is counted and nothing is said of what stands there`;
	}
	const said = (tally: ScratchTally) =>
		`${tally.folders} (${tally.quietWeek} top a week quiet, ${tally.checkouts} a checkout within three folders${tally.cut === 0 ? "" : `, ${tally.cut} not looked through`})`;
	const whole =
		count.finished.folders +
		count.underWay.folders +
		count.questless.folders +
		count.unknown.folders;
	return [
		`${head}, counted and not weighed: ${whole} of ${whole + count.unlisted + count.late}`,
		`of a quest concluded or retired ${said(count.finished)}`,
		`of a quest under way ${said(count.underWay)}`,
		`of no quest read ${said(count.questless)}`,
		`quests not read whole ${said(count.unknown)}`,
		`not a quest's folder ${count.odd}`,
		`would not list ${count.unlisted}`,
		`not reached in time ${count.late}`,
	].join("; ");
}
