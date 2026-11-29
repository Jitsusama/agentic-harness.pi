/**
 * Resting a conversation the host still holds whose child was given up
 * before it ran there (F167). A start's bounded resume gives a starved
 * child up at its listen or answer time, and a conversation that never
 * parked has no marker naming the host's wake file, so restsParked,
 * which rests only one that parked, declines it and nothing would watch
 * its wake: a message sent to it would wait for a window. This writes
 * the marker a park writes, naming this host's wake file, so a sender
 * finds where to wake it, and then takes it on as restsParked does.
 * One a wake gave up is still watched by the sleeper that woke it, which
 * keeps its refused wake and the calls its park carried: only its
 * marker, which its pi's start may have cleared, is written back.
 */
import type { RosterEntry } from "../../lib/core/session/roster.ts";
import type { Booted } from "../../lib/internal/machine/booted.ts";
import {
	clearParked,
	clearParkedNaming,
	parkFolder,
	readParked,
	writeParked,
} from "../../lib/internal/session/park.ts";

/** Where a given-up conversation is rested, as the engine keeps it. */
export interface GivenUpPlace {
	/** Whether this host runs the conversation now. */
	runs(sessionId: string): boolean;
	/** The wake file this host watches for it. */
	wakeFile(sessionId: string): string;
	/** Whether this host watches its wake already, as a woken one's sleeper does. */
	watches(sessionId: string): boolean;
	/** Take it on resting, as restsParked does once its marker stands. */
	takeOn(entry: RosterEntry): void;
	/** Where park markers are kept; park-workflow's by default. */
	folder?: string;
	/** When the machine booted, which tells a marker of an earlier boot; the kernel's by default. */
	booted?: Booted;
	/** The host process that rests it, named as the parker. */
	readonly pid: number;
}

/**
 * Rest `entry` as parked, answering nothing once it rests: refused,
 * answering why, while this host runs it or a marker from this boot
 * names another holder's wake. Else its marker is written naming this
 * host's wake file, unless it names that already (a marker from an
 * earlier boot is overwritten, as no holder of that boot still runs),
 * and it is taken on, unless its wake is watched already, as a woken
 * one's is, which keeps that watch. A take-on that throws removes the marker it
 * wrote, so no sender is sent to a wake nothing watches.
 */
export function restGivenUp(
	entry: RosterEntry,
	place: GivenUpPlace,
): string | undefined {
	const { sessionId } = entry;
	if (place.runs(sessionId)) return "this host runs it now";
	const folder = place.folder ?? parkFolder();
	const wake = place.wakeFile(sessionId);
	const marker = place.booted
		? readParked(sessionId, folder, place.booted)
		: readParked(sessionId, folder);
	if (marker !== undefined && marker.wake !== wake)
		return `its marker names another holder's wake, ${marker.wake}`;
	if (marker === undefined)
		writeParked(
			{
				session: sessionId,
				sessionFile: entry.file,
				cwd: entry.cwd,
				// Its addresses are its own pi's to say, which never ran here.
				addresses: [],
				...(entry.quest ? { quest: entry.quest } : {}),
				parkedAt: new Date().toISOString(),
				pid: place.pid,
				wake,
			},
			folder,
		);
	if (place.watches(sessionId)) return undefined;
	try {
		place.takeOn(entry);
	} catch (error) {
		if (marker === undefined) clearParked(sessionId, folder);
		throw error;
	}
	return undefined;
}

/**
 * Leave `entry`, resting, for the host's next start to resume, as a stop
 * that refused its wake after its child crashed mid-turn asks (F139):
 * the marker from this boot naming this host's wake file is cleared, so
 * that start's restsParked declines it and the start resumes it, as a
 * restart carries other cut-off turns on. Answers why, doing nothing,
 * while this host runs it or the marker names another holder's wake.
 * No marker from this boot leaves nothing to clear.
 */
export function leaveToStart(
	entry: RosterEntry,
	place: Pick<GivenUpPlace, "runs" | "wakeFile" | "folder" | "booted">,
): string | undefined {
	const { sessionId } = entry;
	if (place.runs(sessionId)) return "this host runs it now";
	const folder = place.folder ?? parkFolder();
	// Checked and cleared as one, so another holder's marker written as it
	// is checked stands (F19 on #2423).
	const wake = place.wakeFile(sessionId);
	const other = place.booted
		? clearParkedNaming(sessionId, wake, folder, place.booted)
		: clearParkedNaming(sessionId, wake, folder);
	return other === undefined
		? undefined
		: `its marker names another holder's wake, ${other.wake}`;
}
