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
 *
 * A tree the reader says `lesser` is neither kept nor free: every
 * session ended, one at least by fewer of the node's rules than it
 * takes, as an end noted before a rule stood is. No word vouches for
 * such an end: a node tells an end only while no other machine says
 * anything of its session, so what one may hide is a session a carry
 * started elsewhere, of which the node heard nothing since. So it
 * counts only where the asker weighs each session itself
 * ({@link SpentAsk.leftUnseen}), against what this machine holds of a
 * carry, and every one passes.
 *
 * The sessions weighed are the line's own and those of each record it
 * names in `from`, since a tree may be lesser by a neighbour's end
 * alone. A name is its writer's word, so one that isn't a single line
 * of the same answer keeps the tree, and so does a named record the
 * node says anything of but `lesser`, or kept only by a record beside
 * it: its ends are held to the rules either way, and the node's word
 * to keep it is held to as well. A line that names nothing is an older
 * reader's, and one that says there are more than it names, or names
 * them in a way not read here, leaves records unweighed: both keep
 * that line's tree and leave the rest of the answer read. Nothing is
 * followed further: a named record's own names are never read.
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
	/** Why it is so, as the reader's word: `shared` of one another keeps. */
	why?: string;
	/** How each session it names stands, by session id. */
	sessions: ReadonlyMap<string, SessionSaid>;
	/** On a `lesser` line, the file names of the records it is so by. */
	from?: readonly string[];
	/**
	 * On a `lesser` line, that there are more such records than named,
	 * or that what it says of them isn't read here, which keeps alike.
	 */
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
	/**
	 * Why a session of a record `tree` is lesser by may have left alive
	 * unseen, or nothing where this machine holds no sign of it. Where
	 * nobody weighs, a tree said `lesser` is kept.
	 */
	leftUnseen?: (session: string, tree: string) => string | undefined;
}

/**
 * The words a node says an end was noted by where it watched the
 * session's leaving through, in its order. An end by fewer, by more or
 * by others frees no tree here, whatever its reader says of it.
 */
const WATCHED_LEAVING: readonly string[] = ["own", "seen", "leaving"];

/** How many records a reader names a tree lesser by before it says `more`. */
const NAMED_AT_MOST = 16;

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
	const from = namedIn(line.from);
	// What isn't read of the records it is lesser by keeps that line's
	// tree, as more of them would, and leaves the answer's other lines
	// read: a reader that writes `false` for none says none.
	const more =
		from === null || (line.more !== undefined && line.more !== false);
	return {
		claim: line.claim,
		...(typeof line.tree === "string" ? { tree: line.tree } : {}),
		is: line.is,
		...(typeof line.why === "string" ? { why: line.why } : {}),
		sessions,
		...(from === undefined || from === null ? {} : { from }),
		...(more ? { more: true as const } : {}),
	};
}

/**
 * The names a line's `from` holds, nothing where it has none, and null
 * where it is no list a reader writes: other than names, or more of
 * them than a reader lists.
 */
function namedIn(from: unknown): string[] | undefined | null {
	if (from === undefined) return undefined;
	if (!Array.isArray(from) || from.length > NAMED_AT_MOST) return null;
	return from.every((name) => typeof name === "string")
		? from.map(String)
		: null;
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

/**
 * Whether a session ended by the node's rules as far as they went when
 * it was noted: the first of them, the first two or all three, in
 * their order and no other.
 */
function endedByItsRules(stands: SessionSaid): boolean {
	const by = stands.by;
	return (
		stands.is === "ended" &&
		by !== undefined &&
		by.length > 0 &&
		by.length <= WATCHED_LEAVING.length &&
		by.every((word, at) => word === WATCHED_LEAVING[at])
	);
}

/**
 * Whether a line a `lesser` line names is lesser in its own right, as
 * the node says of it: `lesser`, or kept only by another record beside
 * it. Its ends are held to the rules whatever it says; this keeps the
 * tree where the node's own word of the record is to keep it.
 */
function lesserItself(line: ClaimSaid): boolean {
	return line.is === "lesser" || (line.is === "kept" && line.why === "shared");
}

/**
 * Why a line said `lesser` doesn't count its tree spent, or nothing
 * where every session it rests on is weighed and passes. `answer` is
 * the answer the line came in, and `leftUnseen` says why a session may
 * have left alive unseen.
 */
function unweighed(
	line: ClaimSaid,
	answer: readonly ClaimSaid[],
	leftUnseen: (session: string) => string | undefined,
): string | undefined {
	if (line.more === true) {
		return "the node names more records it is lesser by than are read here";
	}
	if (line.from === undefined || line.from.length === 0) {
		return "an older node says lesser of it and names no record it is so by";
	}
	const weighed = [line];
	for (const name of line.from) {
		const named = answer.filter((one) => one.claim === name);
		const [only] = named;
		// The name is the node's to write, so it stays out of the words
		// the sweep counts trees by.
		if (only === undefined || named.length !== 1) {
			return "a record it is lesser by isn't one line of the node's answer";
		}
		if (only === line) continue;
		if (!lesserItself(only)) {
			return "the node doesn't say lesser of a record it is lesser by";
		}
		weighed.push(only);
	}
	for (const one of weighed) {
		if (one.sessions.size === 0) {
			return "a record it is lesser by names no session";
		}
		for (const [session, stands] of one.sessions) {
			if (!endedByItsRules(stands)) {
				return "a session of a record it is lesser by didn't end by the node's rules";
			}
			const why = leftUnseen(session);
			if (why !== undefined) return why;
		}
	}
	return undefined;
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
export function touches(one: string, other: string): boolean {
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

/**
 * Why a tree isn't spent where every node read says nothing of a
 * record of it: only a node that wasn't read could speak for it.
 */
export const NO_NODE_FREES = "no node says a record of it free";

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
	const lines = ask.answers.flatMap((answer) =>
		answer.map((line) => ({
			line,
			answer,
			at: line.tree === undefined ? undefined : ask.real(line.tree),
		})),
	);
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
		// A line said lesser is weighed where the asker weighs, and is
		// one more word that keeps where it doesn't.
		const leftUnseen = ask.leftUnseen;
		const weighs = (line: ClaimSaid) =>
			leftUnseen !== undefined && line.is === "lesser";
		const byRecord = new Map<string, typeof near>();
		for (const one of near) {
			const claim = one.line.claim;
			byRecord.set(claim, [...(byRecord.get(claim) ?? []), one]);
		}
		for (const said of byRecord.values()) {
			const more = said.find(
				({ line }) => !frees(line) && !saysNothing(line) && !weighs(line),
			);
			if (more !== undefined) {
				return { tree, why: unfreeing(more.line) ?? "a node says more of it" };
			}
			for (const { line, answer } of said) {
				if (leftUnseen === undefined || !weighs(line)) continue;
				const why = unweighed(line, answer, (session) =>
					leftUnseen(session, tree),
				);
				if (why !== undefined) return { tree, why };
			}
			if (!said.some(({ line }) => frees(line) || weighs(line))) {
				return { tree, why: NO_NODE_FREES };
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

/**
 * Those of the asked trees every node says nothing of: some line is of
 * the tree itself, and every line any answer holds of it, of a tree
 * around it or of one within it says nothing of any session it names.
 * Narrower than {@link NO_NODE_FREES}, which a tree is judged by at
 * the first record no line frees, before a later record a node says
 * more of is looked at. While an answer holds a record that names no
 * tree, which may be of any, none is one.
 */
export function unsaidByNodes(
	ask: Pick<SpentAsk, "answers" | "trees" | "real">,
): string[] {
	const lines = ask.answers.flat().map((line) => ({
		line,
		at: line.tree === undefined ? undefined : ask.real(line.tree),
	}));
	if (lines.some((one) => one.at === undefined)) return [];
	return ask.trees.filter((tree) => {
		const at = ask.real(tree);
		const near = lines.filter(
			(one) => one.at !== undefined && touches(one.at, at),
		);
		return (
			near.some((one) => one.at === at) &&
			near.every((one) => saysNothing(one.line))
		);
	});
}

/** Those of the asked trees the node's word counts as spent. */
export function spentByNode(ask: SpentAsk): string[] {
	return judgedByNode(ask).flatMap((one) =>
		one.why === undefined ? [one.tree] : [],
	);
}
