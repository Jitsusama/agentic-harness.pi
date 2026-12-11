/**
 * The machine's word taken from what the person said in a seat on
 * another machine.
 *
 * The person says they leave, or that they are back, in whichever
 * session they are talking to. At their own machine that writes the
 * machine's word, which every session there follows and a node
 * carries to the machines they work on from afar. Said in a seat on
 * one of those machines, it held that seat alone: the machine they
 * sit at went on saying they were here, and every other session went
 * on waiting on them.
 *
 * A seat now says the word in its presence, which crosses machines
 * (lib/mesh/presence-person.ts). This reads the seats' words on the
 * person's own machine and writes the newest as the machine's word,
 * where it changes what the machine says. From there it travels as
 * any word of the machine does.
 *
 * A presence is whatever its machine wrote, so a word is held to
 * little: a side and a time, never a goal, since what a seat was
 * left to do is no order for every session here. It is taken only
 * within minutes of its saying, so a machine that was not looking
 * then, or a presence that outlived its absence, sends nobody away
 * hours on; only where it was said after what the machine last
 * said; and once. Any seat's word is taken all the same: a seat is
 * a session of the person's own work, and a word wrongly said costs
 * an absence they end by typing. So each word taken leaves one line
 * in a log beside the machine's word, saying when, which side, and
 * the seat and machine it came from, and the word itself names them
 * too.
 */

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { PersonWord } from "../session/person-word.ts";
import {
	machineAwayPath,
	machineWordUnreadable,
	publishMachineWord,
	readMachineWord,
} from "./machine.ts";

/** A seat on another machine and the word the person said in it. */
export interface SeatWord {
	readonly session: string;
	/** The machine the seat lives on. */
	readonly machine: string;
	readonly person: PersonWord;
}

/** The most lines the log keeps: the newest. */
const LOG_LINES = 200;

/** A session's or a machine's name as one goes by: no blank, no break. */
const NAMED = /^[\w.:@-]{1,200}$/;

/** Where the log of words taken lies: beside the machine's word. */
export function seatsLogPath(word: string = machineAwayPath()): string {
	return join(dirname(word), "from-seats.log");
}

/** How long after its saying a word is still taken: ten minutes. */
const FRESH_MS = 10 * 60_000;

/** How far ahead of this machine's clock a seat's may run: a minute. */
const AHEAD_MS = 60_000;

/** A time as a presence says one: an instant in UTC, and nothing more. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** Where `seat` says its word was said, as the word and the log name it. */
function whereOf(seat: SeatWord): string {
	return `said in session ${seat.session} on machine ${seat.machine}`;
}

/** What the log's line for `seat`'s word ends with, whenever it was taken. */
function takenAs(seat: SeatWord): string {
	const { mark, since } = seat.person;
	return ` ${mark} since ${since}, ${whereOf(seat)}`;
}

/**
 * Whether `seat`'s word may be one said just now, as of `now`: its
 * session and machine named as they go, and its time an instant no
 * more than ten minutes back or a minute ahead.
 */
function saidJustNow(seat: SeatWord, now: number): boolean {
	if (!NAMED.test(seat.session) || !NAMED.test(seat.machine)) return false;
	if (!INSTANT.test(seat.person.since)) return false;
	const said = Date.parse(seat.person.since);
	return said >= now - FRESH_MS && said <= now + AHEAD_MS;
}

/** The lines of the log at `path`, none where there is no log. */
function linesOf(path: string): string[] {
	try {
		return readFileSync(path, "utf8").split("\n").filter(Boolean);
	} catch {
		return [];
	}
}

/**
 * The seat whose word was said last, of those said just now that
 * this machine has not taken already: one taken is passed over, so
 * it hides no other seat's word and is never taken twice, whatever
 * this machine has said since.
 */
function newestOf(
	seats: readonly SeatWord[],
	now: number,
	path: string,
): SeatWord | undefined {
	const fresh = seats.filter((seat) => saidJustNow(seat, now));
	if (fresh.length === 0) return undefined;
	const taken = linesOf(seatsLogPath(path));
	const from = readMachineWord(path)?.from;
	let newest: SeatWord | undefined;
	for (const seat of fresh) {
		const stands =
			from?.session === seat.session &&
			from.machine === seat.machine &&
			from.since === seat.person.since;
		if (stands || taken.some((line) => line.endsWith(takenAs(seat)))) continue;
		const said = Date.parse(seat.person.since);
		if (!newest || said > Date.parse(newest.person.since)) newest = seat;
	}
	return newest;
}

/** Add `line` to the log at `path`, keeping its newest lines. */
function logTaken(path: string, line: string): void {
	try {
		const kept = [...linesOf(path), line].slice(-LOG_LINES);
		const tmp = `${path}.${Math.random().toString(36).slice(2, 8)}`;
		writeFileSync(tmp, `${kept.join("\n")}\n`);
		renameSync(tmp, path);
	} catch {
		// Only the trace is lost: the word itself names its seat.
	}
}

/**
 * Take the newest word of `seats` as the machine's word at `path`,
 * as of `now`, and answer which side was taken and from which seat;
 * nothing where no word is written. A word is taken only where it
 * was said just now, was not taken before, and was said after what
 * the machine last said: after the seat's word that stands here, by
 * the seats' clocks, since that is written up to a minute after its
 * saying and a return may be said in that minute. That they left is
 * taken only where the machine doesn't say so already, so an absence
 * said here keeps its start and its goal; that they are back only
 * over an absence. A machine whose word can't be read is left as it
 * is, and a seat whose clock runs ahead is taken as having said so
 * now.
 */
export function takeSeatsWord(
	seats: readonly SeatWord[],
	now: Date = new Date(),
	path: string = machineAwayPath(),
): { mark: PersonWord["mark"]; seat: SeatWord } | undefined {
	if (machineWordUnreadable(path)) return undefined;
	const seat = newestOf(seats, now.getTime(), path);
	if (!seat) return undefined;
	const { session, machine, person } = seat;
	const said = Date.parse(person.since);
	const stands = readMachineWord(path);
	if (stands) {
		const last = Date.parse(stands.at);
		const seats = stands.from ? Date.parse(stands.from.since) : last;
		if (!(said > Math.min(last, seats))) return undefined;
	}
	const left = person.mark === "away";
	// Said here already, or nobody left: the word changes nothing.
	if (left ? stands?.away !== undefined : !stands?.away) return undefined;
	const since = said > now.getTime() ? now.toISOString() : person.since;
	const written = publishMachineWord(
		left ? { since } : undefined,
		now,
		path,
		whereOf(seat),
		{ session, machine, since: person.since },
	);
	if (!written) return undefined;
	logTaken(seatsLogPath(path), `${now.toISOString()}${takenAs(seat)}`);
	return { mark: person.mark, seat };
}
