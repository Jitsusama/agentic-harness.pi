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
 * standing.
 *
 * Home reads it as a claim of the worker its folder names, as data
 * alone, and only one made after the carry it answers: the done file
 * that carry wrote on this machine is older than any arrival of it.
 */

import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readdirSync,
	readFileSync,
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
import { namesAFile } from "./beside-record.ts";
import { doneFileOf, HANDOVER, handoverOf } from "./handover.ts";
import { OUTBOX, TAKEN_FROM } from "./runs-outbox.ts";
import { handoverMade } from "./stage.ts";

/** How an arrival ended, as it goes home. */
type ArrivalHome =
	| { readonly session: string; readonly at: string; readonly whole: true }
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

/** Where a worker puts how `session`'s arrival ended, to go home. */
export function arrivalHomeOf(scratch: string, session: string): string {
	return join(scratch, HANDOVER, OUTBOX, nameOf(session));
}

/**
 * Puts how `session`'s arrival ended in its quest's outbox, over any
 * before it, whole or not. Throws, putting nothing, under a name a
 * node takes no file by, and where the outbox is a link or lies under
 * one, as a handover is refused.
 */
export function sayArrivalHome(
	scratch: string,
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "whole" | "said">,
	lacking: readonly string[],
): void {
	const name = nameOf(session);
	if (!NODE_TAKES.test(name) || name.length > LONGEST_NAME) {
		throw new Error(
			`A node takes no file named ${JSON.stringify(name)} home from an outbox, so how this arrival ended stays on this machine.`,
		);
	}
	const ended: ArrivalHome = arrival.whole
		? { session, at: arrival.at, whole: true }
		: leftOf(session, arrival, lacking);
	const file = arrivalHomeOf(scratch, session);
	handoverMade(dirname(file));
	writeWhole(file, `${JSON.stringify(ended)}\n`);
}

/** Puts that `session`'s arrival is under way. Not built yet. */
export function sayArriving(
	_scratch: string,
	_session: string,
	_at: string,
): void {}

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

/** How far ahead of this clock a worker's stamp may be. */
const MOST_AHEAD_MS = 60_000;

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

/** Whether `path` is a folder itself, never a link to one. */
function isFolder(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch {
		return false;
	}
}

/** The record in the small regular file at `path`, or nothing. */
function recordIn(path: string): Record<string, unknown> | undefined {
	let file: number;
	try {
		file = openSync(path, READ_AS_FILE);
	} catch {
		// Not there, or a link.
		return undefined;
	}
	try {
		const stats = fstatSync(file);
		if (!stats.isFile() || stats.size > MOST_BYTES) return undefined;
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		return isRecord(read) ? read : undefined;
	} catch {
		// Not JSON, or gone as it was read.
		return undefined;
	} finally {
		closeSync(file);
	}
}

/**
 * What the worker `to` said home of `session`'s arrival since this
 * machine carried it there, or nothing where it said none that counts.
 * The carry is known by the done file it wrote in a quest's handover
 * for this machine; a word counts where it names the session, says
 * whether it came whole and is stamped after that done file was
 * written and no more than a minute ahead of this clock. Where more
 * than one quest holds both, the word stamped last is the one said.
 *
 * The join that asks isn't told its session's quest, and its words are
 * read by other versions than the one that wrote them, so each quest's
 * scratch is looked in for the one file the session's id names.
 */
export function arrivalSaidHome(asked: ArrivalAsked): ArrivalSaid | undefined {
	const name = nameOf(asked.session);
	if (!NODE_TAKES.test(name) || !namesAFile(asked.to)) return;
	let quests: string[];
	try {
		quests = readdirSync(asked.workspaces);
	} catch {
		// No scratch at all: nothing was carried from here.
		return;
	}
	let newest: { at: number; said: ArrivalSaid } | undefined;
	for (const quest of quests) {
		const carried = writtenAt(
			doneFileOf(
				handoverOf(asked.workspaces, quest, asked.here),
				asked.session,
			),
		);
		if (carried === undefined) continue;
		const taken = join(asked.workspaces, quest, `${TAKEN_FROM}${asked.to}`);
		// A link planted for a reader to follow holds nothing of a worker's.
		if (!isFolder(taken)) continue;
		const word = recordIn(join(taken, name));
		if (word === undefined || word.session !== asked.session) continue;
		if (typeof word.whole !== "boolean") continue;
		const at = typeof word.at === "string" ? Date.parse(word.at) : Number.NaN;
		if (!(at > carried) || at > asked.now + MOST_AHEAD_MS) continue;
		if (newest !== undefined && newest.at >= at) continue;
		newest = { at, said: word.whole ? { whole: true } : notWhole(word) };
	}
	return newest?.said;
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
