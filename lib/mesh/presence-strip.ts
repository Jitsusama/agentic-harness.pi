/**
 * The strip a presence holds: the three lines pinned above its
 * session's input, each with when it was said, so whoever reads
 * presences reads where a session stands and how old that word is
 * (lib/internal/session/strip.ts says why).
 *
 * A line is a session's own words, so a reader holds each to one line
 * of bounded length and its time to one two machines place alike, and
 * leaves out what doesn't read so. A presence is read by every peer,
 * crosses a link whole and is kept a day after its session ends, so a
 * credential a line quoted is scrubbed as it is said, as a want's line
 * and a job's label are (council 000015).
 */

import { isRecord } from "../internal/record.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import {
	type SaidStrip,
	STRIP_PARTS,
	type StripPart,
} from "../internal/session/strip.ts";
import { cutWhole, oneLine } from "./one-line.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** The most characters of a line a presence holds, before the mark of a cut. */
export const STRIP_CHARS = 200;

/** One line as a presence holds it. */
export interface StripLine {
	readonly text: string;
	/** When it was said, as an ISO time in UTC. */
	readonly at: string;
}

/** The strip as a presence holds it: each line that stands. */
export type Strip = Readonly<Partial<Record<StripPart, StripLine>>>;

/** The furthest time from 1970, either way, that is a date at all. */
const TIME_MOST_MS = 8.64e15;

/** A line's words on one line, its secrets out of sight, cut to what a presence holds. */
function held(text: string): string {
	return cutWhole(oneLine(scrubSecrets(text).text), STRIP_CHARS);
}

/** The strip a presence says for `said`, or nothing when no line stands. */
export function stripToSay(said: SaidStrip): Strip | undefined {
	const strip: Partial<Record<StripPart, StripLine>> = {};
	for (const part of STRIP_PARTS) {
		const line = said[part];
		if (line === undefined) continue;
		const text = held(line.text);
		if (text === "" || !(Math.abs(line.at) <= TIME_MOST_MS)) continue;
		const at = zonedTimeOf(new Date(line.at).toISOString());
		if (at !== undefined) strip[part] = { text, at };
	}
	return Object.keys(strip).length > 0 ? strip : undefined;
}

/** The strip a presence read from disk says, each line held to its shape. */
export function stripSaid(value: unknown): { strip?: Strip } {
	if (!isRecord(value)) return {};
	const strip: Partial<Record<StripPart, StripLine>> = {};
	for (const part of STRIP_PARTS) {
		const line = value[part];
		if (!isRecord(line) || typeof line.text !== "string") continue;
		const text = held(line.text);
		const at = zonedTimeOf(line.at);
		if (text !== "" && at !== undefined) strip[part] = { text, at };
	}
	return Object.keys(strip).length > 0 ? { strip } : {};
}
