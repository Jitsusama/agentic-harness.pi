/**
 * The trees of a quest that go with the last of its sessions to leave
 * this machine: those its README lists here that no session still on
 * the machine holds.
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
 * arrival writes it down as holding each (arrive.ts). Only the last:
 * while another session of the quest runs here, is parked here, or
 * can't be told to have gone, the trees are as much that one's, and
 * stay. And only a tree no such session holds, of any quest: one a
 * session still here holds is that session's to carry. A session that
 * is gone holds nothing back, since nothing here would carry it for
 * that session but the quest's rest, which takes only trees no done
 * file names and so takes none twice.
 *
 * What it costs: where the quest lists such a tree, one reading of
 * the broker's records beside the session's own, bounded as that one
 * is; and a tree that can't go now keeps its quest's last session
 * from going, saying why, as a tree the session holds does.
 */

import { type RecordsRead, recordsOff } from "../../core/work/memory.ts";
import { questsDir } from "../paths.ts";
import {
	sessionRecords,
	sessionRegistryDir,
} from "../quest/sessions/loaded.ts";
import {
	type SessionRecord,
	wasLost,
} from "../quest/sessions/session-registry.ts";
import { rosterHolds } from "../session/host-holds.ts";
import { isParked } from "../session/park.ts";
import { treeRecordDir, treesHeldByNow } from "../work-records.ts";
import { folderNamed } from "./held-once.ts";
import { type Runs, runsNow, treesListedHere } from "./quest-here.ts";

/** How long the reading of the broker's records may take by default. */
const READ_WITHIN_MS = 60_000;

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
	/** The quest's handover folder here, whose done files name what went. */
	readonly handover?: string;
	/** The time now, in milliseconds; the clock's by default. */
	readonly now?: () => number;
	/** The quest store, a folder per quest. */
	readonly quests: string;
	/** The quest workflow's session records (loaded.ts's sessionRegistryDir). */
	readonly registry: string;
	/** The work broker's records (work-records.ts). */
	readonly records: string;
	readonly home: string;
	/** What this machine says of whether a record's pi runs; `runsNow` by default. */
	readonly runs?: (record: SessionRecord) => Runs;
	/** Whether a session is parked here; this boot's markers by default. */
	readonly parked?: (session: string) => boolean;
	/** How long the broker's records may take to read. */
	readonly within?: number;
	/** Reads the broker's records; off the thread by default (`recordsOff`). */
	readonly read?: (dir: string) => Promise<RecordsRead>;
}

/**
 * The trees `session`'s carry takes from this machine, whose home is
 * `home`: those the broker's records say it holds, read afresh, and
 * with them those of `quest`, the one it has loaded, that go along.
 * Rejects where the records can't be read.
 */
export async function treesTakenBy(
	session: string,
	quest: string | undefined,
	home: string,
	handover?: string,
): Promise<Taken> {
	const own = await treesHeldByNow(session);
	if (quest === undefined) return { own, along: { go: [], left: [] } };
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
 * for that reason.
 */
export async function alongTaken(
	along: Along,
	_refuses: (tree: string) => Promise<string | undefined>,
): Promise<Along> {
	return along;
}

/** What a session is told of the trees of its quest its carry left. */
export function saidOfLeft(_left: readonly TreeLeft[]): string | undefined {
	return undefined;
}

/**
 * The trees `quest`'s README lists on this machine that go with
 * `session`'s carry beside `own`, the trees it holds: none unless it
 * is the last of the quest's sessions here, and then each no session
 * still here holds. Rejects where the broker's records can't be read
 * within their time, as the session's own trees do.
 */
export async function questTreesAlong(
	quest: string,
	session: string,
	own: readonly string[],
	places: AlongPlaces,
): Promise<Along> {
	return { go: await goingAlong(quest, session, own, places), left: [] };
}

/** The trees that go, as they were told before any was said left. */
async function goingAlong(
	quest: string,
	session: string,
	own: readonly string[],
	places: AlongPlaces,
): Promise<string[]> {
	const at = (path: string) => folderNamed(path, places.home);
	const mine = new Set(own.map(at));
	const listed = treesListedHere(places.quests, quest).filter(
		(tree) => !mine.has(at(tree)),
	);
	if (listed.length === 0) return [];
	const records = new Map(
		(await sessionRecords(places.registry)).map((record) => [
			record.sessionId,
			record,
		]),
	);
	const stillHere = stillHereBy(records, places);
	const others = [...records.values()].filter(
		(record) => record.quest === quest && record.sessionId !== session,
	);
	if (others.some((record) => stillHere(record.sessionId))) return [];
	const held = await recordsWithin(places);
	return listed.filter((tree) =>
		held
			.filter((record) => at(record.path) === at(tree))
			.flatMap((record) => record.sessions ?? [])
			.every((holder) => holder === session || !stillHere(holder)),
	);
}

/**
 * Whether a session is still on this machine, by `records`: parked,
 * or its pi runs or can't be told to have gone. One with no record
 * here can't be told either, since nothing says what became of it.
 * One closed on purpose is gone whatever process its record names: a
 * host that held it runs on with its other conversations.
 */
function stillHereBy(
	records: ReadonlyMap<string, SessionRecord>,
	places: AlongPlaces,
): (session: string) => boolean {
	// Read once: every record is asked of the same rosters.
	let kept: ReadonlyMap<string, string> | undefined;
	const runs =
		places.runs ??
		((record: SessionRecord) =>
			runsNow(record, () => {
				kept ??= rosterHolds();
				return kept;
			}));
	const parked = places.parked ?? ((session: string) => isParked(session));
	return (session) => {
		if (parked(session)) return true;
		const record = records.get(session);
		if (record === undefined) return true;
		if (record.closedAt && !wasLost(record)) {
			return record.endReason === "parked";
		}
		return runs(record) !== "gone";
	};
}

/** Every tree the broker's records name, read within their time. */
async function recordsWithin(places: AlongPlaces) {
	const dir = places.records;
	const within = places.within ?? READ_WITHIN_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, refuse) => {
		timer = setTimeout(
			() =>
				refuse(
					new Error(
						`the tree records in ${dir} weren't read in ${within} ms, so which of its quest's trees no session holds can't be told`,
					),
				),
			within,
		);
	});
	try {
		const read = (places.read ?? recordsOff)(dir);
		return (await Promise.race([read, late])).trees;
	} finally {
		clearTimeout(timer);
	}
}
