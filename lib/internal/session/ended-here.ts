/**
 * Whether a session has ended, by what this machine itself holds of
 * it: its log and when that was last written, the mesh, the sessions
 * nobody closed and the park markers.
 *
 * The machine's node says a session ended only where it watched it
 * leave, and of every session from before its record began it says
 * nothing, for good. A tree's sweep asks here of those alone, and only
 * to count (lib/core/work/unknown-here.ts). A log's age is weaker
 * evidence than an end somebody watched, so it wants a week where a
 * watched end wants a day.
 */

import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";

/** How long a log must have lain unwritten for its session to count ended. */
export const QUIET_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Why not, of a session on the mesh or one nobody closed. */
export const NOT_ENDED_LIVE =
	"a session of it is on the mesh, or nobody closed it";

/** Why not, of a session a park marker names. */
export const NOT_ENDED_PARKED = "a session of it is parked";

/** Why not, where the park markers stand and couldn't be listed. */
export const NOT_ENDED_PARKS_UNREAD =
	"the park markers couldn't be listed, so a session of it may be parked";

/** Why not, of a session no log here is named for. */
export const NOT_ENDED_NO_LOG = "a session of it has no log on this machine";

/** Why not, where a folder of logs that stands couldn't be read. */
export const NOT_ENDED_UNREAD =
	"this machine's logs couldn't be read whole, so a session of it may have one";

/** Why not, of a session whose log was written within the week. */
export const NOT_ENDED_YOUNG =
	"a session of it wrote its log within seven days";

/** What {@link notEndedHere} reads. */
export interface EndedHereBy {
	/** The folders pi keeps its sessions' logs in on this machine. */
	readonly folders: readonly string[];
	/** The time it is, in milliseconds since the epoch. */
	readonly now: number;
	/** The sessions on the mesh now and those nobody closed. */
	readonly live: ReadonlySet<string>;
	/**
	 * The sessions a park marker names, whatever boot wrote it, or
	 * nothing where the markers stand and couldn't be listed.
	 */
	readonly parked: ReadonlySet<string> | undefined;
}

/**
 * Why each of `sessions` can't be counted ended here, by session: one
 * that is named none for is on no mesh, was closed by somebody, is
 * parked nowhere and last wrote its log over a week ago. Each log is
 * found by its name and read no further than when it was written: only
 * a plain file is one, and no link is followed to a log or a folder.
 */
export async function notEndedHere(
	sessions: readonly string[],
	by: EndedHereBy,
): Promise<Map<string, string>> {
	const why = new Map<string, string>();
	const unsaid = new Set<string>();
	for (const session of sessions) {
		if (by.live.has(session)) why.set(session, NOT_ENDED_LIVE);
		// Markers not listed may name any session, so each may be parked.
		else if (by.parked === undefined) {
			why.set(session, NOT_ENDED_PARKS_UNREAD);
		} else if (by.parked.has(session)) why.set(session, NOT_ENDED_PARKED);
		else unsaid.add(session);
	}
	if (unsaid.size === 0) return ordered(sessions, why);
	const written = new Map<string, number>();
	const linked = new Set<string>();
	let whole = true;
	for (const folder of by.folders) {
		if (!(await writtenIn(folder, true, unsaid, { written, linked }))) {
			whole = false;
		}
	}
	for (const session of sessions) {
		if (!unsaid.has(session)) continue;
		const at = written.get(session);
		// A log not seen is not a log gone: one in a folder that wasn't
		// read, or behind a link, may be younger than any that was.
		if (!whole || linked.has(session)) why.set(session, NOT_ENDED_UNREAD);
		else if (at === undefined) why.set(session, NOT_ENDED_NO_LOG);
		else if (by.now - at <= QUIET_FOR_MS) why.set(session, NOT_ENDED_YOUNG);
	}
	return ordered(sessions, why);
}

/** What `why` says of each of `sessions`, in the order asked. */
function ordered(
	sessions: readonly string[],
	why: ReadonlyMap<string, string>,
): Map<string, string> {
	return new Map(
		sessions.flatMap((session) => {
			const one = why.get(session);
			return one === undefined ? [] : [[session, one] as const];
		}),
	);
}

/** What a reading of the logs' folders has found so far. */
interface LogsRead {
	/** When each session asked of last wrote a log, by session. */
	readonly written: Map<string, number>;
	/** The sessions a link is named as a log of. */
	readonly linked: Set<string>;
}

/**
 * The session a log's name says it is of: what follows the first `_`,
 * since pi names a log `<time>_<id>.jsonl` and its time holds none.
 */
function sessionOf(name: string): string | undefined {
	if (!name.endsWith(".jsonl")) return undefined;
	const stem = name.slice(0, -".jsonl".length);
	const at = stem.indexOf("_");
	return at === -1 ? undefined : stem.slice(at + 1);
}

/**
 * When each of `sessions` last wrote a log in `folder` and, where
 * `deeper`, in the folders it holds, into `read`: the youngest write
 * of every log named for it, since a session resumed in another folder
 * leaves two. A folder that isn't there holds none; whether every
 * folder that is there was listed, and every such log's time read.
 *
 * No link is asked anything, not even where it leads, so what lies
 * behind one wasn't seen: one named as a log of a session asked of
 * leaves that session unread, and one that may stand for a folder of
 * logs, where folders are looked in, leaves the whole reading so. A
 * link in a folder below is passed by, as a folder there is.
 */
async function writtenIn(
	folder: string,
	deeper: boolean,
	sessions: ReadonlySet<string>,
	read: LogsRead,
): Promise<boolean> {
	let held: Dirent[];
	try {
		held = await readdir(folder, { withFileTypes: true });
	} catch (error) {
		return gone(error);
	}
	let whole = true;
	for (const entry of held) {
		if (entry.isDirectory() && deeper) {
			const within = join(folder, entry.name);
			if (!(await writtenIn(within, false, sessions, read))) whole = false;
		}
		const session = sessionOf(entry.name);
		if (entry.isSymbolicLink()) {
			if (session === undefined) {
				if (deeper) whole = false;
			} else if (sessions.has(session)) read.linked.add(session);
			continue;
		}
		if (!entry.isFile() || session === undefined) continue;
		if (!sessions.has(session)) continue;
		let at: number;
		try {
			at = (await lstat(join(folder, entry.name))).mtimeMs;
		} catch (error) {
			// Removed since it was listed, or not to be read.
			if (!gone(error)) whole = false;
			continue;
		}
		read.written.set(session, Math.max(read.written.get(session) ?? at, at));
	}
	return whole;
}

/** Whether a read failed because what it named isn't there. */
function gone(error: unknown): boolean {
	return (
		error instanceof Error &&
		"code" in error &&
		(error.code === "ENOENT" || error.code === "ENOTDIR")
	);
}
