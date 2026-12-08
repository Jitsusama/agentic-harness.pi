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
 * machine (handover.ts). A quest's scratch takes files from commands
 * run under a fence, so a done file is believed only where it reads as
 * a handover of this very session, and not where it is stamped ahead
 * of this machine's clock by more than clocks differ, which no carry
 * from here writes and which would outlast every message the log
 * takes.
 *
 * It came back where, since the newest of them, an arrival here was
 * recorded that doesn't say it failed to come whole
 * (arrival-record.ts): one that did started no pi. It also came back
 * where another machine's done file for it lies here and its log here
 * was written since that file: an arrival starts pi though its record
 * couldn't be written, and places the log last, so until then the log
 * here is the old one, which that arrival is about to write over.
 * Written since is not enough: pi adds an entry as it starts, before
 * anything can ask, as where its thinking level differs from the
 * log's, and that write is the start's own on the old log. An arrival
 * places the log as a new file, so it is the one placed where it was
 * made since that done file. Where the filesystem doesn't say when a
 * file was made, the log is read instead: one whose last entry is
 * stamped since the done file was added to by a pi here. These are
 * this machine's own files, so their times are compared as they
 * stand. It counts as back too where its log here holds a message
 * later than it left: it has run here since, as sessions did before
 * anything asked, so it lives here whatever a done file says, and
 * turning it away would only stop work under way. Only a message
 * counts, since a start that was turned away may still write an entry
 * of another kind; and no assistant message that says its run was
 * aborted, which is all a run stopped on a session turned away leaves.
 *
 * Where it went is the machine whose row in the node says how to join
 * it and that it is busy or idle there, which alone says it runs; else
 * the worker that said home its arrival came whole (arrival-home.ts),
 * or that it is under way, for as long as an arrival may take, since
 * the join there waits for it. Any other row only lists it: one with
 * no words to join by may be a machine it passed through, and one that
 * ended or can't be reached says where it was. A worker that said the
 * arrival didn't come whole started no pi then, but the same carry's
 * arrival is tried again there, so it is no word that the session runs
 * nowhere. A done file names no machine, so a carry not yet arrived,
 * or one to a machine the node can't see, is known only as away.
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
import { readPlain } from "../../core/work/plain-file.ts";
import type { NodeSession } from "../../mesh/node.ts";
import { joinableMachine } from "../session/carried-note.ts";
import {
	arrivalSaidHome,
	arrivalUnderWay,
	CLOCKS_DIFFER_MS,
} from "./arrival-home.ts";
import { arrivalRecordOf } from "./arrival-record.ts";
import { namesAFile } from "./beside-record.ts";
import { ARRIVAL_WAIT_MS, sameMachine } from "./carried-join.ts";
import { doneFileOf, HANDOVER, handoverOf, readHandover } from "./handover.ts";
import { TAKEN_FROM } from "./runs-outbox.ts";

/** A session's id as a file may be named for it: no path, no flag. */
const PLAIN_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/**
 * The variable that opens a carried session's log here all the same,
 * set to that session's id: for one that runs nowhere, as when its
 * carry never reached the machine it was for. It names one session, so
 * a value left in a shell opens no other.
 */
export const OPEN_HERE_ENV = "PI_CARRIED_OPEN_HERE";

/** What asking whether a session left this machine needs. */
export interface AwayAsked {
	/** The folder every quest's scratch lies in. */
	readonly workspaces: string;
	readonly session: string;
	/** This machine, as its carries name their handover. */
	readonly here: string;
	/** The session's log on this machine, where it has one. */
	readonly log?: string;
	/** Now, in epoch milliseconds. */
	readonly now: number;
	/**
	 * When the file at a path was made, in epoch milliseconds, or
	 * nothing where the filesystem doesn't say; the filesystem's own
	 * word where none is given.
	 */
	readonly born?: (path: string) => number | undefined;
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

/**
 * When the file at `path` was made, or nothing where there is none or
 * the filesystem keeps no such time, which it then reads as the epoch.
 */
function madeAt(path: string): number | undefined {
	try {
		const made = lstatSync(path).birthtimeMs;
		return made > 0 ? made : undefined;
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

/**
 * When the done file at `path` was written, where it is believed: one
 * that reads as a handover of `session`, stamped no further ahead of
 * `now` than clocks differ.
 */
function handedAt(
	path: string,
	session: string,
	now: number,
): number | undefined {
	const at = writtenAt(path);
	if (at === undefined || at > now + CLOCKS_DIFFER_MS) return undefined;
	return readHandover(path)?.session === session ? at : undefined;
}

/** The most of an arrival's record read: far past any it writes. */
const RECORD_LIMIT = 1024 * 1024;

/**
 * Whether the arrival record at `path` says the arrival didn't come
 * whole. One that can't be read says nothing against it, so an arrival
 * recorded there counts as one that came.
 */
function saysNotWhole(path: string): boolean {
	try {
		const record: unknown = JSON.parse(readPlain(path, RECORD_LIMIT) ?? "");
		return (record as { whole?: unknown } | null)?.whole === false;
	} catch {
		// No record that can be read.
		return false;
	}
}

/**
 * How much of a log's end is read for its last message, each time
 * more: one entry can be megabytes on its line, as a tool's result
 * that holds an image is, and a log ends on one wherever its run
 * stopped there. Past the last of these it reads as not run since.
 */
const LOG_END_BYTES = [1, 4, 16, 64].map((mebibytes) => mebibytes * 2 ** 20);

/**
 * The last `most` bytes of the file at `path` in whole lines, and
 * whether that is all of it; nothing where it can't be read.
 */
function endOf(
	path: string,
	most: number,
): { lines: string[]; whole: boolean } | undefined {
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
		const lines = (
			from === 0 ? text : text.slice(text.indexOf("\n") + 1)
		).split("\n");
		return { lines, whole: from === 0 };
	} catch {
		// A folder, or a file that went as it was read.
		return undefined;
	} finally {
		closeSync(fd);
	}
}

/** The entry the log line `line` holds, or nothing where it holds none. */
function entryIn(line: string): Record<string, unknown> | undefined {
	let entry: unknown;
	try {
		entry = JSON.parse(line);
	} catch {
		// A line cut short, or no entry.
		return undefined;
	}
	return typeof entry === "object" && entry !== null
		? (entry as Record<string, unknown>)
		: undefined;
}

/**
 * When the log line `line` says a message was written that shows the
 * session ran: nothing for any other entry, nor for a message whose
 * run was aborted, which only an assistant's says.
 */
function messageAt(line: string): number | undefined {
	const { type, timestamp, message } = entryIn(line) ?? {};
	if (type !== "message" || typeof timestamp !== "string") return undefined;
	const said = (message ?? {}) as { stopReason?: unknown };
	if (said.stopReason === "aborted") return undefined;
	const at = Date.parse(timestamp);
	return Number.isNaN(at) ? undefined : at;
}

/**
 * When the log line `line` says an entry of any kind was written, as
 * pi stamps one or as a number of milliseconds: nothing for a line
 * that holds no entry, or one with no time that reads.
 */
function entryAt(line: string): number | undefined {
	const { timestamp } = entryIn(line) ?? {};
	if (typeof timestamp === "number")
		return Number.isFinite(timestamp) ? timestamp : undefined;
	if (typeof timestamp !== "string") return undefined;
	const at = Date.parse(timestamp);
	return Number.isNaN(at) ? undefined : at;
}

/**
 * The time `stamped` reads off the last line of the log at `path` it
 * reads one off, looking in its end: a log is only added to, so that
 * line is its newest of the kind. Nothing where no line there has one.
 */
function lastStamped(
	path: string,
	stamped: (line: string) => number | undefined,
): number | undefined {
	for (const most of LOG_END_BYTES) {
		const end = endOf(path, most);
		if (end === undefined) return undefined;
		for (let i = end.lines.length - 1; i >= 0; i -= 1) {
			const at = stamped(end.lines[i] ?? "");
			if (at !== undefined) return at;
		}
		if (end.whole) return undefined;
	}
	return undefined;
}

/** Whether the log at `path` holds a message later than `left`. */
function ranSince(path: string, left: number): boolean {
	const at = lastStamped(path, messageAt);
	return at !== undefined && at > left;
}

/**
 * Whether the log at `path`, written since `came`, was placed since
 * then and not only added to by a pi here. `made` is when the
 * filesystem says the file was made: an arrival places the log as a
 * new file, while a pi here adds to the one it found, so a log made
 * since `came` is the one placed, whatever a pi added after. Where the
 * filesystem doesn't say, the log's last entry stands in: one stamped
 * since `came` was added here, which also reads a placed log as added
 * to once a pi here has written an entry that is no message.
 */
function placedSince(
	path: string,
	made: number | undefined,
	came: number,
): boolean {
	if (made !== undefined) return made > came;
	const added = lastStamped(path, entryAt);
	return added === undefined || added <= came;
}

/**
 * The newest carry of `session` from this machine, where it hasn't come
 * back since; nothing for one never carried from here, one that came
 * back or has run here since, or an id no file could be named for.
 */
export function carriedAway(asked: AwayAsked): Away | undefined {
	const { workspaces, session, here, now } = asked;
	if (!PLAIN_ID.test(session)) return undefined;
	const every = namesIn(workspaces);
	const carries = every.flatMap((quest) => {
		const at = handedAt(
			doneFileOf(handoverOf(workspaces, quest, here), session),
			session,
			now,
		);
		return at === undefined ? [] : [{ quest, at }];
	});
	if (carries.length === 0) return undefined;
	const left = Math.max(...carries.map((carry) => carry.at));
	if (asked.log !== undefined && ranSince(asked.log, left)) return undefined;
	const { log } = asked;
	const placed = log === undefined ? undefined : writtenAt(log);
	const made = log === undefined ? undefined : (asked.born ?? madeAt)(log);
	const back = every.some((quest) => {
		const scratch = join(workspaces, quest);
		const record = arrivalRecordOf(scratch, session);
		const arrived = writtenAt(record);
		if (arrived !== undefined && arrived >= left && !saysNotWhole(record))
			return true;
		if (log === undefined || placed === undefined) return false;
		return namesIn(join(scratch, HANDOVER)).some((machine) => {
			if (sameMachine(machine, here)) return false;
			const came = handedAt(
				doneFileOf(handoverOf(workspaces, quest, machine), session),
				session,
				now,
			);
			return (
				came !== undefined &&
				came > left &&
				placed > came &&
				placedSince(log, made, came)
			);
		});
	});
	return back
		? undefined
		: { at: left, quests: carries.map((carry) => carry.quest) };
}

/** What asking whether a start on a session is turned away needs. */
export interface StartAsked extends AwayAsked {
	/** The starting pi's environment. */
	readonly env: NodeJS.ProcessEnv;
}

/**
 * The carry a start on `asked.session` is turned away for: its newest
 * from this machine, not come back from. Nothing for a session with no
 * log here, which has nothing to run beside its copy, or for one the
 * person's variable names. It reads file times alone, so whichever
 * extension starts first answers as the one that turns it away will.
 */
export function startTurnedAway(asked: StartAsked): Away | undefined {
	if (asked.log === undefined) return undefined;
	if (asked.env[OPEN_HERE_ENV] === asked.session) return undefined;
	return carriedAway(asked);
}

/** What asking where a session that left went needs. */
export interface WhereAsked extends AwayAsked {
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly rows: readonly NodeSession[] | undefined;
}

/** Where a session carried from this machine stands. */
export type Where =
	/**
	 * It is on the machine `to`: a row says it `runs` there, the machine
	 * said it `arrived` whole, or said its arrival is under way.
	 */
	| {
			readonly kind: "there";
			readonly to: string;
			readonly seen: "runs" | "arrived" | "arriving";
	  }
	/** A row lists it on `to`, and nothing says it runs there. */
	| { readonly kind: "listed"; readonly to: string }
	/** Its arrival on `to` said it didn't come whole. */
	| { readonly kind: "unstarted"; readonly to: string; readonly why: string }
	/** No machine says it holds it. */
	| { readonly kind: "unknown" };

/** The states of a node's row that say its session runs. */
const RUNS: ReadonlySet<NodeSession["state"]> = new Set(["busy", "idle"]);

/**
 * Where the session that left by `away` went. First the machine whose
 * row in the node says how to join it and that it runs, where that is
 * another than this one and a window could join it there; then the
 * worker that said home its arrival since came whole; then one that
 * said it is under way, no longer ago than an arrival may take; then a
 * machine any other row lists it on; then a worker that said its
 * arrival didn't come whole; else unknown.
 */
export function whereItWent(away: Away, asked: WhereAsked): Where {
	const { workspaces, session, here, now, rows } = asked;
	const elsewhere = (rows ?? []).flatMap((row) =>
		row.id === session &&
		joinableMachine(row.machine) &&
		!sameMachine(row.machine, here)
			? [
					{
						to: row.machine,
						runs: (row.attach?.length ?? 0) > 0 && RUNS.has(row.state),
					},
				]
			: [],
	);
	const running = elsewhere.find((row) => row.runs);
	if (running !== undefined)
		return { kind: "there", to: running.to, seen: "runs" };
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
		if (said?.whole) return { kind: "there", to, seen: "arrived" };
		if (said !== undefined) {
			unstarted ??= { kind: "unstarted", to, why: said.why };
			continue;
		}
		const since = arrivalUnderWay(word);
		if (since !== undefined && now - since <= ARRIVAL_WAIT_MS) {
			arriving ??= { kind: "there", to, seen: "arriving" };
		}
	}
	if (arriving !== undefined) return arriving;
	const [listed] = elsewhere;
	if (listed !== undefined) return { kind: "listed", to: listed.to };
	return unstarted ?? { kind: "unknown" };
}
