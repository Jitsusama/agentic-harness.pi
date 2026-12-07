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
 * once its holder's process has gone, or {@link TURN_MS} after it was
 * taken, so a reload that never came holds nobody for long. Two takers
 * who both find it lapsed in the same instant can both come away with
 * it; that costs one doubled reload, which is what every reload was
 * before this.
 */

import {
	linkSync,
	mkdirSync,
	readFileSync,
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

/** Who holds a turn, and since when. */
interface Holder {
	readonly pid: number;
	readonly session: string;
	readonly at: number;
}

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

/** Whether a process still runs, as far as this one may ask. */
function runs(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// A process that isn't ours to signal is still a process.
		return isRecord(error) && error.code === "EPERM";
	}
}

/** Who holds the turn kept at `path`, if it reads as one. */
function holderAt(path: string): Holder | undefined {
	try {
		const read: unknown = JSON.parse(readFileSync(path, "utf8"));
		if (!isRecord(read)) return undefined;
		const { pid, session, at } = read;
		return typeof pid === "number" &&
			typeof session === "string" &&
			typeof at === "number"
			? { pid, session, at }
			: undefined;
	} catch {
		// No file, or one nobody can read as a holder: nobody holds it.
		return undefined;
	}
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
	const paths = Array.from({ length: atOnce }, (_, at) =>
		join(folder, `${at}.json`),
	);
	const held = (holder: Holder | undefined): holder is Holder =>
		holder !== undefined && now - holder.at < TURN_MS && alive(holder.pid);
	const holders = paths.map(holderAt);
	if (holders.some((holder) => held(holder) && holder.session === session)) {
		return true;
	}
	const mine = join(folder, `${pid}-${now}.taking`);
	writeFileSync(mine, JSON.stringify({ pid, session, at: now }));
	try {
		for (const [at, path] of paths.entries()) {
			if (held(holders[at])) continue;
			try {
				unlinkSync(path);
			} catch {
				// Nothing there, or another taker cleared it first; the link
				// says who got it.
			}
			try {
				linkSync(mine, path);
				return true;
			} catch {
				// Another taker got this one.
			}
		}
		return false;
	} finally {
		unlinkSync(mine);
	}
}

/** Give back the turn `session` holds, if it holds one. */
export function giveTurnBack(
	session: string,
	folder: string = turnsFolder(),
	atOnce = 1,
): void {
	for (let at = 0; at < atOnce; at += 1) {
		const path = join(folder, `${at}.json`);
		if (holderAt(path)?.session !== session) continue;
		try {
			unlinkSync(path);
		} catch {
			// Already gone, which is what was wanted.
		}
	}
}
