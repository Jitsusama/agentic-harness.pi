/**
 * What sessions on other machines took, as each said it on the mesh.
 *
 * The ledger is read from this machine's session logs, and a session
 * on another machine writes its log there. On 3 December 2026 this
 * machine's ledger read no log of the 394 sessions other machines
 * were running or had run, so a quest worked mostly elsewhere read as
 * costing a fraction of what it did. Each session already says its
 * day's turns and cost in its presence, which the node carries to
 * every machine, so those are kept here by session and day as they are
 * heard: rows of a few numbers, never a log.
 *
 * This is the one thing in the ledger no log on this machine can give
 * again. A ledger made afresh hears each session's latest day from its
 * presence and nothing earlier.
 *
 * Every turn is counted once. A day's count is the session's whole
 * day, wherever its turns were made, so the turns of that day this
 * machine's own logs hold are taken off as the count is read (the
 * `spend_elsewhere` view): a session that moved away part way through
 * a day keeps only what it made elsewhere, and one whose log has since
 * come here, in whole or in part, is counted from the log. A day is
 * the day on the session's own machine, and a session says when its
 * count for it began, so the turns taken off are those from that
 * moment to its last turn: the day's start there, or, for a session
 * carried in with another day's count, the moment it was carried in.
 * A session carried west, onto a date it left behind, goes on counting
 * the day it brought until the clock there passes it, so a session
 * says one count a day and a row a session and day holds it. Such a
 * day can last fifty hours, so it always says when it began, and one
 * that says no last turn is read to the latest end of its date on any
 * clock. One of a version before that began a second count for the
 * earlier date, and the row keeps the greater of the two.
 *
 * A session of a version before that says only the date, and a
 * presence names no time zone, so its day is taken to have begun as
 * early as any clock's could. That reached into the day before: a
 * session that worked here until the evening and was then carried to
 * a machine on another clock had that evening's turns taken off its
 * next day there, which could leave the day out whole (round 000037
 * on #2719, B). Such a day still errs low for the turns made here
 * before it began, but a turn an earlier day of the session's already
 * takes off comes off that day alone.
 */

import type { Db } from "../../internal/sqlite/db.ts";
import { sqlFile } from "../../internal/sqlite/sql-file.ts";
import type { CostSlice } from "./reports.ts";

/** What a session on another machine said it took on one of its days. */
export interface DayElsewhere {
	readonly sessionId: string;
	/** The day counted, as YYYY-MM-DD, by the session's own machine's clock. */
	readonly day: string;
	readonly machine: string;
	readonly quest: string | null;
	readonly model: string | null;
	readonly turns: number;
	readonly cost: number;
	/** When the last turn counted ended, as an ISO time, where it said. */
	readonly lastAt: string | null;
	/** When its count for that day began, as an ISO time, where it said. */
	readonly since: string | null;
}

/** What one hearing wrote: the days new to the ledger and those that grew. */
export interface HeardElsewhere {
	readonly said: number;
	readonly fresh: number;
	readonly grown: number;
}

/** Everything counted of other machines' sessions. */
export interface ElsewhereTotal {
	readonly cost: number;
	readonly turns: number;
	readonly sessions: number;
	readonly machines: number;
	/** The earliest day held, or nothing when none is. */
	readonly firstDay: string | null;
	/** When the newest of it was heard, as an ISO time. */
	readonly lastHeard: string | null;
}

/** What spend elsewhere may be grouped by: what a presence says of it. */
export type ElsewhereDimension =
	| "machine"
	| "quest"
	| "day"
	| "model"
	| "session";

const HELD = sqlFile(new URL("./elsewhere-held.sql", import.meta.url));
const HEAR = sqlFile(new URL("./elsewhere-hear.sql", import.meta.url));
const BY = sqlFile(new URL("./elsewhere-by.sql", import.meta.url));
const TOTAL = sqlFile(new URL("./elsewhere-total.sql", import.meta.url));

const HOUR_MS = 60 * 60_000;
/** The widest a clock runs ahead of UTC, so the earliest a day begins. */
const CLOCKS_AHEAD_MS = 14 * HOUR_MS;
/** The widest a clock runs behind UTC, so the latest a day ends. */
const CLOCKS_BEHIND_MS = 12 * HOUR_MS;
/**
 * The longest a day lasts on one clock, as one does when clocks go
 * back an hour: how far before its last turn a day that says no
 * beginning is taken to reach. Only a version that never counted a
 * day on says none.
 */
const LONGEST_DAY_MS = 25 * HOUR_MS;
/**
 * How long after a turn ended its log's line may be stamped, a
 * session's count and its log being written by one clock at two
 * moments.
 */
const STAMPED_WITHIN_MS = 5 * 60_000;

/** The times between which a day's turns were made, as ISO times. */
interface CountedBetween {
	readonly from: string;
	readonly to: string;
	/** When the day began, where the session said a time one could. */
	readonly began: string | null;
}

/**
 * Between which times the turns a day counts were made, as far as
 * what it says can tell: from when it says the day began to its last
 * turn. One that says no beginning is given as early as that day
 * could have begun, on any clock, and never more than a day before
 * its last turn. One saying no last turn, or one that falls outside
 * any clock's day of that date, is read until the latest that date
 * ends on any clock, whether or not it says when it began: a day
 * carried west is counted on until the clock there passes it, far
 * longer than one clock's day, and stopping a day after its beginning
 * counted the turns made here late in it twice (the round on #2731,
 * A). So a day that wasn't counted on may lose to this row a turn
 * made here in the hours after it ended, which errs low as a guessed
 * start does, and a later day never takes that turn off again. A
 * beginning may fall
 * anywhere in the day, since a count begun afresh after a carry began
 * at the carry. One outside any clock's day of that date, or after
 * the last turn, is another machine's slip and reads as none said.
 * Nothing where the day isn't a date.
 */
function countedBetween(day: DayElsewhere): CountedBetween | undefined {
	const midnight = Date.parse(`${day.day}T00:00:00.000Z`);
	if (Number.isNaN(midnight)) return undefined;
	const earliest = midnight - CLOCKS_AHEAD_MS;
	const latest = midnight + 24 * HOUR_MS + CLOCKS_BEHIND_MS;
	const last = day.lastAt === null ? Number.NaN : Date.parse(day.lastAt);
	const within = !Number.isNaN(last) && last >= earliest && last <= latest;
	const since = day.since === null ? Number.NaN : Date.parse(day.since);
	const began =
		!Number.isNaN(since) &&
		since >= earliest &&
		since <= latest &&
		(!within || since <= last);
	const guessed = within ? Math.max(earliest, last - LONGEST_DAY_MS) : earliest;
	const from = began ? since : guessed;
	const to = within ? Math.min(latest, last + STAMPED_WITHIN_MS) : latest;
	return {
		from: new Date(from).toISOString(),
		to: new Date(to).toISOString(),
		began: began ? new Date(since).toISOString() : null,
	};
}

/** A day a session said, and whether the ledger held it before. */
export interface DayToWrite {
	readonly day: DayElsewhere;
	readonly between: CountedBetween;
	readonly fresh: boolean;
}

/**
 * Which of the days said are new to the ledger or have grown, the
 * rest being held as they were said. Days said twice in one hearing,
 * as two presences of one session would, count as their greatest, and
 * one whose day isn't a date is left out.
 */
export async function daysToWrite(
	db: Db,
	said: readonly DayElsewhere[],
): Promise<DayToWrite[]> {
	const greatest = new Map<string, DayToWrite>();
	for (const day of said) {
		const between = countedBetween(day);
		if (!between) continue;
		const key = keyOf(day.sessionId, day.day);
		const before = greatest.get(key)?.day;
		if (!before || day.turns > before.turns || day.cost > before.cost) {
			greatest.set(key, { day, between, fresh: true });
		}
	}
	if (greatest.size === 0) return [];
	const earliest = [...greatest.values()].reduce(
		(least, { day }) => (day.day < least ? day.day : least),
		"9999-99-99",
	);
	const held = new Map(
		(
			await db.all<{
				session_id: string;
				day: string;
				turns: number;
				cost: number;
			}>(HELD, [earliest])
		).map((row) => [keyOf(row.session_id, row.day), row]),
	);
	const writes: DayToWrite[] = [];
	for (const [key, write] of greatest) {
		const before = held.get(key);
		if (!before) writes.push(write);
		else if (write.day.turns > before.turns || write.day.cost > before.cost) {
			writes.push({ ...write, fresh: false });
		}
	}
	return writes;
}

/** Write days a hearing found new or grown, answering how many were new. */
export async function writeDays(
	db: Db,
	writes: readonly DayToWrite[],
	heardAt: string,
): Promise<number> {
	let fresh = 0;
	for (const { day, between, fresh: isFresh } of writes) {
		if (isFresh) fresh += 1;
		await db.run(HEAR, [
			day.sessionId,
			day.day,
			day.machine,
			day.quest,
			day.model,
			day.turns,
			day.cost,
			between.from,
			between.to,
			between.began,
			heardAt,
			heardAt,
		]);
	}
	return fresh;
}

/** Spend on other machines by a dimension, heaviest first. */
export async function elsewhereBy(
	db: Db,
	dimension: ElsewhereDimension,
): Promise<CostSlice[]> {
	const rows = await db.all<{
		key: string;
		cost: number | null;
		turns: number | null;
	}>(BY, [dimension]);
	return rows.map((row) => ({
		key: row.key,
		cost: row.cost ?? 0,
		turns: row.turns ?? 0,
	}));
}

/** Everything counted of other machines' sessions. */
export async function elsewhereTotal(db: Db): Promise<ElsewhereTotal> {
	const rows = await db.all<{
		cost: number | null;
		turns: number | null;
		sessions: number;
		machines: number;
		first_day: string | null;
		last_heard: string | null;
	}>(TOTAL);
	const row = rows[0];
	return {
		cost: row?.cost ?? 0,
		turns: row?.turns ?? 0,
		sessions: row?.sessions ?? 0,
		machines: row?.machines ?? 0,
		firstDay: row?.first_day ?? null,
		lastHeard: row?.last_heard ?? null,
	};
}

function keyOf(sessionId: string, day: string): string {
	return `${sessionId}\n${day}`;
}
