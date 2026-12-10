/**
 * What the host engine's folders hold, counted and never removed.
 *
 * A host keeps a folder for each conversation under its key's engine
 * folder, with the conversation's durable store in it, and nothing
 * removes one: a close only closes the store. This reads how many
 * stand and what they weigh, by what could be said of each from the
 * disk alone, so a rule for removing them can be chosen from numbers.
 * It opens no store and changes nothing.
 */
import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { sessionsDir, stateDir } from "../../internal/paths.ts";
import { isRecord } from "../../internal/record.ts";
import { heldSessionStatus, isSessionId, rosterDir } from "./roster.ts";

/** How long a folder nothing wrote in counts as quiet. */
const QUIET_MS = 24 * 60 * 60 * 1000;

/** Folders, and the bytes the files in them hold. */
export interface FolderTally {
	folders: number;
	bytes: number;
}

/** Each conversation's folder, under the one thing the disk says of it. */
export interface EngineFolders {
	/** A roster names the conversation: a host holds it for resume. */
	readonly held: FolderTally;
	/** The rosters couldn't all be read, so held or not isn't known. */
	readonly unknown: FolderTally;
	/** No roster names it, and something in it was written within a day. */
	readonly recent: FolderTally;
	/** No roster names it, a day quiet, and its session log is gone. */
	readonly logGone: FolderTally;
	/** No roster names it, a day quiet, and its session log stands. */
	readonly logStands: FolderTally;
	/** Folders not listed, or not reached in time; counted nowhere above. */
	readonly unread: number;
	/** Whether the session logs could be listed; where not, none is called gone. */
	readonly logsRead: boolean;
}

/** Where a count reads from, and when; this machine's and now by default. */
export interface EngineFoldersOptions {
	/** The folder every key's engine folder lies in. */
	readonly engine?: string;
	/** The folder every roster lies in. */
	readonly rosters?: string;
	/** The folder pi keeps its session logs under. */
	readonly sessions?: string;
	/** The environment that names that folder, where `sessions` doesn't. */
	readonly env?: Record<string, string | undefined>;
	readonly now?: number;
	/** The moment, by the clock, past which no further folder is read. */
	readonly until?: number;
}

/**
 * Count each conversation's folder under every key's engine folder.
 * No engine folder is a count of none, and it never rejects: a folder
 * that won't list is counted as unread, the engine's and a key's own
 * as one each, and so is each conversation's not reached by `until`.
 */
export async function countEngineFolders(
	options: EngineFoldersOptions = {},
): Promise<EngineFolders> {
	const engine = options.engine ?? stateDir("host-engine");
	const rosters = options.rosters ?? rosterDir();
	const before = (options.now ?? Date.now()) - QUIET_MS;
	const until = options.until ?? Number.POSITIVE_INFINITY;
	const logs = await sessionLogIds(options.sessions ?? sessionsDir());
	const count = {
		held: { folders: 0, bytes: 0 },
		unknown: { folders: 0, bytes: 0 },
		recent: { folders: 0, bytes: 0 },
		logGone: { folders: 0, bytes: 0 },
		logStands: { folders: 0, bytes: 0 },
		unread: 0,
		logsRead: logs !== undefined,
	};
	const keys = await foldersIn(engine);
	if (keys === undefined) count.unread += 1;
	for (const key of keys ?? []) {
		const ids = await foldersIn(join(engine, key));
		if (ids === undefined) count.unread += 1;
		for (const id of ids ?? []) {
			// A key's folder holds its own notes too; only a conversation's
			// id names a conversation's folder.
			if (!isSessionId(id)) continue;
			const weight =
				Date.now() > until ? undefined : await weightOf(join(engine, key, id));
			if (weight === undefined) {
				count.unread += 1;
				continue;
			}
			// By its own key's roster: another key's can't say it is unheld.
			const held = await heldSessionStatus(id, {
				dir: rosters,
				hostKey: key,
			});
			const tally =
				held === "held"
					? count.held
					: held === "unknown"
						? count.unknown
						: weight.newest >= before
							? count.recent
							: logs?.has(id.toLowerCase()) === false
								? count.logGone
								: count.logStands;
			tally.folders += 1;
			tally.bytes += weight.bytes;
		}
	}
	return count;
}

/**
 * The names of the folders in `dir`, links left out: none where there
 * is no such folder, undefined where it stands and won't list.
 */
async function foldersIn(dir: string): Promise<string[] | undefined> {
	let entries: Dirent[];
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT" ? [] : undefined;
	}
	return entries.filter((entry) => entry.isDirectory()).map((e) => e.name);
}

/**
 * The bytes the files in `folder` hold and when it was last written
 * in, by its own date and each entry's, following no link; undefined
 * where it won't list. A folder inside it counts as one entry: a
 * conversation's folder is flat.
 */
async function weightOf(
	folder: string,
): Promise<{ bytes: number; newest: number } | undefined> {
	try {
		let bytes = 0;
		let newest = (await lstat(folder)).mtimeMs;
		for (const name of await readdir(folder)) {
			const entry = await lstat(join(folder, name));
			if (entry.isFile()) bytes += entry.size;
			newest = Math.max(newest, entry.mtimeMs);
		}
		return { bytes, newest };
	} catch {
		// Gone or changed under the read: said as unread, never as empty.
		return undefined;
	}
}

/** A session log's name ends in its conversation's id. */
const LOG = /_([0-9a-f-]{36})\.jsonl$/i;

/**
 * The id of every conversation with a session log under `root`, which
 * pi keeps a folder deep, in lower case; undefined where any of it
 * won't list or no root stands, since a log not seen is not a log
 * gone. A folder in it gone since the listing held none.
 */
async function sessionLogIds(root: string): Promise<Set<string> | undefined> {
	const ids = new Set<string>();
	let entries: Dirent[];
	try {
		entries = await readdir(root, { withFileTypes: true });
	} catch {
		return undefined;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const names = await namesIn(join(root, entry.name));
		if (names === undefined) return undefined;
		for (const name of names) {
			const id = LOG.exec(name)?.[1];
			if (id !== undefined) ids.add(id.toLowerCase());
		}
	}
	return ids;
}

/** Every name in `dir`: none where it has gone, undefined where it won't list. */
async function namesIn(dir: string): Promise<string[] | undefined> {
	try {
		return await readdir(dir);
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT" ? [] : undefined;
	}
}

/** One line for a journal: every tally, and that nothing was removed. */
export function engineFoldersLine(count: EngineFolders): string {
	const said = ({ folders, bytes }: FolderTally) =>
		`${folders} (${Math.round(bytes / (1024 * 1024))} MiB)`;
	const all = [
		count.held,
		count.unknown,
		count.recent,
		count.logGone,
		count.logStands,
	];
	const whole = {
		folders: all.reduce((sum, tally) => sum + tally.folders, 0),
		bytes: all.reduce((sum, tally) => sum + tally.bytes, 0),
	};
	return [
		`host engine folders, counted and none removed: ${said(whole)}`,
		`held by a roster ${said(count.held)}`,
		`rosters unread ${said(count.unknown)}`,
		`unheld and written within a day ${said(count.recent)}`,
		`unheld, a day quiet, log gone ${said(count.logGone)}`,
		`unheld, a day quiet, log ${count.logsRead ? "stands" : "stands or unread"} ${said(count.logStands)}`,
		`unread ${count.unread}`,
	].join("; ");
}
