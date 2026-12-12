/**
 * How a session's arrival on a worker ended, on its way home by its
 * node's outbox, and as home reads it.
 *
 * An arrival that isn't whole leaves a file in the handover folder it
 * read (`arrival-record.ts`), which stays on the machine arriving: a
 * worker's scratch rides nowhere. On 7 December a hub carried to a
 * room gave up there, and the window it left waited twenty minutes on
 * a row that would never come, then said only that it hadn't arrived.
 * So an arrival on a worker also puts how it ended in the quest's
 * outbox, `handover/outbox/<session>.arrival.json`, which home's node
 * takes into `outbox.from-<worker>/` of the quest's scratch there
 * (`runs-outbox.ts` says the road). It is put there whole or not: a
 * file taken away on the worker would leave home's older copy
 * standing. For the same reason an arrival that starts puts that it is
 * under way over the word before it: one started again for the same
 * carry would otherwise be given up on for the first one's end.
 *
 * Home reads it as a claim of the worker its folder names, as data
 * alone, and only one made since the session's newest carry from this
 * machine, known by the done files its carries wrote here: a word
 * stamped more than a minute before the newest of them is an older
 * carry's. The minute is for two clocks that differ, a worker's and
 * this one's.
 */

import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readdirSync,
	readSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { cutWhole, oneLine, plainQuotes } from "../../mesh/one-line.ts";
import { isRecord } from "../record.ts";
import { writeWhole } from "../write-whole.ts";
import {
	type ArrivalLeft,
	type ArrivalRecord,
	leftOf,
} from "./arrival-record.ts";
import { codeOf, isMissing, namesAFile } from "./beside-record.ts";
import { sameMachine } from "./carried-join.ts";
import { doneFileOf, HANDOVER, handoverOf } from "./handover.ts";
import { OUTBOX, TAKEN_FROM } from "./runs-outbox.ts";
import { handoverMade } from "./stage.ts";

/** What an arrival says home: that it is under way, or how it ended. */
type ArrivalHome =
	| {
			readonly session: string;
			readonly at: string;
			readonly arriving: true;
	  }
	| {
			readonly session: string;
			readonly at: string;
			readonly whole: true;
			/** Why the READMEs of the quests above its own weren't laid. */
			readonly unlaid?: string;
			/**
			 * The quests above whose README it reads from a carried copy,
			 * as the copies name them: home holds each against its own
			 * chain of the quest's parents before sharing it.
			 */
			readonly copied?: readonly string[];
	  }
	| ArrivalLeft;

/**
 * A name a node takes home from an outbox: letters, digits, dots,
 * dashes and underscores, a letter or digit first (mycelium's
 * `src/gate/outbox.rs`, read on 7 December).
 */
const NODE_TAKES = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The longest such name. */
const LONGEST_NAME = 100;

/** The name `session`'s arrival goes home under. */
function nameOf(session: string): string {
	return `${session}.arrival.json`;
}

/** Where a worker puts what `session`'s arrival says home. */
export function arrivalHomeOf(scratch: string, session: string): string {
	return join(scratch, HANDOVER, OUTBOX, nameOf(session));
}

/**
 * Puts `said` in the quest's outbox, over what was there. Throws,
 * putting nothing, under a name a node takes no file by, and where the
 * outbox is a link or lies under one, as a handover is refused.
 */
function put(scratch: string, session: string, said: ArrivalHome): void {
	const name = nameOf(session);
	if (!NODE_TAKES.test(name) || name.length > LONGEST_NAME) {
		throw new Error(
			`A node takes no file named ${JSON.stringify(name)} home from an outbox, so what this arrival says stays on this machine.`,
		);
	}
	const file = arrivalHomeOf(scratch, session);
	handoverMade(dirname(file));
	writeWhole(file, `${JSON.stringify(said)}\n`);
}

/** The most of why the READMEs above its quest weren't laid that goes home. */
const MOST_UNLAID = 600;

/**
 * Puts how `session`'s arrival ended in its quest's outbox, over any
 * word before it, whole or not. One that came whole without the
 * READMEs of the quests above its own says why, on one line: its
 * session started outside its lead's orchestration, which home would
 * otherwise learn only by asking it. One that reads READMEs above its
 * quest from carried copies names those quests, which home cures by
 * sharing each with that machine by name. Throws as
 * {@link sayArriving} does.
 */
export function sayArrivalHome(
	scratch: string,
	session: string,
	arrival: Pick<
		ArrivalRecord,
		"at" | "whole" | "said" | "again" | "unlaid" | "copied"
	>,
	lacking: readonly string[],
): void {
	put(
		scratch,
		session,
		arrival.whole
			? {
					session,
					at: arrival.at,
					whole: true,
					...(arrival.unlaid === undefined
						? {}
						: { unlaid: cutWhole(oneLine(arrival.unlaid), MOST_UNLAID) }),
					...(arrival.copied === undefined || arrival.copied.length === 0
						? {}
						: { copied: arrival.copied }),
				}
			: leftOf(session, arrival, lacking),
	);
}

/**
 * Puts in its quest's outbox that `session`'s arrival is under way
 * since `at`, over any word before it. Throws, putting nothing, under
 * a name a node takes no file by or through a link.
 */
export function sayArriving(
	scratch: string,
	session: string,
	at: string,
): void {
	put(scratch, session, { session, at, arriving: true });
}

/** What a worker said home of an arrival, as this machine says it on. */
export type ArrivalSaid =
	| { readonly whole: true }
	| {
			readonly whole: false;
			/** Its why, on one line, closing no quote, cut. */
			readonly why: string;
			/** The files it lacked, by name, as far as it named them. */
			readonly lacking: readonly string[];
	  };

/** The most of a taken file that is read: one arrival's word is small. */
const MOST_BYTES = 64 * 1024;

/** The most of a worker's why that is said on. */
const MOST_WHY_SAID = 600;

/** The most of one lacking file's name, and of such names, said on. */
const MOST_NAME_SAID = 120;
const MOST_NAMES_SAID = 50;

/** How far a worker's clock and this one may differ, either way. */
export const CLOCKS_DIFFER_MS = 60_000;

/** How a taken file is opened: no link followed, no pipe waited on. */
const READ_AS_FILE =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** What looking for a worker's word of an arrival needs. */
interface ArrivalAsked {
	/** The folder every quest's scratch lies in. */
	readonly workspaces: string;
	readonly session: string;
	/** The machine the session was carried to. */
	readonly to: string;
	/** This machine, as its carries name their handover. */
	readonly here: string;
	/** Now, in epoch milliseconds. */
	readonly now: number;
	/**
	 * The carry asked of, where the asker knows which: when its done
	 * file was written and the quests it was for. One whose done file a
	 * start set aside (went.ts) stands under no name looked for here, so
	 * a word home that answers it is found only this way.
	 */
	readonly carry?: { readonly at: number; readonly quests: readonly string[] };
}

/** When the file at `path` was last written, or nothing where none is. */
function writtenAt(path: string): number | undefined {
	try {
		const stats = lstatSync(path);
		return stats.isFile() ? stats.mtimeMs : undefined;
	} catch {
		// No such file: this machine made no carry of it on this quest.
		return undefined;
	}
}

/**
 * Whether `path` is a folder itself, never a link to one. Throws for
 * an asker that is `sure` where it is there and can't be looked at.
 */
function isFolder(path: string, sure = false): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch (error) {
		if (sure && !isMissing(error)) throw error;
		return false;
	}
}

/**
 * The names in the folder at `path`, or none where it can't be
 * listed. Throws for an asker that is `sure` where it is there and
 * can't be.
 */
function namesIn(path: string, sure = false): string[] {
	try {
		return readdirSync(path);
	} catch (error) {
		if (sure && !isMissing(error)) throw error;
		return [];
	}
}

/**
 * The record in the small regular file at `path`, or nothing. Throws
 * for an asker that is `sure` where a file is there and can't be
 * opened or read: that says nothing of what it holds.
 */
function recordIn(
	path: string,
	sure = false,
): Record<string, unknown> | undefined {
	let file: number;
	try {
		file = openSync(path, READ_AS_FILE);
	} catch (error) {
		const plain = isMissing(error) || codeOf(error) === "ELOOP";
		if (sure && !plain) throw error;
		// Not there, or a link.
		return undefined;
	}
	let text: string;
	try {
		if (!fstatSync(file).isFile()) return undefined;
		// One byte past the bound is asked for, so a file over it is known
		// as one however it grew since it was opened.
		const bytes = Buffer.alloc(MOST_BYTES + 1);
		const got = readSync(file, bytes, 0, bytes.length, 0);
		if (got > MOST_BYTES) return undefined;
		text = bytes.toString("utf8", 0, got);
	} catch (error) {
		if (sure) throw error;
		// Gone as it was read.
		return undefined;
	} finally {
		closeSync(file);
	}
	try {
		const read: unknown = JSON.parse(text);
		return isRecord(read) ? read : undefined;
	} catch {
		// Not JSON.
		return undefined;
	}
}

/**
 * What the worker `to` said home of how `session`'s arrival ended
 * since this machine last carried it, or nothing where its latest word
 * says none: no word, one that the arrival is under way, or one that
 * doesn't say whether it came whole.
 *
 * The session's carries are known by the done file each wrote in a
 * quest's handover for this machine, and a word answers the newest of
 * them, under whichever quest: it counts where it names the session
 * and is stamped no more than a minute before that done file was
 * written, nor more than a minute ahead of this clock. Of the words
 * that count, in each such quest's folders for that machine, known as
 * its row is by its name before the first dot, the one stamped last
 * is the one read.
 *
 * The join that asks isn't told its session's quest, and its words are
 * read by other versions than the one that wrote them, so each quest's
 * scratch is looked in for the one file the session's id names.
 */
export function arrivalSaidHome(asked: ArrivalAsked): ArrivalSaid | undefined {
	const latest = latestWord(asked);
	if (latest === undefined || typeof latest.word.whole !== "boolean") {
		return undefined;
	}
	return latest.word.whole ? { whole: true } : notWhole(latest.word);
}

/**
 * When the worker `to` said home that `session`'s arrival is under
 * way, in epoch milliseconds, where that is its latest word since this
 * machine last carried it; nothing where it said none since, or said
 * how the arrival ended.
 */
export function arrivalUnderWay(asked: ArrivalAsked): number | undefined {
	const latest = latestWord(asked);
	return latest?.word.arriving === true ? latest.at : undefined;
}

/**
 * The latest word the worker `asked.to` said home of the session's
 * arrival that counts, as {@link arrivalSaidHome} says one does, with
 * when it was stamped.
 */
function latestWord(
	asked: ArrivalAsked,
): { at: number; word: Record<string, unknown> } | undefined {
	const name = nameOf(asked.session);
	if (!NODE_TAKES.test(name)) return undefined;
	const known = asked.carry;
	const carries =
		known !== undefined
			? known.quests.map((quest) => ({ quest, at: known.at }))
			: namesIn(asked.workspaces).flatMap((quest) => {
					const at = writtenAt(
						doneFileOf(
							handoverOf(asked.workspaces, quest, asked.here),
							asked.session,
						),
					);
					return at === undefined ? [] : [{ quest, at }];
				});
	if (carries.length === 0) return undefined;
	const carried = Math.max(...carries.map((carry) => carry.at));
	let latest: { at: number; word: Record<string, unknown> } | undefined;
	for (const { quest } of carries) {
		const words = wordsSince(
			join(asked.workspaces, quest),
			asked.session,
			carried,
			asked.now,
		);
		for (const { worker, at, word } of words) {
			if (!sameMachine(worker, asked.to)) continue;
			if (latest === undefined || at > latest.at) latest = { at, word };
		}
	}
	return latest;
}

/**
 * Each word a worker said home of `session`'s arrival that lies in the
 * quest's scratch at `scratch` and counts for a carry whose done file
 * was written at `carried`, as {@link arrivalSaidHome} says one does,
 * with the worker whose folder holds it and when it was stamped. One
 * stamped ahead of `now` by more than clocks differ is none, where
 * `now` is given. For an asker that is `sure`, the scratch, a
 * worker's folder in it or a word that is there and can't be read
 * throws.
 */
function wordsSince(
	scratch: string,
	session: string,
	carried: number,
	now?: number,
	sure = false,
): { worker: string; at: number; word: Record<string, unknown> }[] {
	const name = nameOf(session);
	if (!NODE_TAKES.test(name)) return [];
	return namesIn(scratch, sure).flatMap((folder) => {
		if (!folder.startsWith(TAKEN_FROM)) return [];
		const worker = folder.slice(TAKEN_FROM.length);
		if (!namesAFile(worker)) return [];
		// A link planted for a reader to follow holds nothing of a worker's.
		if (!isFolder(join(scratch, folder), sure)) return [];
		const word = recordIn(join(scratch, folder, name), sure);
		if (word === undefined || word.session !== session) return [];
		const at = typeof word.at === "string" ? Date.parse(word.at) : Number.NaN;
		if (!(at > carried - CLOCKS_DIFFER_MS)) return [];
		if (now !== undefined && at > now + CLOCKS_DIFFER_MS) return [];
		return [{ worker, at, word }];
	});
}

/**
 * Whether any worker said home, in the quest's scratch at `scratch`,
 * that a pi started there on `session` since the carry whose done file
 * was written at `carried`: that its arrival is under way, or came
 * whole. A word that the carry failed before anything started
 * (carry-failed.ts) is weighed against this. A word that the arrival
 * didn't come whole is none: that arrival started no pi, as the word
 * it would be weighed against says, and one tried again says first
 * that it is under way. Any other word counts, since only that one
 * says nothing started; and one stamped ahead of this machine's clock
 * counts here, as it doesn't where a word says where the session is.
 * Left out, the word that the carry failed would stand for as long as
 * a machine's clock ran ahead, and a start be let in beside the copy
 * there; counted, a session stays shut that the person's variable
 * opens. An asker that is `sure` loses something where no word
 * reads as none started: for it, what is there and can't be read
 * throws.
 */
export function startedSince(
	scratch: string,
	session: string,
	carried: number,
	sure = false,
): boolean {
	return wordsSince(scratch, session, carried, undefined, sure).some(
		({ word }) => word.whole !== false,
	);
}

/** A worker's word of an arrival that wasn't whole, as it is said on. */
function notWhole(word: Record<string, unknown>): ArrivalSaid {
	const shown = (text: string, most: number) =>
		cutWhole(plainQuotes(oneLine(text)), most);
	const why =
		typeof word.why === "string" ? shown(word.why, MOST_WHY_SAID) : "";
	const lacking = Array.isArray(word.lacking) ? word.lacking : [];
	return {
		whole: false,
		why: why === "" ? "It said no why." : why,
		lacking: lacking
			.flatMap((one) =>
				typeof one === "string" ? [shown(one, MOST_NAME_SAID)] : [],
			)
			.filter((one) => one !== "")
			.slice(0, MOST_NAMES_SAID),
	};
}
