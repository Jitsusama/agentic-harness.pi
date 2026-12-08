/**
 * The rest the machine takes between sweeps, told by a stamp beside the
 * sweep's lock that says when the last one ended, and the two things a
 * sweeper outside every pi host leaves for the hosts' own sweeps to stand
 * down by: a word at each start, and a stamp once a run reached its end.
 */

import { randomBytes } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	mkdirSync,
	openSync,
	readSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

/**
 * How long the machine rests after any sweep ends, whichever session
 * or timer ran it. Each session sweeps hourly on its own timer, so a
 * hundred of them would otherwise keep one sweep or another running
 * all the time, and one sweep reads every tree. Twenty minutes until
 * 8 December, when one session walked 532 trees for fifteen minutes,
 * took none, and walked them again 48 minutes after its last ended,
 * with a person at the keys; the sweep a timer runs rested after none.
 * Past the hour between a timer's runs, so it sweeps at every second
 * one where a sweep ends within half an hour, and later after a
 * longer one.
 */
export const SWEEP_REST_MS = 90 * 60 * 1000;

/**
 * How long the machine rests after a run that stood down part way, for
 * a call or an armed act: it asked of a few trees and left the rest, so
 * the whole rest would cost the trees a turn each time a call began in
 * one, and none would let every session's sweep follow it at once.
 */
export const STOOD_DOWN_REST_MS = 10 * 60 * 1000;

/** The stamp beside a sweep's lock that says when the last sweep ended. */
function endedStamp(lockPath: string): string {
	return `${lockPath}.ended`;
}

/**
 * Why a sweep should rest, when one ended within `restMs` of `now`.
 * Every conversation sweeps on its own timer, and one sweep reads every
 * tree: on 18 November about 120 of them kept one machine sweeping
 * without a break, each sweep 3 to 12 minutes long and every one taking
 * nothing, while the rest found the lock held about every 3 seconds.
 */
export function restingSince(
	lockPath: string,
	now: number,
	restMs: number | undefined,
): string | undefined {
	if (restMs === undefined) return undefined;
	let ended: number;
	try {
		ended = statSync(endedStamp(lockPath)).mtimeMs;
	} catch {
		// No stamp, or none to read: rest from nothing, as a stamp that
		// couldn't be written does. The lock still keeps sweeps apart.
		return undefined;
	}
	const ago = now - ended;
	// A stamp from the future, as a clock set back leaves, rests nobody.
	return ago >= 0 && ago < restMs
		? `a sweep ended ${Math.round(ago / 1000)} s ago`
		: undefined;
}

/**
 * How long a sweep run outside any pi host keeps the hosts' own sweeps
 * standing down: two of its hourly runs, so one missed run changes
 * nothing. Only a session on code from before the sweeper's word reads
 * it alone; one that reads the word stands down by that for as long as
 * it stands ({@link sweeperHereSince}).
 */
export const OUTSIDE_SWEEP_HOLDS_MS = 2 * 60 * 60 * 1000;

/** The stamp beside a sweep's lock that says a sweep ran outside the hosts. */
function outsideStamp(lockPath: string): string {
	return `${lockPath}.outside`;
}

/**
 * Why a host's own sweep should stand down: a sweep outside every host
 * ran to its end within {@link OUTSIDE_SWEEP_HOLDS_MS} of `now`, judging
 * the trees of every provider in `judged`, which are the ones this host
 * would judge. A host runs every conversation on one thread, and its
 * sweeps' git calls and folder listings held that thread for up to 262 s
 * on 19 November, freezing every conversation in it; a sweep in a
 * process of its own holds none. A host with a provider the sweep outside
 * didn't load sweeps as before, or that provider's trees would stay for
 * good.
 */
export function sweptOutsideSince(
	lockPath: string,
	now: number,
	judged: readonly string[],
): string | undefined {
	const ago = agoWhereNamed(
		outsideStamp(lockPath),
		"judged",
		{ now, within: OUTSIDE_SWEEP_HOLDS_MS },
		judged,
	);
	return ago === undefined
		? undefined
		: `a sweep outside the hosts ran ${Math.round(ago / 1000)} s ago`;
}

/** The word beside a sweep's lock that a sweeper outside the hosts starts here. */
function sweeperWord(lockPath: string): string {
	return `${lockPath}.sweeper`;
}

/**
 * How long a sweeper's word that it starts here keeps the hosts' own
 * sweeps standing down: a week. Its timer may find no room for a run, or
 * the machine may sleep, for days, and none of that hands its work to a
 * session; a timer taken away for good does, within the week.
 */
export const SWEEPER_HERE_STANDS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Why a session's own sweep should stand down: a sweeper outside every
 * host started within {@link SWEEPER_HERE_STANDS_MS} of `now`, loading
 * every provider in `judged`, which are the ones this session would
 * judge. Whether that run swept is not asked. The stamp of a whole run
 * says a sweep reached its end, and a run that stands down for an armed
 * act, or finds no room, leaves none: on 8 December a switch stood armed
 * for most of an hour, and two hours after the sweeper's last whole run
 * a session swept on its own thread for 14 minutes, a provider's reads
 * taking 4 to 9.7 GiB each, with a person at the keys. The sweeper runs
 * under its unit's bounds and a session's sweep under none, so where
 * one starts at all, a run of it missed or stood down waits for its
 * next. A session with a provider the sweeper doesn't load sweeps as
 * before, or that provider's trees would stay for good.
 */
export function sweeperHereSince(
	lockPath: string,
	now: number,
	judged: readonly string[],
): string | undefined {
	const ago = agoWhereNamed(
		sweeperWord(lockPath),
		"loads",
		{ now, within: SWEEPER_HERE_STANDS_MS },
		judged,
	);
	return ago === undefined
		? undefined
		: `the sweeper outside the hosts started ${Math.round(ago / 1000)} s ago`;
}

/**
 * How long before `when.now` the file at `stamp` was dated, where that
 * is under `when.within` and its list under `key` names every provider
 * in `wanted`; nothing otherwise.
 */
function agoWhereNamed(
	stamp: string,
	key: "judged" | "loads",
	when: { now: number; within: number },
	wanted: readonly string[],
): number | undefined {
	const read = readStamp(stamp, key);
	if (read === undefined) return undefined;
	const { stamped, named } = read;
	if (!Array.isArray(named)) return undefined;
	if (wanted.some((provider) => !named.includes(provider))) return undefined;
	const ago = when.now - stamped;
	// One dated in the future, as a clock set back leaves, holds nobody.
	return ago >= 0 && ago < when.within ? ago : undefined;
}

/** The most a stamp holds: a list of a few providers' names. */
const STAMP_MOST_BYTES = 4096;

/**
 * When the stamp at `stamp` was dated and what it names under `key`,
 * or nothing when there is no plain file there to read. A host reads it
 * on its one thread, so it follows no link and waits on no pipe.
 */
function readStamp(
	stamp: string,
	key: "judged" | "loads",
): { stamped: number; named: unknown } | undefined {
	let fd: number;
	try {
		fd = openSync(
			stamp,
			constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		);
	} catch {
		// No stamp, or a link where it goes: no sweep outside to stand for.
		return undefined;
	}
	try {
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.size > STAMP_MOST_BYTES) return undefined;
		const bytes = Buffer.alloc(stat.size);
		const got = readSync(fd, bytes, 0, stat.size, 0);
		const said = JSON.parse(bytes.subarray(0, got).toString("utf8")) as {
			judged?: unknown;
			loads?: unknown;
		};
		return { stamped: stat.mtimeMs, named: said[key] };
	} catch {
		// A stamp that won't read or parse stands for no sweep outside.
		return undefined;
	} finally {
		closeSync(fd);
	}
}

/**
 * Stamp that a sweep outside every host has run to its end, judging the
 * trees of every provider in `judged`, for {@link sweptOutsideSince},
 * dated `at` by the sweep's own clock, and say why when it couldn't. It
 * is written beside and renamed into place, so a link planted where it
 * goes is replaced rather than followed.
 */
export function markSweptOutside(
	lockPath: string,
	at: number,
	judged: readonly string[],
): string | undefined {
	return stampedAt(outsideStamp(lockPath), at, { judged });
}

/**
 * Say that a sweeper outside every host starts here, loading the
 * providers in `loads`, for {@link sweeperHereSince}, dated `at` by its
 * own clock, and say why when it couldn't. Said at each start, before
 * the run finds whether it may sweep. `keeping`, as a run that passed
 * a module over says it, the word names what a word still standing
 * names too: a module that failed to load once, as on a machine too
 * busy to load it in time, hands its provider's sessions no sweep, and
 * only a run that loads all it is given without a provider does.
 */
export function markSweeperHere(
	lockPath: string,
	at: number,
	loads: readonly string[],
	{ keeping = false }: { keeping?: boolean } = {},
): string | undefined {
	const word = sweeperWord(lockPath);
	const kept = keeping ? standingLoads(word, at) : [];
	return stampedAt(word, at, { loads: [...new Set([...loads, ...kept])] });
}

/** The providers the word at `word` names, where it still stands at `now`. */
function standingLoads(word: string, now: number): string[] {
	const read = readStamp(word, "loads");
	if (read === undefined || !Array.isArray(read.named)) return [];
	const ago = now - read.stamped;
	if (ago < 0 || ago >= SWEEPER_HERE_STANDS_MS) return [];
	return read.named.filter((one) => typeof one === "string");
}

/**
 * Take back the word that a sweeper starts here, as one that finds it
 * can't work in this place does, so the sessions sweep as they did.
 */
export function unmarkSweeperHere(lockPath: string): void {
	try {
		rmSync(sweeperWord(lockPath), { force: true });
	} catch {
		// What stands there is no word of its writing, and it stands
		// nobody down (readStamp).
	}
}

/**
 * How long the sweeper may start here with no sweep of it reaching its
 * end before a session that stands down for it says so in the sweep's
 * log, and how often that is said on one machine.
 */
const UNSWEPT_SAID_AFTER_MS = 24 * 60 * 60 * 1000;

/** The mark beside a sweep's lock that the machine was said to go unswept. */
function unsweptMark(lockPath: string): string {
	return `${lockPath}.unswept`;
}

/**
 * What a session that stands down for the sweeper's word says in the
 * sweep's log, or nothing: that no sweep outside reached its end
 * within a day of `now`, with when the last did. Said once a day for
 * the machine, by whichever session finds it first, since a sweeper
 * that starts and never sweeps is otherwise told by its unit's state
 * alone, and a week of that is some thousands of trees.
 */
export function unsweptToSay(
	lockPath: string,
	now: number,
): { sweptOutsideLast: string | null } | undefined {
	const last = readStamp(outsideStamp(lockPath), "judged")?.stamped;
	const since = (at: number) =>
		now - at >= 0 && now - at < UNSWEPT_SAID_AFTER_MS;
	if (last !== undefined && since(last)) return undefined;
	const mark = unsweptMark(lockPath);
	try {
		if (since(statSync(mark).mtimeMs)) return undefined;
	} catch {
		// Not said yet.
	}
	try {
		writeFileSync(mark, "");
		utimesSync(mark, now / 1000, now / 1000);
	} catch {
		// Unmarked, the next session to stand down says it again.
	}
	return {
		sweptOutsideLast: last === undefined ? null : new Date(last).toISOString(),
	};
}

/**
 * Write `said` at `stamp`, dated `at`, and say why when it couldn't.
 * It is written beside and renamed into place, so a link planted where
 * it goes is replaced rather than followed.
 */
function stampedAt(
	stamp: string,
	at: number,
	said: { judged: readonly string[] } | { loads: readonly string[] },
): string | undefined {
	const written = `${stamp}.${randomBytes(4).toString("hex")}`;
	try {
		// A machine whose first sweep this is has no work state folder yet.
		mkdirSync(dirname(stamp), { recursive: true });
		writeFileSync(written, JSON.stringify(said), { flag: "wx" });
		utimesSync(written, at / 1000, at / 1000);
		renameSync(written, stamp);
		return undefined;
	} catch (error) {
		// Unwritten, it stands nobody down, and its writer says why.
		rmSync(written, { force: true });
		return error instanceof Error ? error.message : String(error);
	}
}

/**
 * Stamp that a sweep has just ended, for {@link restingSince}, dated by
 * the sweep's own clock rather than the file system's, so the two
 * readings of the rest are of one clock. Only its time is read, so it
 * holds nothing.
 */
export function markEnded(lockPath: string, at: number): void {
	const stamp = endedStamp(lockPath);
	try {
		writeFileSync(stamp, "");
		utimesSync(stamp, at / 1000, at / 1000);
	} catch {
		// A stamp that can't be written only lets the next sweep come
		// sooner, which the lock still keeps from overlapping this one.
	}
}
