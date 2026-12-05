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
 * The node opens a word's talk itself as it tells the session, so a
 * word waiting on a session here names its talk and still reads "not
 * taken up".
 *
 * A node from before then names no talk at all. It is told by its own
 * listing where it can be: a node that names talks marks only a word
 * that names one, so a marked word with no talk came from a node that
 * names none, and there an unmarked word reads "not taken up" as it
 * did. A listing with no marked word can't be told, and reads by the
 * new rule.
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
	| "nothing took it"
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
	const records = listing.split("\n").flatMap((line) => recordOf(line) ?? []);
	// A node that names talks marks no word without one.
	const namesTalks = !records.some(
		(record) => marked(record) && typeof record.talk !== "string",
	);
	return records
		.flatMap((record) => {
			const said = saidOf(record, namesTalks);
			return Date.parse(said.at) >= since ? [said] : [];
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
	return firstUnread(listing, (line) => recordOf(line) !== undefined);
}

/** A thing said as the node wrote it, to a session and at a time. */
type Record_ = Record<string, unknown> & {
	readonly address: string;
	readonly at: string;
};

/** The thing said one line of the listing holds, as written, or none. */
function recordOf(line: string): Record_ | undefined {
	if (line.trim() === "") return undefined;
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		// A line torn or not JSON is nothing said: the rest still read.
		return undefined;
	}
	if (!isRecord(value)) return undefined;
	const { address, at } = value;
	if (typeof address !== "string" || address === "") return undefined;
	if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) {
		return undefined;
	}
	return { ...value, address, at };
}

/** Whether the node marked what became of a word. */
function marked(said: Record<string, unknown>): boolean {
	return (
		typeof said.taken_up === "string" ||
		typeof said.answered === "string" ||
		isRecord(said.failed)
	);
}

/** A thing said, with how it stands. */
function saidOf(said: Record_, namesTalks: boolean): SaidTo {
	const { address, at, text, machine } = said;
	return {
		address: oneLine(address),
		...(typeof machine === "string" && machine !== ""
			? { machine: oneLine(machine) }
			: {}),
		at,
		text: typeof text === "string" ? oneLine(text) : "",
		standing: standingOf(said, namesTalks),
	};
}

/**
 * How a thing said stands, by what the node recorded of it;
 * `namesTalks` is whether its node names the talk a word opened.
 */
function standingOf(
	said: Record<string, unknown>,
	namesTalks: boolean,
): SaidStanding {
	if (said.act === "fill") return "put in its prompt";
	if (typeof said.answered === "string") return "answered";
	if (isRecord(said.failed)) {
		// A session that took the word ended its turn on it unanswered;
		// one never taken is an answer of his that nothing waited for any
		// more (steer.ts `markAnswer`).
		return typeof said.taken_up === "string"
			? "ended with no answer"
			: "nothing took it";
	}
	if (typeof said.taken_up === "string") return "working";
	// Words alone open a talk. An act, a pause say, opens none wherever
	// it goes, with words or without, and stays as it was.
	const words =
		typeof said.text === "string" &&
		said.text !== "" &&
		typeof said.act !== "string";
	if (namesTalks && words && typeof said.talk !== "string") {
		return "sent, its answers not followed here";
	}
	return "not taken up";
}
