/**
 * What this machine itself knows of a claimed tree whose every session
 * no node says anything of, counted and nothing more.
 *
 * A node says free only of a session it watched end, so a session from
 * before its record began reads `unknown` for good, and the tree it
 * held stays for a claim nothing can ever spend: on 10 December one
 * machine held 425 such records, every one with its tree on disk. The
 * machine's own signs can say such a session ended: its log last
 * written long ago, on no mesh, parked nowhere, closed by somebody,
 * carried nowhere, and no process in its tree. Here those signs are
 * read for each such tree and what they say is counted, by reason, so
 * whoever owns the disk can see what a run that went by them would put
 * aside before any run does. Nothing here takes a tree, puts work
 * aside or changes what keeps one, and a sweep asks it only once its
 * own judging is done, for no longer than it gives it.
 *
 * Each reason is the sign's own: what the logs, the park markers and
 * whatever weighs a carry say is counted in their words, so a reader
 * can tell a quest that never carried from a carry under way. A count
 * is of one run's trees and can't be added to another run's.
 *
 * Not yet read: a conversation that rolled over lives on under a new
 * session, and the record of a tree it never asked for again names
 * only the old one, whose log is never written again. After a week
 * that reads here as ended, so no rule may go by these signs until
 * a session's later logs are followed.
 */

import { settledWithin } from "../../internal/settled.ts";
import { touches } from "./node-frees.ts";

/** Why not, where no claim lets idle rules take any tree this run. */
export const HERE_NONE_LET_GO =
	"no claim lets idle rules take any tree this run, so which is a quest's newest can't be told";

/** Why not, where its quests keep it from idle rules while letting others go. */
export const HERE_NEWEST =
	"no live quest lets idle rules take it, as none does its repository's newest tree";

/** Why none is asked of, where the run took it by the rules that stand. */
export const HERE_WENT = "this run took it by the rules that stand";

/** Why not, where the record this machine keeps of it names no session. */
export const HERE_NO_SESSION = "this machine's record of it names no session";

/** Why not, where nothing reads whether a session of it left in a carry. */
export const HERE_CARRY_UNREAD =
	"nothing here reads whether a session of it left this machine in a carry";

/** Why not, where a process works in it. */
export const HERE_BUSY = "a process works in it";

/** Why not, where the machine can't read which processes hold trees. */
export const HERE_CANT_SAY =
	"the machine can't say which processes hold its trees";

/** Its sessions ended by this machine's signs, and its work would go aside. */
export const HERE_WOULD_ASIDE =
	"its sessions ended by this machine's signs, and its work would be put aside";

/** Ended so, and a put-aside's own guard would keep its work where it is. */
export const HERE_GUARDED =
	"its sessions ended by this machine's signs, and another guard keeps its work from going aside";

/** Ended so, and its claim is not what decides it: it holds no such work. */
export const HERE_NOT_BY_CLAIM =
	"its sessions ended by this machine's signs, and its claim is not what keeps it";

/** Why none is counted, where reading this machine's signs threw. */
export const HERE_UNREAD = "this machine's signs of it couldn't be read";

/** Why none is counted, where the signs gave no answer in the time given. */
export const HERE_TOO_SLOW =
	"this machine's signs of it took longer to read than the count is given";

/** Ended so, and the run ended before it was judged. */
export const HERE_UNJUDGED =
	"its sessions ended by this machine's signs, and this run left it unjudged";

/** What {@link judgedHere} is asked. */
export interface HereAsk {
	/** The trees no node says anything of, each with its links followed. */
	readonly trees: readonly string[];
	/** The sessions this machine's record of a tree names. */
	sessionsOf(tree: string): readonly string[];
	/** Whether a live quest lists a tree as its repository's newest. */
	newest(tree: string): boolean;
	/**
	 * Why each of `sessions` this machine can't count ended, by session:
	 * one it names none for has ended by every sign it reads.
	 */
	notEnded(sessions: readonly string[]): Promise<ReadonlyMap<string, string>>;
	/**
	 * Why a session of a tree may have left alive in a carry, in the
	 * words of whatever weighs that, or nothing where it holds no sign
	 * of one. Where nobody weighs, the tree stays.
	 */
	carried?(session: string, tree: string): string | undefined;
	/** Which of `trees` a process works in, or nothing where unreadable. */
	busyAmong?(
		trees: readonly string[],
	): Promise<ReadonlySet<string> | undefined>;
}

/** How this machine's signs judge the trees no node says anything of. */
export interface HereJudged {
	/** Those whose every session ended by them, with nothing in the tree. */
	readonly ended: ReadonlySet<string>;
	/** Why each of the rest stays, by tree. */
	readonly stays: ReadonlyMap<string, string>;
	/** What reading a sign failed with, where one did. */
	readonly fault?: string;
}

/**
 * How this machine's own signs judge each of `ask.trees`: ended, or the
 * first reason it isn't, read in the order the cheapest sign comes
 * first.
 */
export async function judgedHere(ask: HereAsk): Promise<HereJudged> {
	const stays = new Map<string, string>();
	const ended = new Set<string>();
	const asked: string[] = [];
	for (const tree of ask.trees) {
		if (ask.newest(tree)) stays.set(tree, HERE_NEWEST);
		else if (ask.sessionsOf(tree).length === 0) {
			stays.set(tree, HERE_NO_SESSION);
		} else asked.push(tree);
	}
	if (asked.length === 0) return { ended, stays };
	const notEnded = await ask.notEnded([
		...new Set(asked.flatMap((tree) => ask.sessionsOf(tree))),
	]);
	const quiet: string[] = [];
	for (const tree of asked) {
		const sessions = ask.sessionsOf(tree);
		const why = sessions
			.map((session) => notEnded.get(session))
			.find((one) => one !== undefined);
		const { carried } = ask;
		const left =
			carried === undefined
				? HERE_CARRY_UNREAD
				: sessions
						.map((session) => carried(session, tree))
						.find((one) => one !== undefined);
		if (why !== undefined) stays.set(tree, why);
		else if (left !== undefined) stays.set(tree, left);
		else quiet.push(tree);
	}
	if (quiet.length === 0) return { ended, stays };
	// Read last and of the fewest, as a walk of every process's files.
	const busy = await ask.busyAmong?.(quiet);
	for (const tree of quiet) {
		if (busy === undefined) stays.set(tree, HERE_CANT_SAY);
		else if (busy.has(tree)) stays.set(tree, HERE_BUSY);
		else ended.add(tree);
	}
	return { ended, stays };
}

/** What {@link countedHere} is asked by a sweep. */
export interface CountAsk
	extends Pick<HereAsk, "trees" | "carried" | "busyAmong"> {
	/** This machine's own records of the trees it cut. */
	readonly records: readonly {
		path: string;
		sessions?: readonly string[];
	}[];
	/** A path with its links followed. */
	real(path: string): string;
	/**
	 * The claimed trees their quests let idle rules take, which is every
	 * one but each repository's newest; nothing where the claims name
	 * none, and then every tree may be a newest.
	 */
	readonly letGo: readonly string[] | undefined;
	/** As {@link HereAsk.notEnded}, or nothing where no sign is read. */
	readonly notEnded?: HereAsk["notEnded"];
	/** The asked trees this run took, of which no sign is read. */
	readonly went?: ReadonlySet<string>;
	/**
	 * How long the signs are given to answer in, in milliseconds; left
	 * out, they are waited on however long they take.
	 */
	readonly withinMs?: number;
}

/**
 * How this machine's signs judge the trees a sweep asks of, or nothing
 * where it reads none of them or asks of no tree. A tree the run took
 * is said as gone and asked nothing. Where the claims let no tree go,
 * as a list in doubt lets none, every tree stays for that and no sign
 * is read. A sign that throws counts every tree it was asked of unread
 * and ends no run, and one that gives no answer in the time given
 * counts them too slow: the count is for reading afterwards, and a
 * sweep that can't take it has still done its work. A sign that never
 * gives the thread back can't be bounded from here.
 */
export async function countedHere(
	ask: CountAsk,
): Promise<HereJudged | undefined> {
	const notEnded = ask.notEnded;
	if (notEnded === undefined || ask.trees.length === 0) return undefined;
	const stays = new Map<string, string>();
	const here = ask.trees.filter((tree) => {
		if (ask.went?.has(tree)) stays.set(tree, HERE_WENT);
		return !stays.has(tree);
	});
	const letGo = new Set((ask.letGo ?? []).map((path) => ask.real(path)));
	if (letGo.size === 0) {
		for (const tree of here) stays.set(tree, HERE_NONE_LET_GO);
		return { ended: new Set(), stays };
	}
	if (here.length === 0) return { ended: new Set(), stays };
	const records = ask.records.map((record) => ({
		at: ask.real(record.path),
		sessions: record.sessions ?? [],
	}));
	// A tree has the sessions of every record of it, of one around it
	// and of one within it, as the node's word reads them.
	const sessions = new Map(
		here.map((tree) => [
			tree,
			[
				...new Set(
					records
						.filter((record) => touches(record.at, tree))
						.flatMap((record) => record.sessions),
				),
			],
		]),
	);
	const unsaid = (why: string, fault?: string): HereJudged => ({
		ended: new Set(),
		stays: new Map([...stays, ...here.map((tree) => [tree, why] as const)]),
		...(fault === undefined ? {} : { fault }),
	});
	try {
		const judging = judgedHere({
			trees: here,
			sessionsOf: (tree) => sessions.get(tree) ?? [],
			newest: (tree) => !letGo.has(tree),
			notEnded,
			...(ask.carried === undefined ? {} : { carried: ask.carried }),
			...(ask.busyAmong === undefined ? {} : { busyAmong: ask.busyAmong }),
		});
		const judged =
			ask.withinMs === undefined
				? await judging
				: await settledWithin(judging, ask.withinMs);
		if (judged === undefined) return unsaid(HERE_TOO_SLOW);
		return {
			ended: judged.ended,
			stays: new Map([...stays, ...judged.stays]),
		};
	} catch (error) {
		return unsaid(
			HERE_UNREAD,
			error instanceof Error ? error.message : String(error),
		);
	}
}

/** What {@link asideWereItSpent} reads of one tree the run judged. */
export interface HereKept {
	/** Why the run kept it, or nothing where it didn't. */
	readonly kept?: string;
	/** Whether the run left it for the next. */
	readonly left: boolean;
	/** Whether a claim alone made that keep. */
	readonly byClaimAlone: boolean;
	/** What follows a keep's reason where its work wasn't put aside. */
	readonly notAside: string;
	/** The one reason there that a standing claim gives. */
	readonly claimed: string;
	/** Whether a put-aside's other guards would let its work go aside. */
	readonly unguarded: boolean;
}

/**
 * What a run that counted a tree's claim spent by this machine's signs
 * would do with it, said as one of the reasons above: read off the keep
 * the run made of it, which says each guard that kept its work.
 */
export function asideWereItSpent(tree: HereKept): string {
	if (tree.left) return HERE_UNJUDGED;
	if (tree.kept === undefined) return HERE_NOT_BY_CLAIM;
	const aside = tree.unguarded ? HERE_WOULD_ASIDE : HERE_GUARDED;
	if (tree.byClaimAlone) return aside;
	const at = tree.kept.indexOf(tree.notAside);
	if (at === -1) return HERE_NOT_BY_CLAIM;
	// A keep names every guard that held its work, so the claim alone
	// after it is the claim alone in the way.
	return tree.kept.slice(at + tree.notAside.length) === tree.claimed
		? aside
		: HERE_GUARDED;
}

/** How many trees stay or would go for each reason. */
export function talliedHere(
	stays: ReadonlyMap<string, string>,
	ended: ReadonlyMap<string, string>,
): Record<string, number> | undefined {
	const tally: Record<string, number> = {};
	for (const why of [...stays.values(), ...ended.values()]) {
		tally[why] = (tally[why] ?? 0) + 1;
	}
	return Object.keys(tally).length === 0 ? undefined : tally;
}
