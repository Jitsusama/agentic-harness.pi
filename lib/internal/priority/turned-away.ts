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
 * those the runs in hand said (queue-record.ts's `runningCores`) or
 * the machine's load over the last minute, whichever is more. The
 * greater, not the sum: a run that said its cores is in the load too,
 * and the load counts what said none and what the queue holds no job
 * for, which no sum of what was said sees. A run a moment old is in
 * no load yet, which is what saying is for. A command that says no
 * cores of its own waits as any run does, and so does every command
 * that doesn't ask.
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

/** The ending of the file a run turned away leaves in the queue folder. */
const ENDING = ".refused";

/** A run the machine turned away, as the queue's record lists it. */
export interface TurnedAway {
	/** The id its job would have had. */
	readonly id: string;
	/** The work, as the queue names it. */
	readonly what: string;
	/** The cores it said it would use. */
	readonly cores: number;
	/** The cores the runs in hand had said, as it was turned away. */
	readonly inHand: number;
	/** The machine's load over the minute before, rounded up. */
	readonly load: number;
	/** The session that asked. */
	readonly session: string;
	/** When. */
	readonly at: string;
}

/** The part of the queue's record a run is turned away by. */
export interface CoresInHand {
	readonly machine?: { readonly cores?: unknown };
	readonly room?: { readonly runningCores?: { readonly said?: unknown } };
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
	/** The cores its runs in hand said. */
	readonly inHand: number;
	/** Its load over the last minute, rounded up. */
	readonly load: number;
}

/**
 * The figures of a machine too full for a run of `cores`: the cores
 * its runs in hand said, as `record`, the queue's, says them, or
 * `load1`, its load over the last minute rounded up, whichever is
 * more, pass the machine's with this run's. Nothing where it fits,
 * where the record says neither the machine's cores nor its runs', as
 * one a keeper on older code wrote, or for more cores than the machine
 * has, which is no count a run uses here (job.ts's `coresOf`).
 */
export function fullFor(
	cores: number,
	record: CoresInHand | undefined,
	load1: number,
): Full | undefined {
	const machine = record?.machine?.cores;
	const inHand = record?.room?.runningCores?.said;
	if (!wholeFrom(1, machine) || !wholeFrom(1, cores) || cores > machine) {
		return undefined;
	}
	if (!wholeFrom(0, inHand)) return undefined;
	const load = Number.isFinite(load1) && load1 > 0 ? Math.ceil(load1) : 0;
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
		if (typeof kept !== "object" || kept === null) return undefined;
		const { id, what, cores, inHand, load, session, at } = kept as Record<
			string,
			unknown
		>;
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

/**
 * The runs turned away in the queue folder at `dir` within
 * {@link TURNED_AWAY_FOR_MS} of `now`, oldest first. Clears what is
 * older, and what can't be read as one: each is written whole, so that
 * is no run's half-written file.
 */
export function turnedAwayIn(dir: string, now: number): TurnedAway[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		return [];
	}
	const within: TurnedAway[] = [];
	for (const name of names) {
		if (!name.endsWith(ENDING) || name.startsWith(".")) continue;
		const file = join(dir, name);
		const turned = read(file);
		const age = turned ? now - Date.parse(turned.at) : Number.POSITIVE_INFINITY;
		if (turned && age < TURNED_AWAY_FOR_MS) within.push(turned);
		else rmSync(file, { force: true });
	}
	return within.sort(
		(a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
	);
}
