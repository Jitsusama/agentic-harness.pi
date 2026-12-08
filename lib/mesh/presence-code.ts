/**
 * What code a session runs, as its presence holds it.
 *
 * A presence is read by every peer and by a machine's node, on this
 * machine and past it, so what a session says of its code is held here
 * to what such a reader may take: each of its words on one line, cut
 * to a length, with no secret in sight, and its time as an ISO time in
 * UTC. A reason is the follower's own words, which can quote what its
 * holder answered.
 */

import { isRecord } from "../internal/record.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import {
	type FollowState,
	isFollowState,
	type SaidCode,
} from "../internal/session/code.ts";
import { cutWhole, oneLine } from "./one-line.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** The most characters of each of its words a presence holds, before the mark of a cut. */
export const CODE_CHARS = 200;

/** What a session runs, as a presence holds it. */
export interface Code {
	/** The version it runs: a commit, or the name of the folder it loaded. */
	readonly runs: string;
	/** Whether it follows its install; missing from one that follows none. */
	readonly follow?: FollowState;
	/** Why it waits or cannot. */
	readonly why?: string;
	/** Since when it has stood so, as an ISO time in UTC. */
	readonly since: string;
	/**
	 * When the code it runs was loaded, as an ISO time in UTC: a
	 * rollover or a resume leaves it and a reload moves it, so it is the
	 * load a reload is counted by, where `since` moves with each change
	 * of `follow`. Missing from a session of a version before it was
	 * said.
	 */
	readonly loaded?: string;
}

/** The furthest time from 1970, either way, that is a date at all. */
const TIME_MOST_MS = 8.64e15;

/** A time in milliseconds as an ISO time in UTC, or nothing where it is no date. */
function timeSaid(ms: number): string | undefined {
	if (!(Math.abs(ms) <= TIME_MOST_MS)) return undefined;
	return zonedTimeOf(new Date(ms).toISOString());
}

/** Words on one line, their secrets out of sight, cut to what a presence holds. */
function held(text: string): string {
	return cutWhole(oneLine(scrubSecrets(text).text), CODE_CHARS);
}

/** The code a presence says for `said`, or nothing when it names no version or time. */
export function codeToSay(said: SaidCode): Code | undefined {
	const runs = held(said.runs);
	const since = timeSaid(said.at);
	if (runs === "" || since === undefined) return undefined;
	const why = said.why === undefined ? "" : held(said.why);
	const loaded = said.loaded === undefined ? undefined : timeSaid(said.loaded);
	return {
		runs,
		...(said.follow === undefined ? {} : { follow: said.follow }),
		...(why === "" ? {} : { why }),
		since,
		...(loaded === undefined ? {} : { loaded }),
	};
}

/** The code a presence read from disk says, held to its shape. */
export function codeSaid(value: unknown): { code?: Code } {
	if (!isRecord(value) || typeof value.runs !== "string") return {};
	const runs = held(value.runs);
	const since = zonedTimeOf(value.since);
	if (runs === "" || since === undefined) return {};
	const why = typeof value.why === "string" ? held(value.why) : "";
	const loaded = zonedTimeOf(value.loaded);
	return {
		code: {
			runs,
			...(isFollowState(value.follow) ? { follow: value.follow } : {}),
			...(why === "" ? {} : { why }),
			since,
			...(loaded === undefined ? {} : { loaded }),
		},
	};
}
