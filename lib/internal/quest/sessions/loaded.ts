/**
 * Which quest a session has loaded, read from the session registry.
 *
 * In the library rather than the quest workflow, because other
 * extensions want the answer and extensions do not import one another:
 * a review round picks its roster by the quest it is working on. The
 * registry is the quest workflow's own record of each session, written
 * whenever a quest is loaded or put down, so reading it is asking the
 * workflow without reaching into it.
 */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Booted, machineBooted } from "../../machine/booted.ts";
import { stateDir } from "../../paths.ts";
import {
	parseSessionRecord,
	type SessionRecord,
	wasLost,
} from "./session-registry.ts";

/** Where the quest workflow keeps one record per session. */
export function sessionRegistryDir(): string {
	return join(stateDir("quest-workflow"), "sessions");
}

/**
 * Session ids are uuids, so anything else is either corruption or an
 * attempt to escape the directory, and is never read.
 */
const SAFE_SESSION_ID = /^[A-Za-z0-9._-]+$/;

/**
 * The sessions nobody closed: those whose record is still open, and
 * those a crash or a signal took away, such as every session when the
 * machine shuts down. Restore offers the lost ones back, so what they
 * hold is still theirs. Only a quit or a swap is someone's choice.
 *
 * Given `lostSince`, a session lost before it no longer counts: one
 * nobody brought back in that long is one nobody is waiting on, and
 * on 11 November 197 such sessions, lost over eight days, held 405
 * trees between them.
 *
 * Given it, a parked session counts too, from the later of its park
 * and the machine's boot. While its marker stands a parked session is
 * on the mesh, and holds its trees by that; a boot ends every marker,
 * so until it is woken its record is the one sign of it left. On 10
 * December a boot turned 55 parked sessions' trees from held to ended
 * in the first sweep after it. Its park alone counts where the
 * machine won't say when it booted. Nothing says which boot a park
 * was in, so every later boot counts it again for as long, and a
 * record closed for good while parked still reads parked: both keep
 * a tree longer than they need, never shorter. With no `lostSince`
 * a parked session isn't counted at all.
 */
export async function sessionsNobodyClosed(
	dir: string = sessionRegistryDir(),
	lostSince?: number,
	booted: Booted = machineBooted,
): Promise<ReadonlySet<string>> {
	const records = await everyRecord(dir);
	return new Set(
		records
			.filter((record) => nobodyClosed(record, lostSince, booted))
			.map((record) => record.sessionId),
	);
}

/**
 * The working folders of every session that may work in one again:
 * those {@link sessionsNobodyClosed} names, and those parked, which a
 * wake takes up in the folder they left. A hosted conversation's folder
 * is no process's working folder, so this is the only sign of it. One
 * resumed by its log's file and gone on with in another folder is
 * recorded in its log's, so the folder its pi runs in is named too.
 */
export async function foldersOfSessionsNobodyClosed(
	dir: string = sessionRegistryDir(),
	lostSince?: number,
): Promise<string[]> {
	const records = await everyRecord(dir);
	return records
		.filter(
			(record) =>
				nobodyClosed(record, lostSince) || record.endReason === "parked",
		)
		.flatMap((record) =>
			typeof record.ranIn === "string"
				? [record.cwd, record.ranIn]
				: [record.cwd],
		);
}

function nobodyClosed(
	record: SessionRecord,
	lostSince?: number,
	booted?: Booted,
): boolean {
	if (!record.closedAt) return true;
	const closed = Date.parse(record.closedAt);
	if (wasLost(record)) return lostSince === undefined || closed >= lostSince;
	if (record.endReason !== "parked" || lostSince === undefined) return false;
	// A park is held from the boot where that came later: the boot ended
	// its marker, and with it the one sign the mesh had of the session.
	return Math.max(closed, booted?.() ?? Number.NEGATIVE_INFINITY) >= lostSince;
}

/** Every session record that reads, in no order. */
async function everyRecord(dir: string): Promise<SessionRecord[]> {
	let names: string[];
	try {
		names = await readdir(dir);
	} catch {
		// No registry is a machine where no session has loaded a quest.
		return [];
	}
	const records = await Promise.all(
		names
			.filter((name) => name.endsWith(".json"))
			.map(async (name) => {
				try {
					return parseSessionRecord(
						JSON.parse(await readFile(join(dir, name), "utf8")),
					);
				} catch {
					// Gone since the listing, or half written: a record that will
					// not read names no session anybody could trust.
					return undefined;
				}
			}),
	);
	return records.filter(
		(record): record is SessionRecord => record !== undefined,
	);
}

/** Whether an error says only that nothing is there. */
function isMissing(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * The quest a session's record names, or undefined where it names
 * none: no record is a session the quest workflow never saw, which is
 * a session with no quest loaded. A record that is there and can't be
 * read or parsed throws, for a caller that shows what it last read
 * rather than nothing.
 */
export async function questRecordedIn(
	sessionId: string,
	dir: string = sessionRegistryDir(),
): Promise<string | undefined> {
	if (!SAFE_SESSION_ID.test(sessionId)) return undefined;
	let text: string;
	try {
		text = await readFile(join(dir, `${sessionId}.json`), "utf8");
	} catch (error) {
		if (isMissing(error)) return undefined;
		throw error;
	}
	return parseSessionRecord(JSON.parse(text))?.quest;
}

/** The quest a session has loaded now, or undefined when it has none. */
export async function questLoadedIn(
	sessionId: string,
	dir: string = sessionRegistryDir(),
): Promise<string | undefined> {
	try {
		return await questRecordedIn(sessionId, dir);
	} catch {
		// A record that can't be read or will not parse names no quest
		// anybody could trust, and a roster choice is not worth failing a
		// round over.
		return undefined;
	}
}
