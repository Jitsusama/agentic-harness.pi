/**
 * What sessions on other machines took, as each said it on the mesh.
 *
 * The ledger is read from this machine's session logs, and a session
 * on another machine writes its log there. On 3 December 2026 this
 * machine's ledger held no turn of any of the 394 sessions other
 * machines were running or had run, so a quest worked mostly elsewhere
 * read as costing a fraction of what it did. Each session already says
 * its day's turns and cost in its presence, which the node carries to
 * every machine, so those are kept here by session and day as they are
 * heard: rows of a few numbers, never a log.
 *
 * This is the one thing in the ledger no log on this machine can give
 * again. A ledger made afresh hears each session's latest day from its
 * presence and nothing earlier.
 *
 * Every turn is counted once. A session that moved to another machine
 * part way through a day says that day's turns whole, the ones made
 * here among them, so where this machine's logs could hold some, what
 * the day held when first heard is kept as its base and taken off. A
 * session that later comes here brings its whole log, so it is then
 * counted from the log and its days elsewhere are left out (the
 * `spend_elsewhere` view). Where the two can't be told apart the
 * count errs low: turns a session made elsewhere before it was first
 * heard there, on a day it also worked here, are not counted.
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
const MADE_HERE = sqlFile(
	new URL("./elsewhere-made-here.sql", import.meta.url),
);
const HEAR = sqlFile(new URL("./elsewhere-hear.sql", import.meta.url));
const BY = sqlFile(new URL("./elsewhere-by.sql", import.meta.url));
const TOTAL = sqlFile(new URL("./elsewhere-total.sql", import.meta.url));

/**
 * How long before a day's midnight in UTC a turn made here could still
 * fall in that day by another machine's clock: the widest a clock runs
 * ahead of UTC.
 */
const CLOCKS_AHEAD_MS = 14 * 60 * 60_000;

/** A day a session said, and what it then held, before it is written. */
export interface DayToWrite {
	readonly day: DayElsewhere;
	readonly fresh: boolean;
}

/**
 * Which of the days said are new to the ledger or have grown, the
 * rest being held as they were said. Days said twice in one hearing,
 * as two presences of one session would, count as their greatest.
 */
export async function daysToWrite(
	db: Db,
	said: readonly DayElsewhere[],
): Promise<DayToWrite[]> {
	const greatest = new Map<string, DayElsewhere>();
	for (const day of said) {
		const key = keyOf(day.sessionId, day.day);
		const before = greatest.get(key);
		if (!before || day.turns > before.turns || day.cost > before.cost) {
			greatest.set(key, day);
		}
	}
	if (greatest.size === 0) return [];
	const earliest = [...greatest.values()].reduce(
		(least, day) => (day.day < least ? day.day : least),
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
	for (const [key, day] of greatest) {
		const before = held.get(key);
		if (!before) writes.push({ day, fresh: true });
		else if (day.turns > before.turns || day.cost > before.cost) {
			writes.push({ day, fresh: false });
		}
	}
	return writes;
}

/**
 * Write days a hearing found new or grown, answering how many were
 * new. A new day's base is what it said when first heard, where this
 * machine's logs hold a turn of the session that the day could count;
 * a grown day keeps the base it has.
 */
export async function writeDays(
	db: Db,
	writes: readonly DayToWrite[],
	heardAt: string,
): Promise<number> {
	let fresh = 0;
	for (const { day, fresh: isFresh } of writes) {
		const counted = isFresh && (await madeHere(db, day));
		if (isFresh) fresh += 1;
		await db.run(HEAR, [
			day.sessionId,
			day.day,
			day.machine,
			day.quest,
			day.model,
			day.turns,
			day.cost,
			counted ? day.turns : 0,
			counted ? day.cost : 0,
			heardAt,
			heardAt,
		]);
	}
	return fresh;
}

/** Whether this machine's logs hold a turn the day said could count. */
async function madeHere(db: Db, day: DayElsewhere): Promise<boolean> {
	const midnight = Date.parse(`${day.day}T00:00:00.000Z`);
	if (Number.isNaN(midnight)) return false;
	const since = new Date(midnight - CLOCKS_AHEAD_MS).toISOString();
	const made = await db.all<{ made: number }>(MADE_HERE, [
		day.sessionId,
		since,
	]);
	return made.length > 0;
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
