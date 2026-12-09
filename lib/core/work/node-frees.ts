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
	/** On a `lesser` line, the file names of the records it is so by. */
	from?: readonly string[];
	/** On a `lesser` line, that there are more such records than named. */
	more?: true;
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
	/** Not weighed yet: a tree said `lesser` is kept. */
	leftUnseen?: (session: string, tree: string) => string | undefined;
}

/**
 * The words a node says an end was noted by where it watched the
 * session's leaving through, in its order. An end by fewer, by more or
 * by others frees no tree here, whatever its reader says of it.
 */
const WATCHED_LEAVING: readonly string[] = ["own", "seen", "leaving"];

/** A line of the reader's answer as JSON, or nothing where it is none. */
function lineOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		// Not a line the reader writes: the answer isn't read at all.
		return undefined;
	}
}

/** How one session's entry says it stands, as a word or under `is`. */
function sessionSaid(entry: unknown): SessionSaid | undefined {
	if (typeof entry === "string") return { is: entry };
	if (!isRecord(entry) || typeof entry.is !== "string") return undefined;
	const by = entry.by;
	if (by === undefined) return { is: entry.is };
	if (!Array.isArray(by) || by.some((word) => typeof word !== "string")) {
		return undefined;
	}
	return { is: entry.is, by: by.map(String) };
}

/** One record's line, or nothing where it isn't a line a reader writes. */
function claimSaid(line: unknown): ClaimSaid | undefined {
	if (!isRecord(line) || !isRecord(line.sessions)) return undefined;
	if (typeof line.claim !== "string" || typeof line.is !== "string") {
		return undefined;
	}
	const sessions = new Map<string, SessionSaid>();
	for (const [session, entry] of Object.entries(line.sessions)) {
		const stands = sessionSaid(entry);
		if (stands === undefined) return undefined;
		sessions.set(session, stands);
	}
	return {
		claim: line.claim,
		...(typeof line.tree === "string" ? { tree: line.tree } : {}),
		is: line.is,
		sessions,
	};
}

/**
 * The records a reader's answer holds, or nothing where the answer
 * isn't whole: a line that is no JSON or no record's line, no count at
 * its end, or a count of other than the lines before it, as an answer
 * cut short has.
 */
export function claimsIn(answer: string): ClaimSaid[] | undefined {
	const lines = answer.split("\n").filter((line) => line.trim() !== "");
	const counts = lineOf(lines.pop() ?? "");
	if (!isRecord(counts) || counts.claims !== lines.length) return undefined;
	const claims: ClaimSaid[] = [];
	for (const text of lines) {
		const claim = claimSaid(lineOf(text));
		if (claim === undefined) return undefined;
		claims.push(claim);
	}
	return claims;
}

/** Whether a session ended and the node watched it leave. */
function watchedLeaving(stands: SessionSaid): boolean {
	return (
		stands.is === "ended" &&
		stands.by?.length === WATCHED_LEAVING.length &&
		stands.by.every((word, at) => word === WATCHED_LEAVING[at])
	);
}

/** Whether a record's line frees its tree: its word and each end both. */
function frees(line: ClaimSaid): boolean {
	return (
		line.is === "free" &&
		line.sessions.size > 0 &&
		[...line.sessions.values()].every(watchedLeaving)
	);
}

/**
 * Whether a record's line says nothing of any of its sessions, as the
 * node of a realm they never ran in says.
 */
function saysNothing(line: ClaimSaid): boolean {
	return (
		line.is === "kept" &&
		line.sessions.size > 0 &&
		[...line.sessions.values()].every((stands) => stands.is === "unknown")
	);
}

/** Whether one path is the other, around it or within it. */
function touches(one: string, other: string): boolean {
	const within = (inner: string, outer: string) =>
		inner.startsWith(outer.endsWith("/") ? outer : `${outer}/`);
	return one === other || within(one, other) || within(other, one);
}

/** Whether two sets hold the same things. */
function sameSet(
	one: ReadonlySet<string>,
	other: ReadonlySet<string>,
): boolean {
	return one.size === other.size && [...one].every((each) => other.has(each));
}

/** Why a line frees no tree, or nothing where it frees its own. */
function unfreeing(line: ClaimSaid): string | undefined {
	if (line.is !== "free") return `the node says ${line.is} of a record of it`;
	if (line.sessions.size === 0) {
		return "a record of it the node says free names no session";
	}
	return [...line.sessions.values()].every(watchedLeaving)
		? undefined
		: "the node didn't watch a session of it leave";
}

/** How the node's word judges one tree a quest claims until spent. */
export interface NodeJudged {
	tree: string;
	/** Why the word doesn't count it spent, or nothing where it does. */
	why?: string;
}

/**
 * How the node's word judges each asked tree: spent, or why not. A
 * tree is spent only where all of this holds, each path with its links
 * followed:
 *
 * - Every record any answer holds of that tree, of one around it or of
 *   one within it is freed by some node's line, and no node's line of
 *   it says more than nothing. A record that names no tree may be of
 *   any, so while an answer holds one no tree is spent.
 * - A line frees only by the word `free` with every session it names an
 *   end the node watched leave: by exactly the three words, in order.
 * - The sessions those lines name are the sessions this machine's own
 *   records of those trees name, no more and no fewer, so a session a
 *   record gained since the reader read it keeps its tree.
 */
export function judgedByNode(ask: SpentAsk): NodeJudged[] {
	const lines = ask.answers.flat().map((line) => ({
		line,
		at: line.tree === undefined ? undefined : ask.real(line.tree),
	}));
	const records = ask.records.map((record) => ({
		at: ask.real(record.path),
		sessions: record.sessions,
	}));
	const nowhere = lines.find((one) => one.at === undefined);
	return ask.trees.map((tree) => {
		if (nowhere !== undefined) {
			return {
				tree,
				why: `the record ${nowhere.line.claim} names no tree, so it may be of any`,
			};
		}
		const at = ask.real(tree);
		const near = lines.filter(
			(one) => one.at !== undefined && touches(one.at, at),
		);
		if (!near.some((one) => one.at === at)) {
			return { tree, why: "the node says nothing of a record of it" };
		}
		const byRecord = new Map<string, ClaimSaid[]>();
		for (const { line } of near) {
			byRecord.set(line.claim, [...(byRecord.get(line.claim) ?? []), line]);
		}
		for (const said of byRecord.values()) {
			const more = said.find((line) => !frees(line) && !saysNothing(line));
			if (more !== undefined) {
				return { tree, why: unfreeing(more) ?? "a node says more of it" };
			}
			if (!said.some(frees)) {
				return { tree, why: "no node says a record of it free" };
			}
		}
		const named = new Set(near.flatMap((one) => [...one.line.sessions.keys()]));
		const recorded = new Set(
			records
				.filter((record) => touches(record.at, at))
				.flatMap((record) => record.sessions),
		);
		return recorded.size > 0 && sameSet(named, recorded)
			? { tree }
			: {
					tree,
					why: "its records here name other sessions than the node was asked of",
				};
	});
}

/** Those of the asked trees the node's word counts as spent. */
export function spentByNode(ask: SpentAsk): string[] {
	return judgedByNode(ask).flatMap((one) =>
		one.why === undefined ? [one.tree] : [],
	);
}
