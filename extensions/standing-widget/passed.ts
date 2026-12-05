/**
 * Work that has passed the strip's Now line.
 *
 * The strip is only as true as its last call. By 4 December Joel had
 * asked a session "where are we at?" 28 times in a fortnight, and the
 * window he asked last had gone on through shell and quest work under
 * a Now line from before it. A line can't know it is behind, but the
 * harness can count the turns of the session's own work that have
 * ended since the line was said. Past {@link PASSED_TURNS} of them and
 * {@link PASSED_MS}, the session is told once, in the run under way,
 * and the strip itself says how much work has gone by, so a person
 * reading it knows how far to trust the line.
 *
 * Both measures, since neither alone says the line is behind: a burst
 * of quick turns on one task leaves it true, and a session that
 * stopped hours ago did no work the line misses. Whether what the
 * session does has changed is its own to say; saying the same words
 * again moves the line's time and clears the count.
 */

import { isRecord } from "../../lib/internal/record.ts";
import { count } from "../../lib/ui/count.ts";
import type { Standing } from "./standing.ts";
import { timeOf } from "./strip.ts";

/** How many turns of work end before the Now line may be behind them. */
export const PASSED_TURNS = 30;

/** How long ago the Now line must also have been said. */
export const PASSED_MS = 20 * 60_000;

/** The note that work has passed the Now line. */
export const PASSED_MESSAGE = "standing-passed";

/** The session's own work since its Now line was said. */
export interface Passed {
	/**
	 * When the Now line was said, or, for a session with none, when its
	 * work began; nothing before it has done any.
	 */
	readonly since?: number;
	/** How many turns have ended since then. */
	readonly turns: number;
}

/** Whether enough work, over long enough, has passed the Now line. */
export function hasPassed(passed: Passed, now: number): boolean {
	return (
		passed.since !== undefined &&
		passed.turns >= PASSED_TURNS &&
		now - passed.since >= PASSED_MS
	);
}

/** When a session entry was made, as its message or the entry says. */
function madeAt(entry: Record<string, unknown>): number | undefined {
	const message = entry.message;
	if (isRecord(message) && typeof message.timestamp === "number") {
		return Number.isFinite(message.timestamp) ? message.timestamp : undefined;
	}
	if (typeof entry.timestamp !== "string") return undefined;
	const at = Date.parse(entry.timestamp);
	return Number.isNaN(at) ? undefined : at;
}

/**
 * The work a branch's `entries` show since `standing`'s Now line was
 * said, and whether the session was told of it since: each answer of
 * the model's is a turn, so a session started again counts on from
 * what its log holds rather than from nought.
 */
export function passedIn(
	entries: readonly unknown[],
	standing: Standing,
): { passed: Passed; told: boolean } {
	const made = entries.flatMap((entry) => {
		if (!isRecord(entry)) return [];
		const at = madeAt(entry);
		return at === undefined ? [] : [{ entry, at }];
	});
	const answers = made.filter(
		({ entry }) =>
			entry.type === "message" &&
			isRecord(entry.message) &&
			entry.message.role === "assistant",
	);
	const since = standing.now?.at ?? answers[0]?.at;
	if (since === undefined) return { passed: { turns: 0 }, told: false };
	return {
		passed: {
			since,
			turns: answers.filter(({ at }) => at > since).length,
		},
		told: made.some(
			({ entry, at }) =>
				entry.type === "custom_message" &&
				entry.customType === PASSED_MESSAGE &&
				at > since,
		),
	};
}

/** What the strip says of work that has passed the Now line. */
export function passedSaid(passed: Passed): string {
	return `${count(passed.turns, "turn")} of work since`;
}

/** What the session is told once work has passed its Now line. */
export function passedNote(
	standing: Standing,
	passed: Passed,
	now: number,
): string {
	const today = new Date(now);
	const turns = count(passed.turns, "turn");
	const line = standing.now;
	if (line === undefined) {
		const since =
			passed.since === undefined
				? ""
				: ` since ${timeOf(new Date(passed.since), today)}`;
		return `${turns} of your work have ended${since} with no Now line on the strip above the input, which is where the person reads what this session is doing. Say it with standing, in a few plain words they read at a glance, and Landed or Waiting on where those changed.`;
	}
	return `The strip's Now line was said at ${timeOf(new Date(line.at), today)} ("${line.text.replaceAll('"', "'")}"), and ${turns} of your work have ended since, which the strip now says beside it. If the line still says what you are doing, say it again with standing so its time moves; if not, say what you do now, and Landed or Waiting on where those changed.`;
}
