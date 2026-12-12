/**
 * When a pass over the host engine's folders may run.
 *
 * Removing two gibibytes of stores is felt on the disk a person is
 * working at, so a pass rides only in a sweep that began in the
 * hours they are least likely there, 06:00Z to 10:00Z, or while
 * their own word says they are away; and never beside an act the
 * machine has armed, nor within three minutes of the machine having
 * switched to a new build or taken an install, when everything on it
 * starts again and reads the disk at once. Whether a call is on is
 * asked by the caller, who can.
 *
 * A switch or an install is read from the links each moves: a link
 * is made anew and moved into place, so its own date is that moment.
 */

import { lstatSync } from "node:fs";

/** How long after a switch or an install no pass runs. */
const AFTER_SWITCH_MS = 3 * 60 * 1000;

/** The minutes of the day, UTC, a sweep may begin in and carry a pass. */
const FROM_MINUTE = 6 * 60;
const TO_MINUTE = 10 * 60;

/**
 * The links a switch of the machine to a new build, or an install
 * laid on it, puts in place: the system's own, and the one a room's
 * node lays its harness under (reload/laid.ts, which a script can't
 * reach).
 */
export const SWITCH_LINKS: readonly string[] = [
	"/run/current-system",
	"/nix/var/nix/profiles/node-harness",
];

/** What a pass is weighed against. */
export interface PassMoment {
	/** When the sweep the pass rides in began. */
	readonly began: number;
	/** The moment the pass would begin. */
	readonly now: number;
	/** Whether the person's own word says they are away. */
	readonly away: boolean;
	/** The act the machine has armed, in words, where there is one. */
	readonly armed?: string | undefined;
	/** When the machine last switched or took an install, where a link says. */
	readonly switched?: number | undefined;
}

/** Why no pass runs at this moment, or nothing where one may. */
export function whyNoEnginePass(moment: PassMoment): string | undefined {
	const began = new Date(moment.began);
	const minute = began.getUTCHours() * 60 + began.getUTCMinutes();
	if (!moment.away && (minute < FROM_MINUTE || minute > TO_MINUTE))
		return `this sweep began at ${began.toISOString().slice(11, 16)}Z, outside 06:00Z to 10:00Z, and the person is not away`;
	if (moment.armed !== undefined) return `the machine has ${moment.armed}`;
	// A date ahead of the clock is as near as one can be.
	if (
		moment.switched !== undefined &&
		moment.now - moment.switched < AFTER_SWITCH_MS
	)
		return "the machine switched or took an install within three minutes";
	return undefined;
}

/**
 * When the newest of `links` was put in place, by its own dates and
 * following none; nothing where none of them stands.
 */
export function lastSwitched(links: readonly string[]): number | undefined {
	let newest: number | undefined;
	for (const link of links) {
		try {
			const own = lstatSync(link);
			newest = Math.max(newest ?? 0, own.mtimeMs, own.ctimeMs);
		} catch {
			// No such link on this machine: it says nothing of a switch.
		}
	}
	return newest;
}
