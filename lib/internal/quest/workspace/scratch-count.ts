/**
 * What quests' scratch folders hold, counted here and never removed
 * here. Not yet written: this says only what it will be asked.
 */

/** Scratch folders under one thing that can be said of their quest. */
export interface ScratchTally {
	folders: number;
	quietWeek: number;
	checkouts: number;
	cut: number;
}

/** Every scratch folder, under the one thing known of its quest. */
export interface QuestScratch {
	readonly finished: ScratchTally;
	readonly underWay: ScratchTally;
	readonly questless: ScratchTally;
	readonly unknown: ScratchTally;
	readonly odd: number;
	readonly unread: number;
}

/** Where a count reads from, and when. */
export interface QuestScratchOptions {
	readonly root?: string;
	readonly statuses: ReadonlyMap<string, string> | undefined;
	readonly now?: number;
	readonly until?: number;
	readonly listing?: number;
}

const NONE: ScratchTally = { folders: 0, quietWeek: 0, checkouts: 0, cut: 0 };

/** Count each quest's scratch folder. */
export async function countQuestScratch(
	_options: QuestScratchOptions,
): Promise<QuestScratch> {
	return {
		finished: NONE,
		underWay: NONE,
		questless: NONE,
		unknown: NONE,
		odd: 0,
		unread: 0,
	};
}

/** One line for a journal. */
export function questScratchLine(_count: QuestScratch): string {
	return "";
}
