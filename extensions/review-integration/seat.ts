/**
 * The ask a review seat was started with, taken up again when pi
 * starts on the seat, and what the seat's own log keeps of it.
 *
 * A seat started on the person's ask for a review holds that ask for
 * its life (asked.ts): for its review, and for each reply and
 * follow-up on the change the ask is of. What it held lived in one
 * process, so a seat whose machine started pi again had lost it, and
 * wrote its words for a line typed in a window the person, who asked
 * on another machine, never opens (Joel, 9 December).
 *
 * Whose the ask is, is in no log. A start on the seat reads the seed
 * it was first started with, handed to it or kept in the session's
 * log (lib/internal/quest/sessions/kept-seed.ts), and the node of the
 * hold says whether the person asked with that very seed
 * (lib/internal/session/started-ask.ts), so the words come from the
 * seed and whose they are from the node, at every start. A first
 * mend kept the words in the log beside a hash the log also kept,
 * which let whoever writes the log choose the change; a seed in the
 * log chooses nothing, since the node says the hash live and another
 * seed's is not it. And a seat that took its ask before any log kept
 * it had nothing to take up.
 *
 * The log keeps, under {@link SEAT_ASK} with the session that wrote
 * it, only what no node knows: each change a pointing ask had read,
 * each the person said not to review, whether its reach still stood,
 * whose words the run followed, and whether they said to stop. A pi
 * that starts on the session's own conversation reads the newest,
 * and it counts only beside the ask it names, the same hash asked at
 * the same time; their stop counts whatever else the entry holds. A
 * fork or a new session is another session, so takes up nothing, and
 * a seat carried to a hold with another start takes none up either,
 * since that hold's node answers for its own start.
 *
 * Not held. On a machine that keeps a session's files where another
 * account can write them, this log is the session's to write and so
 * that account's too. Such a writer can't widen an ask that names
 * its change. For an ask that points at a link it can name changes
 * as read that never were, and for any it can leave out a stop the
 * person typed: no node knows either, so neither is checked. Two
 * pis started on one seat's conversation at once both take the ask
 * up. And a rollover ends the seat's ask, since the session it
 * becomes is handed no seed and reads none another session kept.
 */

import { reportGuard } from "../../lib/guardian/report.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	hasPersonsWindow,
	keepSeatBy,
	noteSeatSaid,
	type SeatKept,
	seatStartsAgain,
	whoseStart,
} from "./asked.ts";

/** The log entry that keeps what a seat holds of its ask. */
export const SEAT_ASK = "review-seat-ask";

/** The most of an ask's words said back in one line. */
const LINE_MOST = 200;

/** The most changes one entry is read to name, in either list. */
const KEYS_MOST = 200;

/** A hash as a node says one. */
const HASH = /^[0-9a-f]{64}$/u;

/** How a seat's start is told its log. */
export interface SeatStart {
	/** Write an entry to the session's log. */
	readonly write: (customType: string, data: unknown) => void;
	/** Whether pi has just started on the session's own conversation. */
	readonly restore: boolean;
}

/** A session as a seat's start reads it: which it is, and its log. */
export interface SeatSession {
	readonly sessionManager: {
		getSessionId(): string;
		getEntries(): readonly unknown[];
	};
}

/**
 * Keep in `ctx`'s log, from here on, what its seat holds of the ask
 * it was started with; and where pi has just started on the session's
 * own conversation, have that ask taken up again, with what the log
 * last kept of it, once its node says the person asked it. A log
 * that can't be read takes nothing from the start: the host's log
 * says so, and the ask is taken up with nothing kept.
 */
export function takeUpSeat(ctx: SeatSession, start: SeatStart): void {
	const session = ctx.sessionManager.getSessionId();
	keepSeatBy(ctx, (held) => start.write(SEAT_ASK, { session, ...held }));
	if (!start.restore) return;
	let kept: SeatKept | undefined;
	try {
		// Every entry, not the branch pi stands on: their stop counts
		// wherever in the conversation it was typed.
		kept = seatKeptIn(ctx.sessionManager.getEntries(), session);
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		process.stderr.write(
			`[review-integration] a seat's log couldn't be read for what it kept of its ask: ${why}\n`,
		);
	}
	seatStartsAgain(ctx, kept);
}

/** The strings of `value`, or nothing where it is no short list of them. */
function keysIn(value: unknown): string[] | undefined {
	if (!Array.isArray(value) || value.length > KEYS_MOST) return undefined;
	return value.every((one) => typeof one === "string") ? value : undefined;
}

/** What an entry that says only that the person said to stop keeps. */
const STOPPED: SeatKept = {
	at: 0,
	words: "",
	read: [],
	declined: [],
	reaches: false,
	byOthers: false,
	stopped: true,
};

/**
 * What the newest {@link SEAT_ASK} entry among `entries` keeps, where
 * `session` wrote it and it reads whole. An entry of another
 * session's, as a fork carries, or one out of shape is none: no older
 * entry is read in its place, since the newest is what stands. One
 * that says the person said to stop says so whatever else it holds.
 */
function seatKeptIn(
	entries: readonly unknown[],
	session: string,
): SeatKept | undefined {
	const newest = entries
		.filter(
			(entry) =>
				isRecord(entry) &&
				entry.type === "custom" &&
				entry.customType === SEAT_ASK,
		)
		.at(-1);
	const data = isRecord(newest) ? newest.data : undefined;
	if (!isRecord(data) || data.session !== session) return undefined;
	if (data.stopped === true) return STOPPED;
	const { at, words, reaches, byOthers, stopped } = data;
	const read = keysIn(data.read);
	const declined = keysIn(data.declined);
	if (
		typeof at !== "number" ||
		!Number.isSafeInteger(at) ||
		typeof words !== "string" ||
		!HASH.test(words) ||
		typeof reaches !== "boolean" ||
		typeof byOthers !== "boolean" ||
		stopped !== false ||
		read === undefined ||
		declined === undefined
	) {
		return undefined;
	}
	return { at, words, read, declined, reaches, byOthers, stopped };
}

/**
 * Tell the person, where a window here is theirs, that `what`, a
 * remark sent by itself, goes ahead on the ask `seat` was started
 * with, and count it under `guard` as let through, with whose word
 * that ask is.
 */
export function toldOfSeat(
	ctx: Parameters<typeof hasPersonsWindow>[0],
	guard: string,
	what: string,
	seat: { readonly text: string; readonly from: string; readonly by?: string },
): void {
	if (hasPersonsWindow(ctx)) {
		ctx.ui.notify(
			`Going ahead with ${what} on the ask this session was started with: "${seat.text.slice(0, LINE_MOST)}"`,
			"info",
		);
	}
	// A remark on a pointing ask ends its reach with this run.
	noteSeatSaid(ctx);
	reportGuard({
		guard,
		kind: "waved",
		title: `${what} on the ask the person started this session with, ${
			seat.by === undefined
				? `by ${seat.from}'s node's reading of who asked its start`
				: whoseStart(seat.from, seat.by)
		}`,
		body: seat.text,
	});
}
