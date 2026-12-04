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
 * So a line the person says after a stretch nobody attended has a note
 * behind it asking for the standing once the line is answered, and a
 * session whose Landed line names nothing of a change it merged is
 * told which change and when. Each is said once; the words here are
 * theirs.
 */

import { isRecord } from "../../lib/internal/record.ts";
import {
	isPersonsOwnText,
	userTextOf,
} from "../../lib/internal/session/driven.ts";
import {
	type Landing,
	namesLanding,
} from "../../lib/internal/session/landings.ts";
import { cutWhole } from "../../lib/mesh/one-line.ts";
import {
	oneLine,
	STANDING_PARTS,
	type Standing,
	type StandingPart,
} from "./standing.ts";
import { timeOf } from "./strip.ts";

/**
 * The note that the person is owed the standing: the custom message
 * that carries it behind their line, and the entry that records which
 * line it stands behind.
 */
export const OWED_MESSAGE = "standing-owed";

/** The note that the Landed line names nothing of a landing. */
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

/** The most of a merged change's title a note quotes. */
const TITLE_CUT = 120;

/** What has gone by since the person last said a line here. */
export interface Stretch {
	/** When they last said a line here, when they ever did. */
	readonly lastLineAt?: number;
	/** When the session began, for one nobody said a line in. */
	readonly ranSince?: number;
	/** Whether a run since then went on with nobody attending. */
	readonly ranAway: boolean;
}

/** A run, as far as who attended it. */
export interface Run {
	/** Whether the person was away as it began. */
	readonly awayAtStart: boolean;
	/** Whether a line of the person's started it or was read in it. */
	readonly theirs: boolean;
}

/**
 * Whether a run now over went on with nobody attending. One the person
 * didn't speak in did when they were away as it began or as it ended.
 * One they spoke in is theirs, away or not, since a line from the
 * launcher ends no absence and a cloud room is away always: it counts
 * only when they left during it, as "carry on, I'm off" does.
 */
export function ranUnattended(run: Run, awayAtEnd: boolean): boolean {
	return run.theirs
		? awayAtEnd && !run.awayAtStart
		: run.awayAtStart || awayAtEnd;
}

/**
 * Whether a line the person says at `now` is owed the standing: the
 * last they said here, or the start of a session they never spoke in,
 * is an hour or more old; or work ran with nobody attending, and they
 * last spoke ten minutes ago or more.
 */
export function owesStanding(stretch: Stretch, now: number): boolean {
	const since = stretch.lastLineAt ?? stretch.ranSince;
	if (since === undefined) return stretch.ranAway;
	return now - since >= (stretch.ranAway ? SAME_SITTING_MS : UNATTENDED_MS);
}

/** When a session entry was made, as its message or the entry says. */
function madeAt(entry: unknown): number | undefined {
	if (!isRecord(entry)) return undefined;
	const message = entry.message;
	if (isRecord(message) && typeof message.timestamp === "number") {
		return Number.isFinite(message.timestamp) ? message.timestamp : undefined;
	}
	if (typeof entry.timestamp !== "string") return undefined;
	const at = Date.parse(entry.timestamp);
	return Number.isNaN(at) ? undefined : at;
}

/** The person's last line among a branch's `entries`, or none. */
function lastLineIn(entries: readonly unknown[]): unknown {
	for (let at = entries.length - 1; at >= 0; at--) {
		const text = userTextOf(entries[at]);
		if (text !== undefined && isPersonsOwnText(text)) return entries[at];
	}
	return undefined;
}

/**
 * The stretch a session that starts again is in, from its branch's
 * `entries`: the person's last line among them and when the first was
 * made, neither later than `now`, since a clock set back must not put
 * a line in the future. Whether work ran unattended isn't kept, so it
 * starts as not.
 */
export function stretchOf(entries: readonly unknown[], now: number): Stretch {
	const lastLineAt = madeAt(lastLineIn(entries));
	const ranSince = madeAt(entries[0]);
	return {
		...(lastLineAt === undefined
			? {}
			: { lastLineAt: Math.min(lastLineAt, now) }),
		...(ranSince === undefined ? {} : { ranSince: Math.min(ranSince, now) }),
		ranAway: false,
	};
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

/** How long ago, in the words a person would use, never rounded up a unit. */
function ago(ms: number): string {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 120) return `${minutes} minutes`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return `${hours} hours`;
	return `${Math.floor(hours / 24)} days`;
}

/**
 * What stands behind a line the person is owed the standing with, said
 * at `now`: to answer the line first, as every other word about their
 * lines says, and then where things stand, with the strip as it reads,
 * so the reply starts from what was last said rather than from memory.
 */
export function owedNote(
	stretch: Stretch,
	standing: Standing,
	now: number,
): string {
	const since =
		stretch.lastLineAt === undefined
			? "The message before this one is the first the person has said here"
			: `The message before this one is the person's first here in ${ago(now - stretch.lastLineAt)}`;
	const away = stretch.ranAway
		? ", and work ran here with nobody attending"
		: "";
	const strip = stripSaid(standing, new Date(now));
	return [
		`${since}${away}. Answer what they said first. Then, in the same reply, say where things stand in three or four plain lines they can read cold: what landed since, what you are doing now, and what waits on them or on anyone else.`,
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

/** A plan item's reference, as a ticked item lands: its document's id and number. */
const PLAN_ITEM = /^[A-Z]+-\d{8}-[A-Z0-9]+(#|$)/;

/**
 * Whether a landing is one the Landed line is for: a change merged,
 * read back or not, and never a ticked plan item, which lands too.
 */
export function isMerge(landing: Landing): boolean {
	return !PLAN_ITEM.test(landing.ref);
}

/**
 * The landing the Landed line is behind, or none: the newest change
 * the session merged, when the line neither names it nor was said
 * since it. A landing's time is when it was said, which for a queued
 * change is up to five minutes after it merged, so a line that names
 * the change has caught up whatever the clocks say.
 */
export function landedBehind(
	standing: Standing,
	newest: Landing | undefined,
): Landing | undefined {
	if (newest === undefined) return undefined;
	const landedAt = Date.parse(newest.at);
	if (Number.isNaN(landedAt)) return undefined;
	const line = standing.landed;
	if (line === undefined) return newest;
	if (namesLanding(line.text, [newest])) return undefined;
	return line.at < landedAt ? newest : undefined;
}

/** A merged change's title as a note quotes it: one line, cut, in quotes. */
function quoted(title: string): string {
	return `"${cutWhole(oneLine(title).replaceAll('"', "'"), TITLE_CUT)}"`;
}

/** What the session is told when the Landed line is behind `landing`. */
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
			: `the strip's Landed line was last said at ${timeOf(new Date(line.at), today)} (${quoted(line.text)})`;
	return `${landing.ref} was said landed at ${when}, titled ${quoted(landing.what)}, and ${strip}. If the line doesn't already say it, set it with standing, in a few plain words the person reads at a glance.`;
}
