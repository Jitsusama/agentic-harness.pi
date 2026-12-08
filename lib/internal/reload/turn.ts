/**
 * A reload after a move waits its turn on the machine.
 *
 * Every session that follows an install hears it move within seconds
 * of every other. Each then reloads at its own moment (follow.ts), and
 * on 7 December 26 sessions on one machine did so inside four minutes
 * of a release, 9 of them in one minute, while the person at its keys
 * was being slowed. A reload is never urgent: a session that has not
 * reloaded runs the code it ran a minute ago. So one session reloads
 * at a time, and the rest ask again.
 *
 * The turn is a file in pi's state, made whole under another name and
 * linked into place, which only one taker can do. It names who holds
 * it and since when. It is free again once its holder gives it back,
 * once its holder's process has gone, or {@link TURN_MS} from when it
 * was taken, so a reload that never came holds nobody for long. Only
 * a turn read as lapsed or as nonsense is cleared before the link, so
 * takers of a free turn can't clear each other's; two who both find
 * one lapsed in the same instant can still both come away with it,
 * which costs one doubled reload.
 */

import {
	linkSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";

/** How long a turn is held at most, given back or not. */
export const TURN_MS = 2 * 60_000;

/**
 * How long a session keeps its turn after its new runtime starts,
 * since a runtime's first seconds are its dearest.
 */
export const SETTLE_MS = 10_000;

/** How soon a session refused a turn asks again, before its own share. */
export const TURN_RETRY_MS = 5_000;

/**
 * How soon it asks again while a turn put off waits on its reload
 * (hold.ts): the hold is thirty seconds long, and a session that asked
 * every five to ten took the turn after the one being taken only by
 * luck where several waited.
 */
export const OWED_RETRY_MS = 1_000;

/**
 * Arm the next ask for a turn that was refused: at `at`, epoch ms, or
 * sooner where `sooner` says so at one of the looks taken every
 * `lookMs` on the way there. With no `lookMs` its one look is at `at`,
 * where it asks without asking `sooner`. Each timer it arms is handed
 * to `armed`, so its caller can call the ask off.
 */
export function askAgainAt(
	at: number,
	ask: () => void,
	armed: (timer: NodeJS.Timeout) => void,
	lookMs?: number,
	sooner: () => boolean = () => false,
): void {
	const wait = () => {
		const left = Math.max(0, at - Date.now());
		const timer = setTimeout(
			look,
			lookMs === undefined ? left : Math.min(left, lookMs),
		);
		timer.unref?.();
		armed(timer);
	};
	const look = () => {
		if (Date.now() >= at || sooner()) ask();
		else wait();
	};
	wait();
}

/**
 * The process a turn names once its holder is being started again: no
 * process at all, so the turn outlives the one that ends and is kept
 * until the new one gives it back or it lapses.
 */
const STARTING_AGAIN = 0;

/** Who holds a turn, and since when. */
interface Holder {
	readonly pid: number;
	readonly session: string;
	readonly at: number;
}

/** What a turn's place holds: a holder, nothing, or nobody's words. */
type Place = Holder | "nothing" | "nonsense";

/** What a turn is taken and judged with; all but the folder for tests. */
export interface TurnOptions {
	/** Where turns are kept. */
	readonly folder?: string;
	/** The time, epoch ms. */
	readonly now?: number;
	/** The taker's process. */
	readonly pid?: number;
	/** Whether a process still runs. */
	readonly alive?: (pid: number) => boolean;
	/** How many sessions may reload at once. */
	readonly atOnce?: number;
}

/** Where the machine's reload turns are kept. */
export function turnsFolder(): string {
	return stateDir("reload-turns");
}

/** Whether `error` is the file system's, with this `code`. */
function coded(error: unknown, code: string): boolean {
	return isRecord(error) && error.code === code;
}

/** Whether a process still runs, as far as this one may ask. */
function runs(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// A process that isn't ours to signal is still a process.
		return coded(error, "EPERM");
	}
}

/** What the turn's place at `path` holds; throws where it can't be read. */
function placeAt(path: string): Place {
	let said: string;
	try {
		said = readFileSync(path, "utf8");
	} catch (error) {
		if (coded(error, "ENOENT")) return "nothing";
		throw error;
	}
	try {
		const read: unknown = JSON.parse(said);
		if (!isRecord(read)) return "nonsense";
		const { pid, session, at } = read;
		return typeof pid === "number" &&
			typeof session === "string" &&
			typeof at === "number"
			? { pid, session, at }
			: "nonsense";
	} catch {
		return "nonsense";
	}
}

/** The places `atOnce` turns are kept at in `folder`. */
function placesIn(folder: string, atOnce: number): string[] {
	return Array.from({ length: atOnce }, (_, at) => join(folder, `${at}.json`));
}

/**
 * Take a turn to reload for `session`; false when every turn is held
 * by another session that still runs. A session that already holds
 * one keeps it, and its time, rather than taking a second. Where turns
 * can't be kept at all nobody is refused, since a reload that waits on
 * a folder nobody can write would wait for good.
 */
export function takeTurn(session: string, options: TurnOptions = {}): boolean {
	try {
		return taken(session, options);
	} catch {
		return true;
	}
}

/** {@link takeTurn}, throwing where the folder can't be read or written. */
function taken(
	session: string,
	{
		folder = turnsFolder(),
		now = Date.now(),
		pid = process.pid,
		alive = runs,
		atOnce = 1,
	}: TurnOptions,
): boolean {
	mkdirSync(folder, { recursive: true });
	const paths = placesIn(folder, atOnce);
	// Dated too far either side of now it has lapsed, so a clock set
	// back holds nobody longer than a turn lasts.
	const held = (place: Place): place is Holder =>
		typeof place === "object" &&
		Math.abs(now - place.at) < TURN_MS &&
		(place.pid === STARTING_AGAIN || alive(place.pid));
	const places = paths.map(placeAt);
	if (places.some((place) => held(place) && place.session === session)) {
		return true;
	}
	const mine = join(folder, `${pid}-${now}.taking`);
	writeFileSync(mine, JSON.stringify({ pid, session, at: now }));
	try {
		for (const [at, path] of paths.entries()) {
			const place = places[at] ?? "nothing";
			if (held(place)) continue;
			// Only what was read there is cleared: a place read as free is
			// left alone, so no taker clears the turn another just took.
			if (place !== "nothing") {
				try {
					unlinkSync(path);
				} catch (error) {
					if (!coded(error, "ENOENT")) throw error;
				}
			}
			try {
				linkSync(mine, path);
				return true;
			} catch (error) {
				// Another taker got this one; anything else is a folder that
				// can't keep turns, which refuses nobody.
				if (!coded(error, "EEXIST")) throw error;
			}
		}
		return false;
	} finally {
		try {
			unlinkSync(mine);
		} catch {
			// Gone already, or never made.
		}
	}
}

/**
 * Give back the turn `session` holds, if it holds one, and where
 * `takenBy` is given only one taken by then: a runtime that settles
 * gives back the turn its reload was started under, never one it took
 * since.
 */
export function giveTurnBack(
	session: string,
	folder: string = turnsFolder(),
	atOnce = 1,
	takenBy?: number,
): void {
	try {
		for (const path of placesIn(folder, atOnce)) {
			const place = placeAt(path);
			if (typeof place !== "object" || place.session !== session) continue;
			if (takenBy !== undefined && place.at > takenBy) continue;
			unlinkSync(path);
		}
	} catch {
		// A turn that can't be read or cleared lapses by itself.
	}
}

/**
 * Give back, `afterMs` on, a turn `session` took before `since`. Armed
 * here, with the session's id and the time alone, so the timer holds
 * only this module and the few it imports, never the follower that
 * asked: a runtime replaced inside those moments is let go at once,
 * where a timer made in its follower kept its whole copy of the code
 * until it fired. Keep this module's imports small for that reason;
 * tests/host/end-to-end/reload-frees.test.ts weighs what a reload
 * leaves.
 */
export function giveTurnBackAfter(
	session: string,
	since: number,
	afterMs: number,
): void {
	const settling = setTimeout(
		() => giveTurnBack(session, undefined, 1, since - 1),
		afterMs,
	);
	settling.unref?.();
}

/**
 * Keep the turn `session` holds through a start of its process: its
 * holder is about to end this process and start another, which gives
 * the turn back as it settles, or leaves it to lapse.
 */
export function passTurnOn(
	session: string,
	folder: string = turnsFolder(),
	atOnce = 1,
): void {
	try {
		for (const path of placesIn(folder, atOnce)) {
			const place = placeAt(path);
			if (typeof place !== "object" || place.session !== session) continue;
			const passing = `${path}.passing`;
			writeFileSync(passing, JSON.stringify({ ...place, pid: STARTING_AGAIN }));
			renameSync(passing, path);
		}
	} catch {
		// Unkept, the turn is free as its holder's process ends.
	}
}
