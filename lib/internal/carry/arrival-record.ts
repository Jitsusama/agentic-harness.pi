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
 */

import { lstatSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { readPlain } from "../../core/work/plain-file.ts";
import { cutWhole } from "../../mesh/one-line.ts";
import { errnoOf } from "../files/errno.ts";
import { headerId } from "../quest/reopening/carried.ts";
import { writeWhole } from "../write-whole.ts";
import type { ArrivalLine } from "./arrive.ts";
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
	 * Why the READMEs of the quests above its own weren't laid, where
	 * they weren't (carry/above.ts): it came whole without them, with
	 * none of its lead's standing rules, and no line it said tells so.
	 */
	readonly unlaid?: string;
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
}

/**
 * The most logs kept first that a record carries on: each is one
 * return of the session to a folder it ran in, with turns taken there
 * meanwhile, that nobody was told of.
 */
const MOST_UNTOLD = 20;

/** What a log kept first is named with, after its own name (older-logs.ts). */
const KEPT_FIRST = /\.jsonl\.aside-\d{8}T\d{9}Z(-\d+)?$/u;

/**
 * The most of an arrival's record that is read for what it carries
 * on: far past what twenty paths and an arrival's lines run to.
 */
const RECORD_LIMIT = 1024 * 1024;

/**
 * The logs `session`'s last arrival recorded as kept first and told
 * to nobody, which still stand: read before that record is written
 * over, to be carried on. The record lies in the quest's scratch,
 * which the quest's own commands can write, and what it names is said
 * to a session as the machine's words. So it is read only where it is
 * a plain file, never through a link nor waited on as a pipe is, and
 * no further than {@link RECORD_LIMIT}; and only a path that is named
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
		const record: unknown = JSON.parse(
			readPlain(arrivalRecordOf(scratch, session), RECORD_LIMIT) ?? "",
		);
		untold = (record as { untold?: unknown } | null)?.untold;
	} catch {
		// No record, or none that reads: nothing is carried on, and the
		// arrival goes on as it would.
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
	arrival: Pick<ArrivalRecord, "at" | "said">,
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
	arrival: Pick<ArrivalRecord, "at" | "whole" | "said">,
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
	writeWhole(
		arrivalRecordOf(scratch, session),
		`${JSON.stringify(record, null, 2)}\n`,
	);
	folderStill(
		folder,
		"by the time this arrival's record was written, so where that record lies isn't known",
	);
}

/** Throws, saying `so`, unless `folder` is itself a folder and no link. */
function folderStill(folder: string, so: string): void {
	if (lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return;
	throw new Error(`${folder} is a link or no folder, ${so}.`);
}
