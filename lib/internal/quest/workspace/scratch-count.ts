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
 * Each is also counted by two things such a rule would have to weigh.
 * Quiet a week: nothing in its top folder was written in seven days,
 * which says little of a clone deep inside and is a floor on how long
 * it has lain. Holding a checkout: a git folder lies in it or three
 * folders below it, whose work may be on no remote, so it would have to
 * be kept before the folder went.
 *
 * It weighs no folder. A scratch folder holds clones and builds, and
 * walking every one costs more than a sweep has to spend; the spend
 * tool's disk report weighs them on asking (footprint.ts).
 */
import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../../record.ts";
import { isFinishedStatus } from "./footprint.ts";
import { questWorkspacesRoot } from "./workspace-root.ts";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A quest's id, which names its scratch folder. */
const QUEST_ID = /^QEST-\d{8}-[0-9A-Z]{6}$/;

/** How many folders deep a git folder is looked for, the scratch folder the first. */
const CHECKOUT_LEVELS = 4;

/** The most folders listed below one scratch folder's top in looking for one. */
const CHECKOUT_FOLDERS = 2000;

/** Scratch folders under one thing that can be said of their quest. */
export interface ScratchTally {
	folders: number;
	/** Of those, the ones nothing at their top was written in for seven days. */
	quietWeek: number;
	/** Of those, the ones a git folder lies in, or three folders below. */
	checkouts: number;
	/** Of those, the ones not looked through to the end for one. */
	cut: number;
}

/** Every scratch folder, under the one thing known of its quest. */
export interface QuestScratch {
	/** The folder every scratch folder was looked for in. */
	readonly root: string;
	/** Why nothing under the root is counted, where that is so. */
	readonly rootUnread?: "absent" | "unlistable";
	/** Its quest is concluded or retired. */
	readonly finished: ScratchTally;
	/** Its quest stands under any other status. */
	readonly underWay: ScratchTally;
	/** No quest read has its id. */
	readonly questless: ScratchTally;
	/** No quests could be read, so which it is isn't known. */
	readonly unknown: ScratchTally;
	/** Entries that are no folder named as a quest; counted nowhere above. */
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
	 * Each quest's status by its id, or nothing where no quests could
	 * be read at all, which is not the same as there being none.
	 */
	readonly statuses: ReadonlyMap<string, string> | undefined;
	readonly now?: number;
	/** The moment, by the clock, past which no further folder is read. */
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
 * Count each quest's scratch folder. No root is a count of none, and
 * it never rejects: a root that won't list is one unread, and so is
 * each folder that won't, or that `until` came before.
 */
export async function countQuestScratch(
	options: QuestScratchOptions,
): Promise<QuestScratch> {
	const root = options.root ?? questWorkspacesRoot();
	const now = options.now ?? Date.now();
	const until = options.until ?? Number.POSITIVE_INFINITY;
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
	if (entries === undefined) return { ...count, unlisted: 1 };
	for (const entry of entries) {
		if (!(entry.isDirectory() && QUEST_ID.test(entry.name))) {
			count.odd += 1;
			continue;
		}
		const seen =
			Date.now() > until
				? undefined
				: await lookedAt(
						join(root, entry.name),
						options.listing ?? CHECKOUT_FOLDERS,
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
					: isFinishedStatus(status)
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
 * A folder's entries, links as links: none where there is no such
 * folder, undefined where it stands and won't list.
 */
async function entriesOf(folder: string): Promise<Dirent[] | undefined> {
	try {
		return await readdir(folder, { withFileTypes: true });
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT" ? [] : undefined;
	}
}

/** What one scratch folder shows without being walked whole. */
interface Looked {
	/** The latest of its own date and each of its top entries'. */
	newest: number;
	/** Whether a git folder was found in it. */
	checkout: boolean;
	/** Whether the look for one stopped at its bound, none found. */
	cut: boolean;
}

/** Look at one scratch folder, following no link; undefined where it won't list. */
async function lookedAt(
	folder: string,
	listing: number,
): Promise<Looked | undefined> {
	const top = await entriesOf(folder);
	if (top === undefined) return undefined;
	let newest: number;
	try {
		newest = (await lstat(folder)).mtimeMs;
	} catch {
		// Gone between its listing and here: nothing to count.
		return undefined;
	}
	for (const entry of top) {
		try {
			newest = Math.max(
				newest,
				(await lstat(join(folder, entry.name))).mtimeMs,
			);
		} catch {
			// Gone since it was listed: it dates nothing.
		}
	}
	// Level by level, each level's names read before any folder below
	// it is listed, so a checkout near the top is found before the
	// bound is spent on a deep folder beside it.
	let level: { folder: string; entries: Dirent[] }[] = [
		{ folder, entries: top },
	];
	let listed = 0;
	for (let depth = 1; ; depth += 1) {
		if (level.some((one) => one.entries.some((e) => e.name === ".git"))) {
			return { newest, checkout: true, cut: false };
		}
		if (depth === CHECKOUT_LEVELS)
			return { newest, checkout: false, cut: false };
		const below: typeof level = [];
		for (const { folder: within, entries } of level) {
			for (const entry of entries) {
				if (!entry.isDirectory()) continue;
				if (listed >= listing) return { newest, checkout: false, cut: true };
				listed += 1;
				const inside = join(within, entry.name);
				below.push({
					folder: inside,
					entries: (await entriesOf(inside)) ?? [],
				});
			}
		}
		level = below;
	}
}

/**
 * One line for a journal: every tally, as the folders stand. The
 * four tallies add up to the whole.
 */
export function questScratchLine(count: QuestScratch): string {
	const said = (tally: ScratchTally) =>
		`${tally.folders} (${tally.quietWeek} a week quiet, ${tally.checkouts} holding a checkout${tally.cut === 0 ? "" : `, ${tally.cut} not looked through`})`;
	const whole =
		count.finished.folders +
		count.underWay.folders +
		count.questless.folders +
		count.unknown.folders;
	return [
		`quests' scratch folders, counted and not weighed: ${whole}`,
		`of a quest concluded or retired ${said(count.finished)}`,
		`of a quest under way ${said(count.underWay)}`,
		`of no quest read ${said(count.questless)}`,
		`quests unread ${said(count.unknown)}`,
		`no quest's folder ${count.odd}`,
		`unread ${count.unlisted}`,
	].join("; ");
}
