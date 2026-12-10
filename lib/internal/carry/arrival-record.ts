/**
 * What a session's last arrival said, kept in its quest's scratch.
 *
 * mycelium starts `pi-carry arrive` in a held session, whose output goes
 * to that session's terminal and nowhere else. When an arrival failed
 * before pi started, the hold ended and took its output with it: on
 * 23 November a carried session came to stand nowhere, and nothing on
 * either machine said why. So each arrival writes every line it said,
 * and whether it came whole, to `arrivals/<session>.json` in the quest's
 * scratch, written over by the next arrival of the same session.
 *
 * That record stays on the machine arriving. On 7 December a hub's
 * arrival on a room gave up, its hold ended, and the machine it left
 * had nothing to read of why. So an arrival that doesn't come whole
 * also leaves one small file in the handover folder, beside where its
 * done file goes, which is the folder the two machines share: why it
 * ended and the files it lacked. One that comes whole takes it away.
 * Both records of one that didn't come whole also say what a hand
 * types to try it again ({@link triedAgainBy}).
 */

import { lstatSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { readPlain } from "../../core/work/plain-file.ts";
import { cutWhole } from "../../mesh/one-line.ts";
import { errnoOf } from "../files/errno.ts";
import { headerId } from "../quest/reopening/carried.ts";
import { writeWhole } from "../write-whole.ts";
import type { ArrivalLine } from "./arrive.ts";
import { KEPT_FIRST_AS } from "./older-logs.ts";
import { handoverMade, unlinked } from "./stage.ts";

/** The folder of a quest's scratch the arrival records go in. */
export const ARRIVALS = "arrivals";

/** One arrival, as its record keeps it. */
export interface ArrivalRecord {
	readonly at: string;
	readonly from: string;
	readonly whole: boolean;
	readonly said: readonly ArrivalLine[];
	/**
	 * How many of the first lines it said were left out of `said`, where
	 * the record would otherwise have passed what is read of one
	 * ({@link RECORD_LIMIT}).
	 */
	readonly saidLeftOut?: number;
	/**
	 * Why the READMEs of the quests above its own weren't laid, where
	 * they weren't (carry/above.ts): it came whole without them, with
	 * none of its lead's standing rules, and no line it said tells so.
	 */
	readonly unlaid?: string;
	/**
	 * The quests above its own whose README it reads from a copy a
	 * carry laid, since this machine's quests hold none, the farthest
	 * first (above-copied.ts): its lead's rules are as old as that carry
	 * until each is shared here by name. They are as the carried copies
	 * name them, so a reader holds each against the quest's own parents
	 * before sharing it.
	 */
	readonly copied?: readonly string[];
	/**
	 * What became of the session's steer of `unlaid`, and of `copied`:
	 * a steer that failed is said on streams that die with the hold.
	 */
	readonly unlaidSteer?: "given" | "withheld" | "failed";
	readonly copiedSteer?: "given" | "withheld" | "failed";
	/**
	 * Who carried it and why, where its carry said, and what became of
	 * the session's steer of that. A steer dies with the copy that took
	 * it, so this is where it is kept.
	 */
	readonly carried?: {
		readonly by: string;
		readonly why: string;
		readonly steer: CarriedSteer;
	};
	/**
	 * Each log kept under another name before a copy was written over
	 * it (older-logs.ts) that no session was steered of yet, by this
	 * arrival or one before it. No later arrival finds such a log
	 * again, and this record is written over by the next, so the word
	 * of it is carried from record to record until a steer takes it
	 * ({@link untoldOf}).
	 */
	readonly untold?: readonly string[];
	/**
	 * Each such log this arrival's steer told the session of. The steer
	 * names the first few and says this record names the rest, so they
	 * are kept here, and no later arrival carries them on.
	 */
	readonly told?: readonly string[];
	/**
	 * What a hand types to try it again, where it didn't come whole
	 * ({@link triedAgainBy}).
	 */
	readonly again?: string;
}

/** A name a shell takes as one word and no option, whoever wrote it. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * What a hand does to try `session`'s arrival from the machine `from`
 * again, in words: where, as whom, and what to type. An arrival that
 * isn't whole starts no pi and its hold ends, so until someone types
 * this the session stands nowhere: on 10 December the words had to be
 * read out of this package's source while one did. Nothing where a
 * name isn't plain, since the words are read on another machine and
 * typed into a shell.
 */
export function triedAgainBy(
	quest: string,
	from: string,
	session: string,
): string | undefined {
	if (![quest, from, session].every((name) => PLAIN.test(name))) {
		return undefined;
	}
	return `On the machine it arrived on, as one who sees the folders its sessions see, type: pi-carry arrive ${quest} --from ${from} --session ${session}. It came whole where that exits 0 and its last line is of kind "sessions"; it starts no pi.`;
}

/**
 * The most logs kept first that a record carries on: each is one
 * return of the session to a folder it ran in, with turns taken there
 * meanwhile, that nobody was told of.
 */
const MOST_UNTOLD = 20;

/**
 * What a log kept first is named with, after its own name: never the
 * name an older log is put aside under, which holds nothing the log
 * placed lacks, so a record rewritten to name one of those as untold
 * has the session told of none.
 */
const KEPT_FIRST = new RegExp(
	`\\.jsonl${KEPT_FIRST_AS.replaceAll(".", "\\.")}\\d{8}T\\d{9}Z(-\\d+)?$`,
	"u",
);

/**
 * The most of an arrival's record that is read for what it carries
 * on, and so the most one is written as: an arrival's lines have no
 * bound of their own, as one that waits hours on many files says
 * them all again each half minute, and a record read cut short reads
 * as none, with what it carries on lost.
 */
export const RECORD_LIMIT = 1024 * 1024;

/**
 * The logs `session`'s last arrival recorded as kept first and told
 * to nobody, which still stand: read before that record is written
 * over, to be carried on. The record lies in the quest's scratch,
 * which the quest's own commands can write, and what it names is said
 * to a session as the machine's words. So it is read only where it is
 * a plain file in a folder that is itself a folder, never through a
 * link at either name nor waited on as a pipe is, and no further than
 * {@link RECORD_LIMIT}; and only a path that is named
 * as a log kept first, lies in pi's store `sessions` as written, is a
 * plain file there and names no other session in its header is taken
 * from it. Each path is judged by itself: one that can't be looked at
 * is left out, and the rest are carried on. None where there is no
 * record, or none that reads.
 *
 * What it doesn't do: carry on the word of a log whose folder can't
 * be looked at just now, which the next record then no longer names;
 * or keep a quest's command from removing the record or the word in
 * it, so that a log kept first is told to nobody.
 */
export function untoldOf(
	scratch: string,
	session: string,
	sessions: string,
): readonly string[] {
	let untold: unknown;
	try {
		// As it is written: a folder made a link is written through by no
		// arrival, so a record read through one would never be replaced,
		// and what it names would be told again at every arrival.
		const record = recordRead(scratch, session);
		untold = (record as { untold?: unknown } | null)?.untold;
	} catch {
		// No record, or none that reads, or a folder for them that is a
		// link: nothing is carried on, and the arrival goes on as it would.
		return [];
	}
	if (!Array.isArray(untold)) return [];
	const store = `${resolve(sessions)}${sep}`;
	return untold
		.filter(
			(path): path is string =>
				typeof path === "string" &&
				resolve(path) === path &&
				path.startsWith(store) &&
				KEPT_FIRST.test(path) &&
				keptFor(path, session),
		)
		.slice(-MOST_UNTOLD);
}

/**
 * `session`'s last arrival as its record under `scratch` parses, read
 * with the care {@link untoldOf} says: only a plain file in a folder
 * that is itself a folder, and no further than {@link RECORD_LIMIT}.
 * Throws where there is no record, or none that reads so.
 */
export function recordRead(scratch: string, session: string): unknown {
	folderStill(join(scratch, ARRIVALS), "so no record is read through it");
	return JSON.parse(
		readPlain(arrivalRecordOf(scratch, session), RECORD_LIMIT) ?? "",
	);
}

/**
 * Writes down at once, as untold, the log an arrival kept first at
 * `kept`, with those `carriedOn` from the record before it, each
 * named once, in the order first named. The session's older logs are read
 * next, each whole, and an arrival killed while they are has said no
 * line that names the log its copy was placed over: this record is
 * then the only word of it, and of those carried on, which the
 * record it replaces named. It says the arrival didn't come whole,
 * as none has by then, with the lines `said` so far; the record the
 * arrival writes as it ends replaces it.
 */
export function recordKeptFirst(
	scratch: string,
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "from" | "said">,
	carriedOn: readonly string[],
	kept: string,
): void {
	recordArrival(scratch, session, {
		at: arrival.at,
		from: arrival.from,
		whole: false,
		said: arrival.said,
		untold: [...new Set([...carriedOn, kept])],
	});
}

/**
 * Keeps the word of the logs an arrival `kept` first, in the one order
 * that loses none: `record` writes them down as untold before `tell`
 * steers the session, handed where that record lies, and writes them
 * down as told only once `tell` has returned, where the steer wasn't
 * `withheld`. An arrival that ends between the two, or whose `tell`
 * throws, which is thrown on, leaves them untold for the next
 * arrival, which then tells them a second time at worst; a record
 * that said told first would have them told to nobody. Answers how
 * the record names them as it ends.
 */
export function tellOfKept(
	kept: readonly string[],
	withheld: boolean,
	record: (as: "untold" | "told") => string | undefined,
	tell: (record: string | undefined) => void,
): "untold" | "told" {
	tell(record("untold"));
	if (withheld || kept.length === 0) return "untold";
	record("told");
	return "told";
}

/**
 * Whether a plain file stands at `path` whose header names no session
 * but `session`. One kept because it couldn't be held against the log
 * that came may have no header that reads, and is its session's still.
 */
function keptFor(path: string, session: string): boolean {
	try {
		if (!lstatSync(path).isFile()) return false;
	} catch {
		// Not there by now, or its folder can't be looked at.
		return false;
	}
	const names = headerId(path);
	return names === undefined || names === session;
}

/**
 * What became of the steer that tells an arrived session who carried
 * it: `given` to its inbox, as it was about to be when the record was
 * written, which is written again as `failed` where it then couldn't
 * be; `withheld`, since a copy of it here that answers its address
 * would have taken it as its own carry; or `none`, by an arrival that
 * didn't come whole, which starts no pi here and steers nothing.
 */
export type CarriedSteer = "given" | "withheld" | "failed" | "none";

/** The file `session`'s last arrival is recorded in. */
export function arrivalRecordOf(scratch: string, session: string): string {
	return join(scratch, ARRIVALS, `${session}.json`);
}

/** What an arrival that didn't come whole leaves in its handover folder. */
export interface ArrivalLeft {
	readonly session: string;
	readonly at: string;
	readonly whole: false;
	/** Each tree it refused and why, then the last failure it said. */
	readonly why: string;
	/** The files it still lacked as it ended, by name. */
	readonly lacking: readonly string[];
	/** What a hand types to try it again, where that can be said. */
	readonly again?: string;
}

/**
 * The most of a why, in characters, and of the files lacked, by name,
 * that is left: an arrival's lines and a handover's listing have no
 * bound of their own, and what is left is read on another machine.
 */
const MOST_WHY = 2000;
const MOST_LACKING = 200;

/** What `session`'s arrival that didn't come whole leaves: why, and what it lacked. */
export function leftOf(
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "said" | "again">,
	lacking: readonly string[],
): ArrivalLeft {
	// A refused tree says its why on its own line, never a failed one.
	const refused = arrival.said.flatMap((line) =>
		line.kind === "tree" && line.did === "refused"
			? [`The tree ${line.path} was refused: ${line.why ?? "it said no why."}`]
			: [],
	);
	const failed = arrival.said
		.flatMap((line) => (line.kind === "failed" ? [line.why] : []))
		.slice(-1);
	const why = [...refused, ...failed].join(" ");
	return {
		session,
		at: arrival.at,
		whole: false,
		why:
			why === ""
				? "It ended not whole and said no why."
				: cutWhole(why, MOST_WHY),
		lacking: lacking.slice(0, MOST_LACKING),
		...(arrival.again === undefined ? {} : { again: arrival.again }),
	};
}

/** The file `session`'s arrival leaves in `handover` when it isn't whole. */
export function arrivalLeftOf(handover: string, session: string): string {
	return join(handover, `${session}.arrival.json`);
}

/**
 * Leaves in `handover` why `session`'s arrival wasn't whole and what
 * it was `lacking`, over any before it, or takes that file away once
 * it came whole. Throws, leaving and taking nothing, where the handover
 * is a link or lies under one: a fenced command may write there, and
 * would have this written or removed wherever its link led.
 */
export function leaveArrival(
	handover: string,
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "whole" | "said" | "again">,
	lacking: readonly string[],
): void {
	const file = arrivalLeftOf(handover, session);
	if (arrival.whole) {
		unlinked(handover);
		rmSync(file, { force: true });
		return;
	}
	const left = leftOf(session, arrival, lacking);
	handoverMade(handover);
	writeWhole(file, `${JSON.stringify(left)}\n`);
}

/**
 * Records `session`'s arrival in `scratch`, over any before it. Throws,
 * writing nothing, where the folder the records go in is a link or no
 * folder: a fenced command of the quest can make it one, and an
 * arrival runs outside that fence, so it would write wherever the link
 * led. The folder is made here by itself, so one made as a link since
 * the look fails as it exists, and it is looked at again once the
 * record is written: one that became a link meanwhile throws too, so
 * no caller names a record that may lie wherever that link led.
 *
 * A record whose lines would take it past {@link RECORD_LIMIT} is
 * written without the first of them, saying how many, so that what it
 * carries on is still read by the next arrival.
 *
 * What it doesn't do: keep a record from being written where such a
 * link led, where the folder was swapped for one between the first
 * look and the write. The second look finds that out after the
 * bytes have landed, as a file of this session's name there.
 */
export function recordArrival(
	scratch: string,
	session: string,
	record: ArrivalRecord,
): void {
	const folder = join(scratch, ARRIVALS);
	mkdirSync(scratch, { recursive: true });
	try {
		mkdirSync(folder);
	} catch (error) {
		// Already there, as whatever the look below finds it to be.
		if (errnoOf(error) !== "EEXIST") throw error;
	}
	folderStill(folder, "so this arrival isn't recorded through it");
	writeWhole(arrivalRecordOf(scratch, session), fitting(record));
	folderStill(
		folder,
		"by the time this arrival's record was written, so where that record lies isn't known",
	);
}

/**
 * `record` as it is written: whole, or where that passes
 * {@link RECORD_LIMIT}, without the first of the lines it said, half
 * of those left at a time until it fits, saying how many are left
 * out. The last lines say how it ended, so they are the ones kept.
 */
function fitting(record: ArrivalRecord): string {
	let said = record.said;
	for (;;) {
		const leftOut = record.said.length - said.length;
		const text = `${JSON.stringify(
			leftOut === 0 ? record : { ...record, said, saidLeftOut: leftOut },
			null,
			2,
		)}\n`;
		if (Buffer.byteLength(text) <= RECORD_LIMIT || said.length === 0) {
			return text;
		}
		said = said.slice(Math.ceil(said.length / 2));
	}
}

/** Throws, saying `so`, unless `folder` is itself a folder and no link. */
function folderStill(folder: string, so: string): void {
	if (lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return;
	throw new Error(`${folder} is a link or no folder, ${so}.`);
}
