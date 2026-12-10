/**
 * The trees of a quest that go with the last of its sessions to leave
 * this machine, and those that stay, each with why.
 *
 * A session's carry takes the trees the work broker's records say it
 * holds (work-records.ts). A tree its quest lists that no session
 * holds, as one a session that has since ended cut, went only with
 * the quest's rest (rest.ts), which `pi-carry <quest>` carries and a
 * session's own carry never did. So a quest's last session could leave
 * a machine and its quest's tree stay there, named in nothing that
 * went.
 *
 * So the last session takes them, under its own done file, and its
 * arrival writes it down as holding each (arrive.ts). A tree goes
 * only where every doubt is settled by this machine's own files:
 *
 * - A tree record of this machine's names it. The quest's README is
 *   a file a share brings and any session of the quest writes, so by
 *   its word alone no folder leaves.
 * - No other done file in the quest's handover here names it: that
 *   one went with its own session, or with the quest's rest, and a
 *   second copy would meet the first where it arrives. While one of
 *   them can't be read, what went can't be told, and none goes.
 * - Every other session of the quest, and every session the records
 *   say holds the tree, closed on purpose by its own record: it quit
 *   or was swapped out. No process is asked. A record still open, one
 *   parked, one with no record here, and one a crash, a signal or a
 *   reader's guess closed inside the last day (which Restore still
 *   offers back) all count as still here, and so does any session
 *   while a record can't be read.
 * - No holder the records name was on another quest: a README is
 *   its quest's own sessions' to write, so a line in it alone claims
 *   no tree another quest's session cut.
 *
 * A tree that doesn't go is left as it was before and said, with why
 * (`saidOfLeft`): it keeps no session from leaving. What it costs:
 * where the quest lists a tree the session doesn't hold, one reading
 * of the session records and, where no other session of the quest is
 * still here, one of the tree records, given up after a minute; and a
 * tree whose holder was lost stays up to a day longer than it need.
 *
 * What it can't see: two sessions of a quest leaving together each
 * read the other as still here, so the tree stays with both, said to
 * each; `pi-carry <quest>` carries it after.
 */

import { readdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { type RecordsRead, recordsOff } from "../../core/work/memory.ts";
import { automatedText } from "../automated.ts";
import { questsDir } from "../paths.ts";
import { sessionRegistryDir } from "../quest/sessions/loaded.ts";
import {
	parseSessionRecord,
	type SessionRecord,
} from "../quest/sessions/session-registry.ts";
import { treeRecordDir, treesHeldByNow } from "../work-records.ts";
import { doneFileOf, doneNames, readHandover } from "./handover.ts";
import { folderNamed } from "./held-once.ts";
import { messageOf } from "./message.ts";
import { treesListedHere } from "./quest-here.ts";

/** How long the reading of the tree records may take by default. */
const READ_WITHIN_MS = 60_000;

/**
 * How long a session that was lost, not closed on purpose, counts as
 * still here: a day, as long as the sweep keeps such a session's trees
 * for Restore to offer back.
 */
const LOST_HERE_FOR_MS = 24 * 60 * 60_000;

/** A tree of the quest's that stays here, and why. */
export interface TreeLeft {
	readonly path: string;
	readonly why: string;
}

/** A quest's trees at its session's carry: those that go, those left. */
export interface Along {
	readonly go: readonly string[];
	readonly left: readonly TreeLeft[];
}

/** What a session's carry takes: its own trees, and its quest's. */
export interface Taken {
	readonly own: readonly string[];
	readonly along: Along;
}

/** Where the trees that go along are read from. */
export interface AlongPlaces {
	/** The quest store, a folder per quest. */
	readonly quests: string;
	/** The quest workflow's session records (loaded.ts's sessionRegistryDir). */
	readonly registry: string;
	/** The work broker's records (work-records.ts). */
	readonly records: string;
	readonly home: string;
	/** The quest's handover folder here, whose done files name what went. */
	readonly handover?: string;
	/** The time now, in milliseconds; the clock's by default. */
	readonly now?: () => number;
	/** How long the tree records may take to read. */
	readonly within?: number;
	/** The conversations the hosts' rosters keep, by session id; `rosterHolds` by default. */
	readonly kept?: () => ReadonlyMap<string, string>;
	/** Reads the tree records; off the thread by default (`recordsOff`). */
	readonly read?: (dir: string) => Promise<RecordsRead>;
}

/** No tree of the quest's to go or to say. */
const NONE: Along = { go: [], left: [] };

/**
 * What `session`'s carry takes from this machine, whose home is
 * `home`: the trees the broker's records say it holds, read afresh,
 * and of `quest`, the one it has loaded, those that go along and
 * those left, by the done files in `handover`. Rejects where its own
 * trees can't be read; its quest's are then never asked of.
 */
export async function treesTakenBy(
	session: string,
	quest: string | undefined,
	home: string,
	handover?: string,
): Promise<Taken> {
	const own = await treesHeldByNow(session);
	if (quest === undefined) return { own, along: NONE };
	const along = await questTreesAlong(quest, session, own, {
		quests: questsDir(),
		registry: sessionRegistryDir(),
		records: treeRecordDir(),
		home,
		...(handover === undefined ? {} : { handover }),
	});
	return { own, along };
}

/**
 * `along` less each tree `refuses` gives a reason for, which is left
 * for that reason; and less one it couldn't be asked of, left for
 * that.
 */
export async function alongTaken(
	along: Along,
	refuses: (tree: string) => Promise<string | undefined>,
): Promise<Along> {
	const go: string[] = [];
	const left = [...along.left];
	for (const path of along.go) {
		let why: string | undefined;
		try {
			why = await refuses(path);
		} catch (error) {
			// A quest's tree keeps no session here: unasked, it stays.
			why = `where it goes couldn't be asked whether it takes it: ${messageOf(error)}`;
		}
		if (why === undefined) go.push(path);
		else left.push({ path, why });
	}
	return { go, left };
}

/** What a session is told of the trees of its quest its carry left. */
export function saidOfLeft(left: readonly TreeLeft[]): string | undefined {
	if (left.length === 0) return undefined;
	return [
		"These trees of this session's quest stay on the machine it left, and its carry took none of them:",
		...left.map((one) => `- ${one.path}: ${one.why}`),
		"`pi-carry <quest>` there carries a quest's rest once no session of it is left.",
	].join("\n");
}

/**
 * Tells the session through `note` which trees of its quest its carry
 * left, before its log is carried, so it reads them where it arrives;
 * nothing where none was left or it has no way to say it. A carry
 * never stops for what it says.
 */
export async function tellOfLeft(
	left: readonly TreeLeft[],
	note: ((text: string) => void | Promise<void>) | undefined,
): Promise<void> {
	const said = saidOfLeft(left);
	if (said === undefined || note === undefined) return;
	try {
		await note(automatedText("a carry left its quest's trees", said));
	} catch {
		// Said or not, the carry goes on: what stays is no reason to stay.
	}
}

/**
 * The trees `quest`'s README lists on this machine beside `own`, the
 * trees `session` holds: which go with its carry, and which are left
 * and why. It never rejects: what can't be read leaves the trees it
 * would have told of.
 */
export async function questTreesAlong(
	quest: string,
	session: string,
	own: readonly string[],
	places: AlongPlaces,
): Promise<Along> {
	const at = (path: string) => folderNamed(path, places.home);
	const mine = new Set(own.map(at));
	const went = wentBefore(places, session);
	const before = typeof went === "string" ? new Set<string>() : went;
	// By the folder each leads to, as it is listed first.
	const listed = new Map<string, string>();
	for (const tree of treesListedHere(places.quests, quest)) {
		const folder = at(tree);
		if (mine.has(folder) || before.has(folder) || listed.has(folder)) continue;
		listed.set(folder, tree);
	}
	if (listed.size === 0) return NONE;
	const leftAll = (why: string): Along => ({
		go: [],
		left: [...listed.values()].map((path) => ({ path, why })),
	});
	if (typeof went === "string") return leftAll(went);
	const sessions = await sessionsRead(places.registry);
	if (typeof sessions === "string") return leftAll(sessions);
	if (!sessions.has(session)) {
		return leftAll(
			"this session's own record wasn't among those read, so who else is on this machine can't be told",
		);
	}
	const gone = goneBy(sessions, (places.now ?? Date.now)());
	for (const record of sessions.values()) {
		if (record.quest !== quest || record.sessionId === session) continue;
		if (gone(record.sessionId)) continue;
		return leftAll(
			`session ${record.sessionId} of its quest isn't known to have left this machine`,
		);
	}
	const held = await heldWithin(places);
	if (typeof held === "string") return leftAll(held);
	// Only a record whose last name is a listed folder's is followed to
	// its folder: a machine keeps thousands, and each look walks the disk.
	const names = new Set([...listed.keys()].map((folder) => basename(folder)));
	const holders = new Map<string, string[]>();
	for (const record of held) {
		if (!names.has(basename(record.path))) continue;
		const folder = at(record.path);
		if (!listed.has(folder)) continue;
		holders.set(folder, [
			...(holders.get(folder) ?? []),
			...(record.sessions ?? []),
		]);
	}
	const go: string[] = [];
	const left: TreeLeft[] = [];
	for (const [folder, path] of listed) {
		const by = holders.get(folder);
		const holder = by?.find((id) => id !== session && !gone(id));
		const theirs = by
			?.map((id) => sessions.get(id))
			.find((one) => one?.quest !== undefined && one.quest !== quest);
		if (by === undefined) {
			left.push({
				path,
				why: "no tree record of this machine names it, so only its quest's README says it is the quest's",
			});
		} else if (holder !== undefined) {
			left.push({
				path,
				why: `session ${holder} holds it and isn't known to have left this machine`,
			});
		} else if (theirs !== undefined) {
			left.push({
				path,
				why: `session ${theirs.sessionId}, which held it, was on another quest, ${theirs.quest}`,
			});
		} else {
			go.push(path);
		}
	}
	return { go, left };
}

/**
 * The folders the done files in the quest's handover here name, but
 * `session`'s own, which a carry made again replaces: each went with
 * another session, or with the quest's rest. Where the handover or
 * one of them can't be read, why: what went with it can't be told.
 */
function wentBefore(
	places: AlongPlaces,
	session: string,
): Set<string> | string {
	const { handover, home } = places;
	const went = new Set<string>();
	if (handover === undefined) return went;
	let names: string[];
	try {
		names = readdirSync(handover);
	} catch (error) {
		// No handover yet: nothing has been carried from here.
		if (noSuch(error)) return went;
		return `its quest's handover here couldn't be read, so what went before can't be told: ${messageOf(error)}`;
	}
	for (const name of doneNames(names)) {
		if (name === session) continue;
		const done = readHandover(doneFileOf(handover, name));
		if (done === undefined) {
			return `the done file of ${name} in its quest's handover here couldn't be read, so what went with it can't be told`;
		}
		for (const tree of done.trees) went.add(folderNamed(tree.path, home));
	}
	return went;
}

/**
 * Every session record in `dir`, by its session; none where there is
 * no such folder, as on a machine where no session has loaded a quest.
 * Where the folder can't be listed, or one record can't be read or
 * parsed, why: such a record may be a session of any quest, holding
 * any tree.
 */
async function sessionsRead(
	dir: string,
): Promise<Map<string, SessionRecord> | string> {
	const records = new Map<string, SessionRecord>();
	let names: string[];
	try {
		names = await readdir(dir);
	} catch (error) {
		if (noSuch(error)) return records;
		return `the session records in ${dir} couldn't be read: ${messageOf(error)}`;
	}
	// One at a time: a machine keeps hundreds, and opening them all at
	// once is what runs it out of descriptors.
	for (const name of names.filter((one) => one.endsWith(".json"))) {
		let record: SessionRecord | undefined;
		try {
			record = parseSessionRecord(
				JSON.parse(await readFile(join(dir, name), "utf8")),
			);
		} catch {
			// Gone since the listing, half written or out of reach: unread.
			record = undefined;
		}
		if (record === undefined) {
			return `the session record ${name.slice(0, -".json".length)} couldn't be read, so who is still on this machine can't be told`;
		}
		records.set(record.sessionId, record);
	}
	return records;
}

/** Whether a failure says nothing stands at the path asked for. */
function noSuch(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * Whether a session has left this machine for good, by `records`
 * alone: it closed on purpose, or was lost over a day before `now`.
 * One parked, one whose record is open, and one with no record here
 * haven't, as far as anything says.
 */
function goneBy(
	records: ReadonlyMap<string, SessionRecord>,
	now: number,
): (session: string) => boolean {
	return (session) => {
		const record = records.get(session);
		if (record?.closedAt === undefined) return false;
		const { endReason } = record;
		if (endReason === "quit" || endReason === "swapped") return true;
		if (endReason === undefined || endReason === "parked") return false;
		return now - Date.parse(record.closedAt) > LOST_HERE_FOR_MS;
	};
}

/**
 * Every tree the broker's records name, or why they couldn't be told
 * in their time. A reading given up runs on to its end: one more
 * reading is the most a carry leaves behind, since it asks once.
 */
async function heldWithin(
	places: AlongPlaces,
): Promise<RecordsRead["trees"] | string> {
	const within = places.within ?? READ_WITHIN_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<string>((tell) => {
		timer = setTimeout(
			() =>
				tell(
					`this machine's tree records weren't read in ${within} ms, so who holds it can't be told`,
				),
			within,
		);
	});
	try {
		const read = (places.read ?? recordsOff)(places.records).then(
			(records) => records.trees,
		);
		return await Promise.race([read, late]);
	} catch (error) {
		return `this machine's tree records couldn't be read, so who holds it can't be told: ${messageOf(error)}`;
	} finally {
		clearTimeout(timer);
	}
}
