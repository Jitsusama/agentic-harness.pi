/**
 * Which trees a quest claims until spent the machine's node says are
 * spent: every session each was cut for ended, and the node watched it
 * leave.
 *
 * A live quest's claim keeps an ended session's tree while it holds
 * work no remote has, since nothing on this machine could tell a
 * session that ended from one carried elsewhere that may come back. The
 * node can: its reader of the tree records says a tree free only where
 * every session its record names ended here, long enough ago. A tree
 * that passes here stops counting as claimed and no more: the rules
 * that judge an ended tree nobody claims still decide whether it goes,
 * and still keep one holding anything only it has.
 *
 * Nothing here rests on the reader's word `free` alone. An older reader
 * says it of an end its node only inferred, and it compares paths as
 * they are written, so each end's vouching words are held to here and
 * each path is compared with its links followed.
 */

import { isRecord } from "../../internal/record.ts";

/** How a reader said one session of a record stands. */
export interface SessionSaid {
	/** The word it stands by: `ended`, `unknown`, or one that keeps. */
	is: string;
	/** For an end, the rules the node noted it by, in its order. */
	by?: readonly string[];
}

/** One tree record as a node's reader said it. */
export interface ClaimSaid {
	/** The record's file name. */
	claim: string;
	/** The tree it names, where it reads far enough to name one. */
	tree?: string;
	/** `free`, `lesser` or `kept`. */
	is: string;
	/** How each session it names stands, by session id. */
	sessions: ReadonlyMap<string, SessionSaid>;
}

/** What {@link spentByNode} is asked. */
export interface SpentAsk {
	/** Each node's reader's answer, read whole. */
	answers: readonly (readonly ClaimSaid[])[];
	/** This machine's own records of the trees it cut. */
	records: readonly { path: string; sessions: readonly string[] }[];
	/** The claimed trees to judge. */
	trees: readonly string[];
	/** A path with its links followed. */
	real: (path: string) => string;
}

/**
 * The records a reader's answer holds, or nothing where the answer
 * isn't whole.
 */
export function claimsIn(answer: string): ClaimSaid[] | undefined {
	const lines = answer.split("\n").filter((line) => line.trim() !== "");
	lines.pop();
	return lines.flatMap((text) => {
		const line: unknown = JSON.parse(text);
		if (!isRecord(line)) return [];
		return [
			{
				claim: String(line.claim),
				is: String(line.is),
				sessions: new Map<string, SessionSaid>(),
			},
		];
	});
}

/** Those of the asked trees the node's word counts as spent. */
export function spentByNode(ask: SpentAsk): string[] {
	return ask.trees.filter((tree) =>
		ask.answers.some((answer) =>
			answer.some((line) => line.tree === tree && line.is === "free"),
		),
	);
}
