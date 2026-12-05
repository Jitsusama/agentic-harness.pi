/**
 * What the person said to sessions from outside their windows, and how
 * each stands, as the node keeps it: `mycelium said`, a JSON line a
 * thing said, oldest first (KP0L6A's surfaces table, 24 November). A
 * session reads it so the window he is in shows whether what he said
 * was taken up, is being worked on or was answered, as the launcher's
 * talk does.
 *
 * The node marks a word by its talk's file, which it names as `talk`
 * (mycelium#981). A word with text and no `talk` was sent and told, but
 * its talk didn't open on this machine, or its file doesn't stand, so
 * nothing here will ever mark it: it is said as sent, never as "not
 * taken up", which read to the person as ignored (KP0L6A, 5 December).
 * A node from before then names no talk, so there an unmarked word
 * reads as sent until it is taken up.
 */

import { isRecord } from "../internal/record.ts";
import { oneLine } from "./one-line.ts";
import { firstUnread } from "./unread-lines.ts";

/** The command line that lists what the person said. */
export const SAID_COMMAND = ["said"] as const;

/** How one thing he said stands. */
export type SaidStanding =
	| "answered"
	| "working"
	| "not taken up"
	| "ended with no answer"
	| "sent, its answers not followed here"
	| "put in its prompt";

/** One thing the person said to a session. */
export interface SaidTo {
	readonly address: string;
	readonly machine?: string;
	/** When he said it, as an ISO time. */
	readonly at: string;
	/** What he said, on one line. */
	readonly text: string;
	readonly standing: SaidStanding;
}

/**
 * What a listing's lines say he said since `since`, newest first, at most
 * `most`; a line that is no such thing is skipped.
 */
export function saidFrom(
	listing: string,
	since: number,
	most: number,
): SaidTo[] {
	return listing
		.split("\n")
		.flatMap((line) => {
			const said = saidOf(line);
			return said && Date.parse(said.at) >= since ? [said] : [];
		})
		.sort((one, other) => Date.parse(other.at) - Date.parse(one.at))
		.slice(0, most);
}

/**
 * The listing's first line when it holds lines and none is a thing
 * said, so it is in a shape this harness can't read; nothing when it
 * reads.
 */
export function unreadSaid(listing: string): string | undefined {
	return firstUnread(listing, (line) => saidOf(line) !== undefined);
}

/** The thing said one line of the listing holds, or none. */
function saidOf(line: string): SaidTo | undefined {
	if (line.trim() === "") return undefined;
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		// A line torn or not JSON is nothing said: the rest still read.
		return undefined;
	}
	if (!isRecord(value)) return undefined;
	const { address, at, text, machine } = value;
	if (typeof address !== "string" || address === "") return undefined;
	if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) {
		return undefined;
	}
	return {
		address: oneLine(address),
		...(typeof machine === "string" && machine !== ""
			? { machine: oneLine(machine) }
			: {}),
		at,
		text: typeof text === "string" ? oneLine(text) : "",
		standing: standingOf(value),
	};
}

/** How a thing said stands, by what the node recorded of it. */
function standingOf(said: Record<string, unknown>): SaidStanding {
	if (said.act === "fill") return "put in its prompt";
	if (typeof said.answered === "string") return "answered";
	// The session ended its turn on the word without answering it.
	if (isRecord(said.failed)) return "ended with no answer";
	if (typeof said.taken_up === "string") return "working";
	const words = typeof said.text === "string" && said.text !== "";
	if (words && typeof said.talk !== "string") {
		return "sent, its answers not followed here";
	}
	// An act alone, as a pause, opens no talk and stays as it was.
	return "not taken up";
}
