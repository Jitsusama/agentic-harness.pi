/**
 * A full machine turns a heavy run away rather than hold it in line.
 *
 * The queue holds a run until the machine has room, which suits a run
 * that has nowhere else to go. One sent to a machine among several is
 * better told at once that this one is full, so whatever sent it tries
 * the next: held here it waits behind runs that already take every
 * core while another machine sits idle. A command asks for that by
 * setting {@link TURN_AWAY_VARIABLE} to 1 for its heavy step, beside
 * the cores it says it will use (cores-said.ts).
 *
 * It is turned away by its own cores, said, with the cores in hand:
 * those the runs here said, running or still waiting their turn
 * (queue-record.ts's `runningCores` and `waitingCores`), or the
 * machine's load over the last minute, whichever is more. The greater,
 * not the sum: a run that said its cores is in the load too, and the
 * load counts what said none and what the queue holds no job for,
 * which no sum of what was said sees. A run a moment old, or one still
 * waiting, is in no load yet, which is what saying is for: without the
 * waiting a burst of runs would each be weighed against none of the
 * others. The load counts in whole cores, rounded down, so a run of
 * every core still fits a machine whose load is under one, which any
 * machine with a session on it has; one of more cores than the machine
 * has is always turned away. A command that says no cores of its own waits as any run does,
 * and so does every command that doesn't ask, and one that sends its
 * whole run elsewhere, which uses no cores here.
 *
 * The load falls over a minute or so after a run ends, so a machine
 * just emptied turns runs away a little longer than it need; a sender
 * tries the next machine meanwhile. Two runs weighed in the same
 * moment can each miss the other and both be let in, and then wait
 * their turn as any two runs do.
 *
 * A run turned away is never started and holds no job. Its shell
 * writes one line opening with {@link TURNED_AWAY_MARK} and ends
 * {@link TURNED_AWAY_EXIT}, and the queue's record lists it for
 * {@link TURNED_AWAY_FOR_MS} (queue-record.ts's `turnedAway`): the
 * ending alone can't tell it from a command that itself ended so.
 */

import { readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../record.ts";
import { writeWhole } from "../write-whole.ts";
import { saidAtHeavySteps } from "./cores-said.ts";
import type { Where } from "./world-walk.ts";

/**
 * The variable a command sets to 1 for its heavy step, or exports
 * before it, to be turned away where the machine's cores are taken
 * rather than wait.
 */
const TURN_AWAY_VARIABLE = "PI_HEAVY_TURN_AWAY";

/**
 * What a shell turned away ends with: sysexits' "try again later", as
 * a build no builder took ends, which a sender reads as "try
 * elsewhere".
 */
export const TURNED_AWAY_EXIT = 75;

/** What the one line a shell turned away writes opens with. */
export const TURNED_AWAY_MARK = "Turned away by the machine queue:";

/** How long the queue's record lists a run it turned away. */
export const TURNED_AWAY_FOR_MS = 5 * 60_000;

/**
 * How far ahead of the clock a run turned away may be dated and still
 * be listed: clocks step, and one dated further never lapses.
 */
const AHEAD_AT_MOST_MS = 60_000;

/**
 * The most runs turned away the record lists, the newest: a sender
 * that tries again leaves one each time, and the record is read whole
 * by everything that reads it.
 */
export const TURNED_AWAY_AT_MOST = 32;

/**
 * The ending of the file a run turned away leaves in the queue folder,
 * `<id>.turned-away`, which only a keeper on these rules clears: one
 * left behind a move back to older rules is a few hundred bytes until
 * the next keeper on these.
 */
const ENDING = ".turned-away";

/** A run the machine turned away, as the queue's record lists it. */
export interface TurnedAway {
	/** The id its job would have had. */
	readonly id: string;
	/** The work, as the queue names it. */
	readonly what: string;
	/** The cores it said it would use. */
	readonly cores: number;
	/**
	 * The cores the runs here had said, running or waiting, as it was
	 * turned away.
	 */
	readonly inHand: number;
	/** The machine's load over the minute before, in whole cores. */
	readonly load: number;
	/** The session that asked. */
	readonly session: string;
	/** When. */
	readonly at: string;
}

/** The part of the queue's record a run is turned away by. */
export interface CoresInHand {
	readonly machine?: { readonly cores?: unknown };
	readonly room?: {
		readonly runningCores?: { readonly said?: unknown };
		readonly waitingCores?: { readonly said?: unknown };
	};
}

/**
 * Whether `command` asks to be turned away rather than wait: each step
 * the queue reads as heavy work sees {@link TURN_AWAY_VARIABLE} as 1
 * (cores-said.ts's `saidAtHeavySteps`). Never from what the shell was
 * given, or every command of a session something started so would be
 * turned away, its own builds among them.
 */
export function asksToBeTurnedAway(
	command: string,
	where: Where = { home: homedir() },
): boolean {
	const said = saidAtHeavySteps(command, TURN_AWAY_VARIABLE, where);
	return said?.every((one) => one === "1") ?? false;
}

const wholeFrom = (least: number, value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= least;

/** A machine too full for a run, by the figures that say so. */
export interface Full {
	/** The machine's cores. */
	readonly machine: number;
	/** The cores its runs said, running or waiting. */
	readonly inHand: number;
	/** Its load over the last minute, in whole cores, rounded down. */
	readonly load: number;
}

/**
 * The figures of a machine too full for a run of `cores`: the cores
 * its runs said, running or waiting, as `record`, the queue's, says
 * them, or `load1`, its load over the last minute in whole cores,
 * rounded down, whichever is more, pass the machine's with this run's. A run of more cores than the
 * machine has is too much for it however idle. Nothing where it fits,
 * or where the record says neither the machine's cores nor its runs',
 * as one a keeper on older code wrote; one that says no `waitingCores`
 * is read by those running alone.
 */
export function fullFor(
	cores: number,
	record: CoresInHand | undefined,
	load1: number,
): Full | undefined {
	const machine = record?.machine?.cores;
	const running = record?.room?.runningCores?.said;
	const waiting = record?.room?.waitingCores?.said;
	if (!wholeFrom(1, machine) || !wholeFrom(1, cores)) return undefined;
	if (!wholeFrom(0, running)) return undefined;
	const inHand = running + (wholeFrom(0, waiting) ? waiting : 0);
	const load = Number.isFinite(load1) && load1 > 0 ? Math.floor(load1) : 0;
	return Math.max(inHand, load) + cores > machine
		? { machine, inHand, load }
		: undefined;
}

/**
 * The one line a shell turned away writes, opening with
 * {@link TURNED_AWAY_MARK}. It holds no quote, since the shell says it
 * from a quoted word.
 */
export function turnedAwayLine(
	turned: Pick<TurnedAway, "id" | "cores" | "inHand" | "load">,
	machine: number,
): string {
	return `${TURNED_AWAY_MARK} it asked ${turned.cores} cores with ${turned.inHand} said in hand and a load of ${turned.load} on the ${machine} here, so nothing was started (job ${turned.id}).`;
}

/**
 * What a shell turned away runs in place of its command: `line` on its
 * error output, and {@link TURNED_AWAY_EXIT}.
 */
export function turnedAwayCommand(line: string): string {
	return `printf '%s\\n' '${line.replaceAll("'", "")}' >&2\nexit ${TURNED_AWAY_EXIT}`;
}

/**
 * Keeps `turned` in the queue folder at `dir`, whole, for the record
 * to list.
 */
export function keepTurnedAway(dir: string, turned: TurnedAway): void {
	writeWhole(join(dir, `${turned.id}${ENDING}`), `${JSON.stringify(turned)}\n`);
}

function read(file: string): TurnedAway | undefined {
	try {
		const kept: unknown = JSON.parse(readFileSync(file, "utf8"));
		if (!isRecord(kept)) return undefined;
		const { id, what, cores, inHand, load, session, at } = kept;
		return typeof id === "string" &&
			typeof what === "string" &&
			wholeFrom(1, cores) &&
			wholeFrom(0, inHand) &&
			wholeFrom(0, load) &&
			typeof session === "string" &&
			typeof at === "string" &&
			!Number.isNaN(Date.parse(at))
			? { id, what, cores, inHand, load, session, at }
			: undefined;
	} catch {
		return undefined;
	}
}

/** Clears `file`, which a later keep clears where this one can't. */
function clear(file: string): void {
	try {
		rmSync(file, { force: true });
	} catch {
		// A name that can't be removed stops no keep.
	}
}

/**
 * The runs turned away in the queue folder at `dir` within
 * {@link TURNED_AWAY_FOR_MS} of `now`, oldest first: of one session's
 * tries at the same work the newest alone, so a sender trying again is
 * one run and not many, and the newest {@link TURNED_AWAY_AT_MOST} of
 * them. Clears the rest: what is older, what is dated past
 * {@link AHEAD_AT_MOST_MS} ahead, and what can't be read as one, since
 * each is written whole, so that is no run's half-written file.
 */
export function turnedAwayIn(dir: string, now: number): TurnedAway[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		return [];
	}
	const newestFirst: { file: string; turned: TurnedAway }[] = [];
	for (const name of names) {
		if (!name.endsWith(ENDING) || name.startsWith(".")) continue;
		const file = join(dir, name);
		const turned = read(file);
		const age = turned ? now - Date.parse(turned.at) : Number.NaN;
		if (turned && age >= -AHEAD_AT_MOST_MS && age < TURNED_AWAY_FOR_MS) {
			newestFirst.push({ file, turned });
		} else clear(file);
	}
	newestFirst.sort(
		(a, b) =>
			b.turned.at.localeCompare(a.turned.at) ||
			b.turned.id.localeCompare(a.turned.id),
	);
	const tried = new Set<string>();
	const within: TurnedAway[] = [];
	for (const { file, turned } of newestFirst) {
		const work = JSON.stringify([turned.session, turned.what]);
		if (tried.has(work) || within.length >= TURNED_AWAY_AT_MOST) clear(file);
		else within.push(turned);
		tried.add(work);
	}
	return within.reverse();
}
