/**
 * The mark the person's own machine keeps of whether they are there,
 * as a room's node says it to the sessions it seats.
 *
 * A room has no screen and no person of its own: whether its sessions
 * hold what needs them is the person's word at the machine they sit
 * at, where the harness keeps one word beside the machine's
 * (`machine.ts`) and the node carries it to each room. A session
 * there asks its node as it starts and every few seconds after, and
 * follows what it hears as a session at home follows the machine's
 * word. Before this a room's session went away as it started, for
 * good, because of where it ran; the person joined one from a window
 * and it held every approval they could have answered there (Joel, 10
 * December: "cloud machines and non cloud machines need to be treated
 * the same").
 *
 * A node that can't be asked, one that refuses the ask and an answer
 * that doesn't read say nothing, and the session stays as it was: an
 * absence is never begun or ended on a guess. No mark grows stale by
 * its age. The time home wrote it is held against this session's own
 * times, though: a `here` ends an absence said here only when written
 * after it began, and an `away` leaves a session the person came back
 * to alone back until a later one. Both clocks are assumed to agree
 * to within the seconds a mark takes to arrive. The one `here` taken
 * whatever its age is the answer to `askHomeMark`, which a seat asks
 * as the model says the person is back from an absence nobody said.
 */

import { workerSocket } from "../../mesh/worker-socket.ts";
import { isRecord } from "../record.ts";
import { askHereMark } from "../reload/laid.ts";
import type { HereMark, MachineWord } from "./machine.ts";

/** What home's mark says, and when home wrote it. */
export interface HomeMark {
	readonly mark: HereMark;
	/** When home wrote the mark, in milliseconds since 1970, by its clock. */
	readonly written: number;
}

/**
 * What a node's answer says of home's mark: the mark; null where the
 * node has heard none; undefined where the answer is a refusal or
 * holds a word or a time that doesn't read, which says nothing.
 */
export function homeMarkSaid(said: unknown): HomeMark | null | undefined {
	if (!isRecord(said) || !isRecord(said.Ok) || !("HereMark" in said.Ok)) {
		return undefined;
	}
	const heard = said.Ok.HereMark;
	if (heard === null) return null;
	if (!isRecord(heard)) return undefined;
	const { mark, written } = heard;
	if (mark !== "here" && mark !== "away") return undefined;
	if (typeof written !== "number" || !Number.isFinite(written)) {
		return undefined;
	}
	// A time no date holds would throw where it is read as one.
	if (Number.isNaN(new Date(written).getTime())) return undefined;
	return { mark, written };
}

/**
 * Home's mark as a machine's word, so a session agrees with it by the
 * rule it agrees with its own machine's: an absence begun when the
 * mark was written, or the person here as of then. It names no goal,
 * since the mark carries none.
 */
export function wordOfHome(mark: HomeMark): MachineWord {
	const at = new Date(mark.written).toISOString();
	return mark.mark === "away" ? { at, away: { since: at } } : { at };
}

/** How often a room's session asks its node for home's mark. */
const ASKS_EVERY_MS = 15_000;

/** How long the node gets to answer one ask of the mark. */
const MARK_WITHIN_MS = 5_000;

/** How a watch of home's mark asks, for a test to quicken. */
export interface HomeMarkWatch {
	/** The node's worker socket; none, and nothing is asked. */
	readonly socket?: string;
	readonly everyMs?: number;
	readonly withinMs?: number;
}

/**
 * Ask this room's node once for home's mark, for a caller that must
 * know what it says now and not what a watch last heard: the mark;
 * null where the node holds none; undefined where the machine names
 * no node, the node can't be asked or its answer says nothing.
 */
export async function askHomeMark({
	socket = workerSocket(),
	withinMs = MARK_WITHIN_MS,
}: Pick<HomeMarkWatch, "socket" | "withinMs"> = {}): Promise<
	HomeMark | null | undefined
> {
	if (socket === undefined) return undefined;
	const answer = await askHereMark(socket, withinMs);
	return answer.ok ? homeMarkSaid(answer.said) : undefined;
}

/**
 * Ask this room's node for home's mark now and every few seconds, and
 * tell `heard` each answer that reads: the mark, or null where the
 * node holds none. An ask still unanswered as the next falls due is
 * left to finish, so a slow node is asked by one connection at a time.
 * Returns a disposer, after which nothing more is told.
 */
export function watchHomeMark(
	heard: (mark: HomeMark | null) => void,
	{
		socket = workerSocket(),
		everyMs = ASKS_EVERY_MS,
		withinMs = MARK_WITHIN_MS,
	}: HomeMarkWatch = {},
): () => void {
	if (socket === undefined) return () => {};
	let over = false;
	let asking = false;
	const ask = () => {
		if (over || asking) return;
		asking = true;
		void askHereMark(socket, withinMs)
			.then((answer) => {
				asking = false;
				if (over || !answer.ok) return;
				const mark = homeMarkSaid(answer.said);
				if (mark !== undefined) heard(mark);
			})
			.catch(() => {
				// What `heard` threw is its own; the next ask still goes.
				asking = false;
			});
	};
	ask();
	const again = setInterval(ask, everyMs);
	again.unref?.();
	return () => {
		over = true;
		clearInterval(again);
	};
}
