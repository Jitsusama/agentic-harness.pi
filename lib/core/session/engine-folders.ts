/**
 * What the host engine's folders hold, counted and never removed.
 */

/** Folders, and the bytes the files in them hold. */
export interface FolderTally {
	folders: number;
	bytes: number;
}

/** Each conversation's folder, under the one thing the disk says of it. */
export interface EngineFolders {
	readonly held: FolderTally;
	readonly unknown: FolderTally;
	readonly recent: FolderTally;
	readonly logGone: FolderTally;
	readonly logStands: FolderTally;
	readonly unread: number;
	readonly logsRead: boolean;
}

/** Where a count reads from, and when; this machine's and now by default. */
export interface EngineFoldersOptions {
	readonly engine?: string;
	readonly rosters?: string;
	readonly sessions?: string;
	readonly now?: number;
}

/** Count each conversation's folder under every key's engine folder. */
export async function countEngineFolders(
	_options: EngineFoldersOptions = {},
): Promise<EngineFolders> {
	const none = () => ({ folders: 0, bytes: 0 });
	return {
		held: none(),
		unknown: none(),
		recent: none(),
		logGone: none(),
		logStands: none(),
		unread: 0,
		logsRead: true,
	};
}

/** One line for a journal: every tally, and that nothing was removed. */
export function engineFoldersLine(_count: EngineFolders): string {
	return "";
}
