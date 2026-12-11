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
 * where it is newer than what the machine last said. From there it
 * travels as any word of the machine does.
 *
 * Any seat's word is taken: a seat is a session of the person's own
 * work, and a word wrongly said costs an absence they end by typing.
 * So each word taken leaves one line in a log beside the machine's
 * word, saying when, which side, and the seat and machine it came
 * from, and the word itself names them too, so a word taken is taken
 * once however often its presence is read.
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

/** The seat whose word was said last, of those said at a time at all. */
function newestOf(seats: readonly SeatWord[]): SeatWord | undefined {
	let newest: SeatWord | undefined;
	for (const seat of seats) {
		if (!NAMED.test(seat.session) || !NAMED.test(seat.machine)) continue;
		const said = Date.parse(seat.person.since);
		if (!Number.isFinite(said)) continue;
		if (!newest || said > Date.parse(newest.person.since)) newest = seat;
	}
	return newest;
}

/** Add `line` to the log at `path`, keeping its newest lines. */
function logTaken(path: string, line: string): void {
	try {
		let lines: string[] = [];
		try {
			lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
		} catch {
			// No log yet: this line is its first.
		}
		const kept = [...lines, line].slice(-LOG_LINES);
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
 * was said after the machine's own last word and is not the one that
 * word already came from. That they are back is taken only over an
 * absence, and a machine whose word can't be read is left as it is.
 * A seat whose clock runs ahead is taken as having said so now.
 */
export function takeSeatsWord(
	seats: readonly SeatWord[],
	now: Date = new Date(),
	path: string = machineAwayPath(),
): { mark: PersonWord["mark"]; seat: SeatWord } | undefined {
	const seat = newestOf(seats);
	if (!seat || machineWordUnreadable(path)) return undefined;
	const { session, machine, person } = seat;
	const stands = readMachineWord(path);
	if (stands) {
		if (!(Date.parse(person.since) > Date.parse(stands.at))) return undefined;
		const from = stands.from;
		const same =
			from?.session === session &&
			from.machine === machine &&
			from.since === person.since;
		if (same) return undefined;
	}
	const left = person.mark === "away";
	// Nobody left this machine: that they are back changes nothing.
	if (!left && !stands?.away) return undefined;
	const where = `said in session ${session} on machine ${machine}`;
	const since =
		Date.parse(person.since) > now.getTime() ? now.toISOString() : person.since;
	const written = publishMachineWord(
		left
			? { since, ...(person.goal !== undefined ? { goal: person.goal } : {}) }
			: undefined,
		now,
		path,
		where,
		{ session, machine, since: person.since },
	);
	if (!written) return undefined;
	logTaken(
		seatsLogPath(path),
		`${now.toISOString()} ${person.mark} since ${person.since}, ${where}`,
	);
	return { mark: person.mark, seat };
}
