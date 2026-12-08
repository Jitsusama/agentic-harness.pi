/**
 * Whether a session was carried from this machine and hasn't come
 * back, and where it went, read from what its carries left here.
 *
 * A carry writes its done file and closes the session, but the log
 * stays, and nothing kept a later `pi --session <id>` from opening it:
 * a holder woken by a message, a host taking up its roster, or the
 * person, each would run the log here beside the copy that runs on the
 * machine it went to, and whichever is carried next writes over the
 * other's lines. So whoever starts a session asks here first.
 *
 * It left where a done file names it in a quest's handover for this
 * machine (handover.ts). It came back where, since the newest of them,
 * an arrival here was recorded (arrival-record.ts) or another
 * machine's done file for it was written here: an arrival starts pi
 * though its record couldn't be written, and the done file it read
 * lies here either way. Both are this machine's own files, so their
 * times are compared as they stand. It also counts as back where its
 * log here holds a message later than it left: it has run here since,
 * as sessions did before anything asked, so it lives here whatever a
 * done file says, and turning it away would only stop work under way.
 * Only a message counts, since a start that was turned away may still
 * write an entry of another kind.
 *
 * Where it went is the machine whose row in the node says how to join
 * it; else the worker that said home its arrival came whole
 * (arrival-home.ts), or that it is under way, for as long as an arrival
 * may take, since the join there waits for it; else a machine whose
 * row has no such words, which may be one it only passed through. One
 * that said the arrival didn't come whole never
 * started pi, so the log here is the only one. A done file names no
 * machine, so a carry not yet arrived, or one to a machine the node
 * can't see, is known only as away.
 */

import {
	closeSync,
	fstatSync,
	lstatSync,
	openSync,
	readdirSync,
	readSync,
} from "node:fs";
import { join } from "node:path";
import type { NodeSession } from "../../mesh/node.ts";
import { joinableMachine } from "../session/carried-note.ts";
import { arrivalSaidHome, arrivalUnderWay } from "./arrival-home.ts";
import { arrivalRecordOf } from "./arrival-record.ts";
import { namesAFile } from "./beside-record.ts";
import { ARRIVAL_WAIT_MS, sameMachine } from "./carried-join.ts";
import { doneFileOf, HANDOVER, handoverOf } from "./handover.ts";
import { TAKEN_FROM } from "./runs-outbox.ts";

/** A session's id as a file may be named for it: no path, no flag. */
const PLAIN_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** What asking whether a session left this machine needs. */
export interface AwayAsked {
	/** The folder every quest's scratch lies in. */
	readonly workspaces: string;
	readonly session: string;
	/** This machine, as its carries name their handover. */
	readonly here: string;
	/** The session's log on this machine, where it has one. */
	readonly log?: string;
}

/** A session's newest carry from this machine, not come back from. */
export interface Away {
	/** When its done file was written, in epoch milliseconds. */
	readonly at: number;
	/** Each quest a carry of it from this machine was for, in order. */
	readonly quests: readonly string[];
}

/** When the plain file at `path` was last written, or nothing where none is. */
function writtenAt(path: string): number | undefined {
	try {
		const stats = lstatSync(path);
		return stats.isFile() ? stats.mtimeMs : undefined;
	} catch {
		// No such file.
		return undefined;
	}
}

/** The names in the folder at `path`, in order, or none where it can't be listed. */
function namesIn(path: string): string[] {
	try {
		return readdirSync(path).sort();
	} catch {
		return [];
	}
}

/** How much of a log's end is read for its last message. */
const LOG_END_BYTES = 1024 * 1024;

/** The end of the file at `path`, or nothing where it can't be read. */
function endOf(path: string, most: number): string | undefined {
	let fd: number;
	try {
		fd = openSync(path, "r");
	} catch {
		// No such file.
		return undefined;
	}
	try {
		const size = fstatSync(fd).size;
		const from = Math.max(0, size - most);
		const end = Buffer.alloc(size - from);
		const read = readSync(fd, end, 0, end.length, from);
		const text = end.toString("utf8", 0, read);
		// Begun part-way, its first line is one cut short.
		return from === 0 ? text : text.slice(text.indexOf("\n") + 1);
	} catch {
		// A folder, or a file that went as it was read.
		return undefined;
	} finally {
		closeSync(fd);
	}
}

/** When the log line `line` says a message was written, or nothing for any other line. */
function messageAt(line: string): number | undefined {
	let entry: unknown;
	try {
		entry = JSON.parse(line);
	} catch {
		// A line cut short, or no entry.
		return undefined;
	}
	if (typeof entry !== "object" || entry === null) return undefined;
	const { type, timestamp } = entry as Record<string, unknown>;
	if (type !== "message" || typeof timestamp !== "string") return undefined;
	const at = Date.parse(timestamp);
	return Number.isNaN(at) ? undefined : at;
}

/**
 * Whether the log at `path` holds a message later than `left`, by the
 * last message in its end: a log is only added to, so that is its
 * newest.
 */
function ranSince(path: string, left: number): boolean {
	const lines = endOf(path, LOG_END_BYTES)?.split("\n") ?? [];
	for (let i = lines.length - 1; i >= 0; i -= 1) {
		const at = messageAt(lines[i] ?? "");
		if (at !== undefined) return at > left;
	}
	return false;
}

/**
 * The newest carry of `session` from this machine, where it hasn't come
 * back since; nothing for one never carried from here, one that came
 * back or has run here since, or an id no file could be named for.
 */
export function carriedAway(asked: AwayAsked): Away | undefined {
	const { workspaces, session, here } = asked;
	if (!PLAIN_ID.test(session)) return undefined;
	const every = namesIn(workspaces);
	const carries = every.flatMap((quest) => {
		const at = writtenAt(
			doneFileOf(handoverOf(workspaces, quest, here), session),
		);
		return at === undefined ? [] : [{ quest, at }];
	});
	if (carries.length === 0) return undefined;
	const left = Math.max(...carries.map((carry) => carry.at));
	if (asked.log !== undefined && ranSince(asked.log, left)) return undefined;
	const back = every.some((quest) => {
		const scratch = join(workspaces, quest);
		const arrived = writtenAt(arrivalRecordOf(scratch, session));
		if (arrived !== undefined && arrived >= left) return true;
		return namesIn(join(scratch, HANDOVER)).some((machine) => {
			if (sameMachine(machine, here)) return false;
			const came = writtenAt(
				doneFileOf(handoverOf(workspaces, quest, machine), session),
			);
			return came !== undefined && came > left;
		});
	});
	return back
		? undefined
		: { at: left, quests: carries.map((carry) => carry.quest) };
}

/** What asking where a session that left went needs. */
export interface WhereAsked extends AwayAsked {
	/** Now, in epoch milliseconds. */
	readonly now: number;
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly rows: readonly NodeSession[] | undefined;
}

/** Where a session carried from this machine stands. */
export type Where =
	/** It runs, or arrived whole, on the machine `to`. */
	| { readonly kind: "there"; readonly to: string }
	/** Its arrival on `to` didn't come whole, so pi never started there. */
	| { readonly kind: "unstarted"; readonly to: string; readonly why: string }
	/** No machine says it holds it. */
	| { readonly kind: "unknown" };

/**
 * Where the session that left by `away` went. First the machine whose
 * row in the node says how to join it, where that is another than this
 * one and a window could join it there; then the worker that said home
 * its arrival since came whole; then one that said it is under way, no
 * longer ago than an arrival may take; then a machine whose row has no
 * such words; then a worker that said its arrival didn't come whole;
 * else unknown.
 */
export function whereItWent(away: Away, asked: WhereAsked): Where {
	const { workspaces, session, here, now, rows } = asked;
	const elsewhere = (rows ?? []).flatMap((row) =>
		row.id === session &&
		joinableMachine(row.machine) &&
		!sameMachine(row.machine, here)
			? [{ to: row.machine, joins: (row.attach?.length ?? 0) > 0 }]
			: [],
	);
	const joined = elsewhere.find((row) => row.joins);
	if (joined !== undefined) return { kind: "there", to: joined.to };
	const workers = new Set(
		away.quests.flatMap((quest) =>
			namesIn(join(workspaces, quest))
				.filter((folder) => folder.startsWith(TAKEN_FROM))
				.map((folder) => folder.slice(TAKEN_FROM.length))
				.filter((worker) => namesAFile(worker) && joinableMachine(worker)),
		),
	);
	let unstarted: Where | undefined;
	let arriving: Where | undefined;
	for (const to of [...workers].sort()) {
		const word = { workspaces, session, to, here, now };
		const said = arrivalSaidHome(word);
		if (said?.whole) return { kind: "there", to };
		if (said !== undefined) {
			unstarted ??= { kind: "unstarted", to, why: said.why };
			continue;
		}
		const since = arrivalUnderWay(word);
		if (since !== undefined && now - since <= ARRIVAL_WAIT_MS) {
			arriving ??= { kind: "there", to };
		}
	}
	if (arriving !== undefined) return arriving;
	const [passed] = elsewhere;
	if (passed !== undefined) return { kind: "there", to: passed.to };
	return unstarted ?? { kind: "unknown" };
}
