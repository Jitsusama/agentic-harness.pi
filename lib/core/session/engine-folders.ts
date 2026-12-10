/**
 * What the host engine's folders hold, counted and never removed.
 *
 * A host keeps a folder for each conversation under its key's engine
 * folder, with the conversation's durable store in it, and nothing
 * removes one: a close only closes the store. This reads how many
 * stand and what they weigh, by what could be said of each from the
 * disk alone, so a rule for removing them can be chosen from numbers.
 * The unheld and quiet are counted again by how long they have been
 * so, past seven days and past thirty, since a rule that keeps what
 * was written lately needs to know what lies beyond its line. It
 * opens no store and changes nothing.
 */
import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { sessionsFolder } from "../../internal/logs/recall-lines.ts";
import { sessionsDir, stateDir } from "../../internal/paths.ts";
import { isRecord } from "../../internal/record.ts";
import { heldSessionStatus, isSessionId, rosterDir } from "./roster.ts";

/** How long a folder nothing wrote in counts as quiet. */
const QUIET_MS = 24 * 60 * 60 * 1000;

/** The longer quiets the unheld are also counted by, in days. */
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;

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
	/** Of the unheld and a day quiet, those quiet over seven days. */
	readonly quietWeek: FolderTally;
	/** Of those, the ones quiet over thirty days. */
	readonly quietMonth: FolderTally;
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
	/**
	 * The one folder to look for session logs under; without it, the
	 * folder `env` tells pi to keep them in and the account's own.
	 */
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
	const now = options.now ?? Date.now();
	const before = now - QUIET_MS;
	const until = options.until ?? Number.POSITIVE_INFINITY;
	const logs = await logIdsUnder(logFolders(options));
	const count = {
		held: { folders: 0, bytes: 0 },
		unknown: { folders: 0, bytes: 0 },
		recent: { folders: 0, bytes: 0 },
		logGone: { folders: 0, bytes: 0 },
		logStands: { folders: 0, bytes: 0 },
		quietWeek: { folders: 0, bytes: 0 },
		quietMonth: { folders: 0, bytes: 0 },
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
			if (tally !== count.logGone && tally !== count.logStands) continue;
			for (const [days, longer] of [
				[WEEK_DAYS, count.quietWeek],
				[MONTH_DAYS, count.quietMonth],
			] as const) {
				if (weight.newest >= now - days * QUIET_MS) continue;
				longer.folders += 1;
				longer.bytes += weight.bytes;
			}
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

/** How far beneath the sessions folder a log lies at most. */
const LOGS_DEEP = 2;

/**
 * The folders a session log may lie under: the one a caller gives,
 * else the one pi is told to keep them in and the account's own, both.
 * The sweeper's variables may name another folder than its hosts'
 * do, and a log standing in either stands.
 */
function logFolders(options: EngineFoldersOptions): string[] {
	if (options.sessions !== undefined) return [options.sessions];
	const env = options.env ?? process.env;
	const told = sessionsFolder(env);
	const own = sessionsDir(env.HOME || undefined);
	return told === undefined || told === own ? [own] : [told, own];
}

/**
 * The id of every conversation with a session log under any of
 * `roots`, in lower case. Undefined where none of them stands, or one
 * that stands wasn't read whole: a log not seen is not a log gone.
 */
async function logIdsUnder(
	roots: readonly string[],
): Promise<Set<string> | undefined> {
	const ids = new Set<string>();
	let stood = 0;
	for (const root of roots) {
		const read = await readLogIds(root, ids);
		if (read === "unread") return undefined;
		if (read === "read") stood += 1;
	}
	return stood === 0 ? undefined : ids;
}

/**
 * Add to `ids` every conversation with a session log in `folder` or
 * up to two folders beneath: pi keeps one a folder deep, a machine
 * started by its launcher in the folder itself, and a carried
 * conversation's lies one further down. Unread where any of it won't
 * list or holds a link not named as a log, which is asked nothing,
 * not even where it leads: what lies behind one wasn't seen. A link
 * in the deepest folder listed is passed by, as a folder there is.
 * A folder gone since its listing held none.
 */
async function readLogIds(
	folder: string,
	ids: Set<string>,
	deeper = LOGS_DEEP,
): Promise<"read" | "absent" | "unread"> {
	let entries: Dirent[];
	try {
		entries = await readdir(folder, { withFileTypes: true });
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT" ? "absent" : "unread";
	}
	for (const entry of entries) {
		const id = LOG.exec(entry.name)?.[1];
		if (id !== undefined) {
			ids.add(id.toLowerCase());
			continue;
		}
		if (deeper === 0) continue;
		if (entry.isSymbolicLink()) return "unread";
		if (!entry.isDirectory()) continue;
		const beneath = await readLogIds(join(folder, entry.name), ids, deeper - 1);
		if (beneath === "unread") return "unread";
	}
	return "read";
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
		`of the unheld and quiet, seven days quiet ${said(count.quietWeek)}`,
		`thirty days quiet ${said(count.quietMonth)}`,
		`unread ${count.unread}`,
	].join("; ");
}
