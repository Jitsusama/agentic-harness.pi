/**
 * How the machine's node says the sessions trees were cut for stand,
 * and which trees that keeps beyond what this machine's own signs keep.
 *
 * A session carried to another machine is on no mesh of this one, so a
 * day after it left nothing here named it live and the sweep took its
 * trees, though it worked on elsewhere and might come back to them. The
 * node keeps how each session stands, and its reader of the tree
 * records says it a record at a time. What is read of that here only
 * ever keeps a tree: one whose session the node says runs, is parked or
 * was carried, and one it says nothing of where a handover on this
 * machine still marks that session as having left alive. A session the
 * node says nothing of and nothing marks is judged as it was before,
 * since every session that ended before the node's record of ends began
 * reads so for good, and keeping those would keep a machine's whole
 * backlog.
 */

import { isRecord } from "../../internal/record.ts";
import type { ClaimSaid } from "./node-frees.ts";

/** How the node says one session stands. */
export type Standing = "runs" | "parked" | "carried" | "ended" | "unknown";

/**
 * The standings from the one that says most to the one that says least:
 * of two answers about one session, as two realms' nodes may give, the
 * earlier here is taken. An end is a node's own knowledge, so it comes
 * before a node's saying nothing.
 */
const MOST_SAID_FIRST: readonly Standing[] = [
	"runs",
	"parked",
	"carried",
	"ended",
	"unknown",
];

/** Why the node's word keeps a tree. */
export type NodeKeep = "runs" | "parked" | "carried" | "marked";

/**
 * The nodes the system's own reader couldn't read while it read the
 * rest. The word frees nothing that run all the same: a session one
 * realm's node watched leave may have been brought back under
 * another's, which only that node's answer rules out. This is what a
 * run says of it, so a machine whose one node can't be asked isn't
 * left freeing nothing with nobody told.
 */
export interface NodeBlind {
	/** Each node not read: its realm, and why in the reader's words. */
	nodes: readonly { realm: string; why: string }[];
	/**
	 * What the nodes read said, record by record, where nothing but the
	 * nodes not read kept their word from freeing. Never what a tree is
	 * spent by: it is counted from, and no more.
	 */
	restSaid?: readonly (readonly ClaimSaid[])[];
	/** What else kept the word from freeing, where something did. */
	besides?: string;
}

/** What a node's reader said of the sessions the records name. */
export interface NodeStands {
	/** How each session it answered for stands, by session id. */
	stands: ReadonlyMap<string, Standing>;
	/**
	 * Why a reader wasn't read, where one wasn't. The sessions it would
	 * have answered for are judged as without it: a failed read keeps no
	 * more and no less than before.
	 */
	unread?: string;
	/**
	 * Each node's answer record by record, for what a claimed tree is
	 * spent by (node-frees.ts). Given only where every node asked
	 * answered whole and was asked as a word that may free a tree must
	 * be: by a reader the machine's store holds, at a socket the machine
	 * laid. Left out, the node's word spends no claimed tree that run.
	 */
	answers?: readonly (readonly ClaimSaid[])[];
	/** Why {@link answers} is left out, where it is. */
	unfreed?: string;
	/**
	 * Each node's answer record by record wherever every node asked
	 * answered whole and was asked as {@link answers} must be, whatever
	 * this machine's switch for the word to free says: what the work of
	 * a claimed tree is put aside by (sweep.ts), which costs a tree that
	 * comes back whole from its ref where the word was wrong. Never what
	 * a tree is taken outright by.
	 */
	whole?: readonly (readonly ClaimSaid[])[];
	/** The nodes the system's own reader couldn't read, where it read others. */
	blind?: NodeBlind;
}

/**
 * What the node's word did in one asking, counted over the trees this
 * machine's own signs didn't already keep.
 */
export interface NodeTally {
	/** Trees kept for a session the node says runs. */
	runs: number;
	/** Trees kept for a session the node says is parked. */
	parked: number;
	/** Trees kept for a session the node says was carried away. */
	carried: number;
	/**
	 * Trees kept for a session the node says nothing of that a handover
	 * here marks as having left alive.
	 */
	marked: number;
	/**
	 * Trees whose every session the node says nothing of and nothing
	 * marks, which are judged as they were before.
	 */
	unknownAsBefore: number;
	/** Why a reader wasn't read, as {@link NodeStands.unread} says. */
	unread?: string;
	/**
	 * The ended trees a quest claims until spent that the node's word
	 * counted as spent, so the rules for an ended tree nobody claims
	 * judged them.
	 */
	spent?: number;
	/**
	 * Why the node's word could spend none, where such a tree waited on
	 * it, as {@link NodeStands.unfreed} says.
	 */
	unfreed?: string;
	/**
	 * Why the node's word, asked for as one that may free, still didn't
	 * count such a tree spent: how many trees for each reason
	 * (node-frees.ts).
	 */
	unspent?: Record<string, number>;
	/**
	 * The ended trees a quest claimed whose work was put aside and that
	 * went, their claim counted spent by {@link NodeStands.whole}: apart
	 * from {@link spent}, which the switch alone allows.
	 */
	asideClaimSpent?: number;
	/**
	 * Why each claimed tree the whole word did not count spent stays,
	 * by reason, as {@link unspent} says of the word that frees: said
	 * by a run that may put work aside, whatever the switch says.
	 */
	asideUnspent?: Record<string, number>;
	/**
	 * Of the claimed trees every node says nothing of, how many this
	 * machine's own signs would have a run put aside and how many stay,
	 * by reason (unknown-here.ts): counted only, by a run that may put
	 * work aside, and no tree goes by it.
	 */
	unknownHere?: Record<string, number>;
	/**
	 * What reading this machine's signs for {@link unknownHere} failed
	 * with, in the failure's own words, where it did.
	 */
	unknownHereFault?: string;
	/**
	 * How long that reading took, in milliseconds: spent as the run
	 * ends, after its lock is given back, and in none of its steps.
	 */
	unknownHereMs?: number;
	/**
	 * Which realm's node the system's own reader couldn't read, why in
	 * the reader's words, and how many trees the nodes it did read say
	 * spent were kept for that: a line, said on every run it holds of.
	 */
	blind?: string;
}

/** How many trees, said as a count. */
function trees(count: number): string {
	return `${count} ${count === 1 ? "tree" : "trees"}`;
}

/**
 * The line a run says of the nodes the system's own reader couldn't
 * read. `kept` counts the claimed trees that waited on them: `spent`
 * those the nodes read say spent, `alone` those the nodes read say
 * nothing of, which only a node not read could speak for. Left out, no
 * count was taken, as where no node was read; what else stood in the
 * way is said in a count's place.
 */
export function blindSaid(
	blind: NodeBlind,
	kept?: { spent: number; alone: number },
): string {
	const realms = blind.nodes.map((one) => one.realm);
	const one = realms.length === 1;
	const who = one
		? `the node of realm ${realms[0]}`
		: `the nodes of realms ${realms.slice(0, -1).join(", ")} and ${realms.at(-1)}`;
	const them = one ? "it" : "them";
	const whys = blind.nodes.map((node) => node.why).join("; ");
	const opens = `the system's own reader couldn't read ${who}, so the node's word freed no tree`;
	if (blind.besides !== undefined) {
		return `${opens}, and would have freed none had it read ${them}: ${blind.besides} (${whys})`;
	}
	if (kept === undefined) return `${opens} (${whys})`;
	const parts = [
		...(kept.spent > 0
			? [`${trees(kept.spent)} the nodes read say spent`]
			: []),
		...(kept.alone > 0
			? [`${trees(kept.alone)} only ${one ? "it" : "they"} could speak for`]
			: []),
	];
	if (parts.length === 0) {
		return `${opens}: no claimed tree waited on ${them} (${whys})`;
	}
	const were = kept.spent + kept.alone === 1 ? "was" : "were";
	return `${opens}: ${parts.join(" and ")} ${were} kept for ${them} (${whys})`;
}

/** Whether `word` is one of the five a node says a session stands by. */
function isStanding(word: unknown): word is Standing {
	return MOST_SAID_FIRST.some((one) => one === word);
}

/** The standing one session's entry says, as a word or under `is`. */
function standingOf(entry: unknown): Standing | undefined {
	const word = isRecord(entry) ? entry.is : entry;
	return isStanding(word) ? word : undefined;
}

/** Of two standings of one session, the one that says more. */
function saysMore(one: Standing, other: Standing): Standing {
	return MOST_SAID_FIRST.indexOf(one) <= MOST_SAID_FIRST.indexOf(other)
		? one
		: other;
}

/** A line of the reader's answer as JSON, or nothing where it is none. */
function lineOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		// Not a line the reader writes: the answer isn't read at all.
		return undefined;
	}
}

/**
 * How each session stands, as the reader's answer says: a line a
 * record, each with the sessions it names, then a last line counting
 * the records, as `mycelium claims FOLDER -o json` prints them (its
 * PROTOCOL.md under "mycelium claims", and `Judged` and `Counts` in
 * its src/claims.rs, which writes `sessions` on every line). Where the
 * answer isn't whole it says why instead, in words for a log: a line
 * that is no record's, a session standing by no word known here, no
 * count at its end or a count of other than the lines before it, as an
 * answer cut short has. Reading part of one would be no harm, since a
 * standing only ever keeps a tree, but an answer is taken whole or not
 * at all so that what a run kept is what its log says it read.
 */
export function standingsIn(answer: string): Map<string, Standing> | string {
	const lines = answer.split("\n").filter((line) => line.trim() !== "");
	const counts = lineOf(lines.pop() ?? "");
	if (!isRecord(counts) || typeof counts.claims !== "number") {
		return "it ends with no count of its records";
	}
	if (counts.claims !== lines.length) {
		return `its count is of ${counts.claims} records and it holds ${lines.length}`;
	}
	const stands = new Map<string, Standing>();
	for (const [at, text] of lines.entries()) {
		const line = lineOf(text);
		if (!isRecord(line) || !isRecord(line.sessions)) {
			return `its line ${at + 1} is no record's line`;
		}
		for (const [session, entry] of Object.entries(line.sessions)) {
			const standing = standingOf(entry);
			if (standing === undefined) {
				const word = JSON.stringify(isRecord(entry) ? entry.is : entry);
				return `its line ${at + 1} says a session stands by a word not known here: ${String(word).slice(0, 40)}`;
			}
			const before = stands.get(session);
			stands.set(
				session,
				before === undefined ? standing : saysMore(before, standing),
			);
		}
	}
	return stands;
}

/** Several readers' answers as one, each session by the most said of it. */
export function standingsTogether(
	answers: readonly ReadonlyMap<string, Standing>[],
): Map<string, Standing> {
	const together = new Map<string, Standing>();
	for (const answer of answers) {
		for (const [session, standing] of answer) {
			const before = together.get(session);
			together.set(
				session,
				before === undefined ? standing : saysMore(before, standing),
			);
		}
	}
	return together;
}

/**
 * Why the node's word keeps a tree cut for `sessions`, or nothing where
 * it doesn't: the first of runs, parked and carried that holds of any
 * of them, else that one it says nothing of is among `marked`, the
 * sessions a handover here marks as having left alive.
 */
export function nodeKeepOf(
	sessions: readonly string[],
	stands: ReadonlyMap<string, Standing>,
	marked: ReadonlySet<string>,
): NodeKeep | undefined {
	const said = sessions.map((one) => stands.get(one));
	for (const keeps of ["runs", "parked", "carried"] as const) {
		if (said.includes(keeps)) return keeps;
	}
	return sessions.some(
		(one) => stands.get(one) === "unknown" && marked.has(one),
	)
		? "marked"
		: undefined;
}
