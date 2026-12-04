/**
 * What a turn is told of the standing, beyond the strip it keeps.
 *
 * The strip answers "where are we at?" for a person looking at the
 * window. Two things it didn't answer by 4 December, when Joel had to
 * ask a window that question for the twenty-sixth time in a fortnight.
 * A person coming back after hours reads the reply to what they typed,
 * which took their line as the whole of the matter and said nothing of
 * what happened meanwhile. And a strip is only as true as its last
 * call: a session that merged a change and went on left "Landed"
 * naming the change before.
 *
 * So a turn the person starts after a stretch nobody attended is told
 * to open with the standing, and a turn that follows a landing the
 * Landed line is older than is told which landing and when. Both are
 * notes beside the turn, said once each; the words here are theirs.
 */

import type { Landing } from "../../lib/internal/session/landings.ts";
import {
	STANDING_PARTS,
	type Standing,
	type StandingPart,
} from "./standing.ts";
import { timeOf } from "./strip.ts";

/** The custom entry each line the person says here is kept as. */
export const PERSON_LINE_ENTRY = "standing-person-line";

/** The note that the person is owed the standing first. */
export const OWED_MESSAGE = "standing-owed";

/** The note that the Landed line is older than a landing. */
export const STALE_MESSAGE = "standing-stale";

/**
 * How long after the person's last line a new one is owed the standing:
 * an hour is past what anybody holds in their head of a session among
 * thirty.
 */
export const UNATTENDED_MS = 60 * 60_000;

/**
 * How lately the person must have spoken for work that ran while they
 * were away to owe them nothing: "I'm off, carry on" and a second
 * thought typed a minute later is one sitting, not a return.
 */
export const SAME_SITTING_MS = 10 * 60_000;

/** What has gone by since the person last said a line here. */
export interface Stretch {
	/** When they last said a line here, when they ever did. */
	readonly lastLineAt?: number;
	/** When the first run since then began, for a session nobody typed in. */
	readonly ranSince?: number;
	/** Whether a run since then began or ended while they were away. */
	readonly ranAway: boolean;
}

/**
 * Whether a line the person says at `now` is owed the standing: the
 * last they said here, or the first run of a session they never typed
 * in, is an hour or more old; or work ran while they were away, and
 * they last spoke ten minutes ago or more.
 */
export function owesStanding(stretch: Stretch, now: number): boolean {
	const since = stretch.lastLineAt ?? stretch.ranSince;
	if (since === undefined) return stretch.ranAway;
	return now - since >= (stretch.ranAway ? SAME_SITTING_MS : UNATTENDED_MS);
}

/**
 * The latest time the person said a line here, kept among `entries`, a
 * session branch's, or none.
 */
export function lastLineOf(entries: readonly unknown[]): number | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries[at];
		if (
			typeof entry === "object" &&
			entry !== null &&
			"type" in entry &&
			entry.type === "custom" &&
			"customType" in entry &&
			entry.customType === PERSON_LINE_ENTRY &&
			"data" in entry &&
			typeof entry.data === "object" &&
			entry.data !== null &&
			"at" in entry.data &&
			typeof entry.data.at === "number" &&
			Number.isFinite(entry.data.at)
		) {
			return entry.data.at;
		}
	}
	return undefined;
}

/** How each line is named to the model, as the strip names it. */
const NAMED: Record<StandingPart, string> = {
	landed: "Landed",
	now: "Now",
	waitingOn: "Waiting on",
};

/** The strip's lines as the model is handed them, each with its time. */
function stripSaid(standing: Standing, today: Date): string[] {
	return STANDING_PARTS.flatMap((part) => {
		const line = standing[part];
		return line
			? [
					`${NAMED[part]}: ${line.text} (said ${timeOf(new Date(line.at), today)})`,
				]
			: [];
	});
}

/** How long ago, in the words a person would use. */
function ago(ms: number): string {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 90) return `${minutes} minutes`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours} hours`;
	return `${Math.round(hours / 24)} days`;
}

/**
 * What the turn is told when the person is owed the standing: to open
 * with it, and the strip as it reads, so the reply starts from what was
 * last said rather than from memory.
 */
export function owedNote(
	stretch: Stretch,
	standing: Standing,
	now: number,
): string {
	const since =
		stretch.lastLineAt === undefined
			? "The person has said nothing here until now"
			: `The person last said a line here ${ago(now - stretch.lastLineAt)} ago`;
	const away = stretch.ranAway
		? ", and work ran here while they were away"
		: "";
	const strip = stripSaid(standing, new Date(now));
	return [
		`${since}${away}. Open your reply with where things stand, in three or four plain lines they can read cold: what landed since, what you are doing now, and what waits on them or on anyone else. Then deal with what they said.`,
		...(strip.length === 0
			? [
					"The strip above the input says nothing yet; set it with standing as you answer.",
				]
			: [
					"The strip above the input reads:",
					...strip,
					"Say things as they are now, and where the strip is behind, set it right with standing.",
				]),
	].join("\n");
}

/**
 * The landing the Landed line is older than, or none: the newest thing
 * the session landed, when the line was last said before it or never.
 */
export function landedBehind(
	standing: Standing,
	newest: Landing | undefined,
): Landing | undefined {
	if (newest === undefined) return undefined;
	const landedAt = Date.parse(newest.at);
	if (Number.isNaN(landedAt)) return undefined;
	const said = standing.landed?.at;
	return said === undefined || said < landedAt ? newest : undefined;
}

/** What the turn is told when the Landed line is behind `landing`. */
export function staleNote(
	standing: Standing,
	landing: Landing,
	now: number,
): string {
	const today = new Date(now);
	const when = timeOf(new Date(Date.parse(landing.at)), today);
	const line = standing.landed;
	const strip =
		line === undefined
			? "the strip's Landed line says nothing"
			: `the strip's Landed line was last said at ${timeOf(new Date(line.at), today)} ("${line.text}")`;
	return `${landing.ref} landed at ${when} (${landing.what}), and ${strip}. Set it with standing, in a few plain words the person reads at a glance.`;
}
