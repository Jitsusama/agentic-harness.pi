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
 * A done file whose carry then failed before anything started on the
 * other machine is no leaving: its node says so in a word beside it
 * that names that very done file (carry-failed.ts), and the session is
 * judged by its other carries. The word says nothing started there, so
 * it isn't believed where a machine said home since that done file
 * that the session's arrival is under way, or came whole
 * (arrival-home.ts): the same done file pushed again and gone through,
 * or a word that is wrong. An arrival that didn't come whole started
 * no pi, so its word home unsays nothing.
 * The start that is let in sets that done file aside
 * (set-aside.ts's dropFailedCarries), since a later carry of the quest would
 * push it again as it stands and start a second copy. Set aside, it is
 * still what the word answers, for a window that looks after that
 * start, and still what a machine's later word home is weighed
 * against: removed, a word that was wrong let every later start in
 * beside the copy that had started there. Such a carry is weighed
 * whatever the session took here once let in, which would otherwise
 * read as its having run here since; and beside a later carry of the
 * same quest, whose done file stands where its own did. Only the
 * person's variable opens the session here then, and that start sets
 * the carry aside for good (set-aside.ts's dropWrongCarries), so he is
 * asked once.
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
 * made since that done file. Where the machine doesn't say when a
 * file was made (made-at.ts), the log is read instead: one whose
 * last entry is stamped since the done file was added to by a pi
 * here. The files are this machine's own, so their times are compared
 * as they stand; an entry's stamp is the clock's of whichever machine
 * wrote it. It counts as back too where its log here holds a message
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

import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import type { NodeSession } from "../../mesh/node.ts";
import { joinableMachine } from "../session/carried-note.ts";
import {
	arrivalSaidHome,
	arrivalUnderWay,
	CLOCKS_DIFFER_MS,
	startedSince,
} from "./arrival-home.ts";
import { arrivalRecordOf, RECORD_LIMIT } from "./arrival-record.ts";
import { namesAFile } from "./beside-record.ts";
import { sameMachine } from "./carried-join.ts";
import {
	carryFailedFileOf,
	carryFailedWeighed,
	carryFailedWordOf,
	type Doubt,
	type FailedStep,
	type FailedWord,
	failedSaidIn,
} from "./carry-failed.ts";
import { followedFor } from "./crossing.ts";
import { doneFileOf, HANDOVER, handoverOf, readHandover } from "./handover.ts";
import { bornAt } from "./made-at.ts";
import { namesIn, writtenAt } from "./record-reads.ts";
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
	/**
	 * The names in `workspaces`, where its asker listed it already:
	 * what is asked goes by them, and lists it no more. None reads as
	 * never carried, so they come from a reader that fails where the
	 * folder can't be listed, never from one that then answers none.
	 */
	readonly listed?: readonly string[];
	/**
	 * Set by an asker for whom no carry means something lost: a done
	 * file from here, the word that its carry failed, a word home of
	 * it, or an arrival's record asked whether it came whole, that is
	 * there and can't be read then fails the asking, where it otherwise
	 * reads as no carry or as one come back (record-reads.ts). The
	 * other reads go as they do.
	 */
	readonly sure?: boolean;
}

/** A session's newest carry from this machine, not come back from. */
export interface Away {
	/** When its done file was written, in epoch milliseconds. */
	readonly at: number;
	/**
	 * When the done file itself says it was written, where that is
	 * earlier, as one put back by copy is written anew: what a machine's
	 * word home is weighed against.
	 */
	readonly made?: number;
	/** Each quest a carry of it from this machine was for, in order. */
	readonly quests: readonly string[];
	/**
	 * Set where its node said that carry failed before anything started,
	 * and a machine said home since that a pi started there: the word
	 * was wrong, and nothing the session took here on its say counts.
	 */
	readonly wrong?: true;
	/**
	 * Why a word that it failed, lying beside its done file, isn't
	 * believed, in this harness's words and none of the word's
	 * (carry-failed.ts): a start turned away says it, so whoever finds
	 * that file knows why it didn't count.
	 */
	readonly doubted?: Doubt;
	/**
	 * Where a file lies under the name a node keeps what a failed
	 * pi-carry said by (carry-failed.ts), set only beside a word that
	 * this carry failed, doubted or proved wrong: the file is whichever
	 * carry of its quest failed last, so beside a carry nothing says
	 * failed it would send a person to another's. For the same reason
	 * it is left out beside a word doubted as answering another done
	 * file, which is an earlier carry's word and so an earlier carry's
	 * file. A path alone.
	 */
	readonly failedSaid?: string;
}

/** The doubt of a word that is an earlier carry's, by its own stamp. */
const OF_ANOTHER_DONE: Doubt = "it answers another done file than this one";

/**
 * The done file at `path`, where it is believed: one that reads as a
 * handover of `session`, stamped no further ahead of `now` than clocks
 * differ. Answers when the file was written and the stamp it holds of
 * that, which only a harness that writes one left. One that is there
 * and can't be looked at or read throws for an asker that is `sure`.
 */
export function handed(
	path: string,
	session: string,
	now: number,
	sure = false,
): { at: number; stamp: unknown } | undefined {
	const at = writtenAt(path, sure);
	if (at === undefined || at > now + CLOCKS_DIFFER_MS) return undefined;
	const handover = readHandover(path, sure);
	return handover?.session === session ? { at, stamp: handover.at } : undefined;
}

/**
 * When the carry was made whose done file, written at `at`, holds
 * `stamp`: the earlier, since a done file put back by copy is written
 * anew, and a word home said before that would read as an earlier's.
 */
function madeAt(at: number, stamp: unknown): number {
	const stamped = typeof stamp === "string" ? Date.parse(stamp) : Number.NaN;
	return stamped < at ? stamped : at;
}

/**
 * Whether the arrival record at `path` says the arrival didn't come
 * whole. One that can't be read says nothing against it, so an arrival
 * recorded there counts as one that came; for an asker that is `sure`
 * it throws, since that has the session's ending count.
 */
function saysNotWhole(path: string, sure = false): boolean {
	const reading = readPlainSaying(path, RECORD_LIMIT);
	if (reading.kind === "unread" && sure) {
		throw new Error(`${path} can't be read: ${reading.code}`);
	}
	if (reading.kind !== "plain") return false;
	try {
		const record: unknown = JSON.parse(reading.text);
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
export function ranSince(path: string, left: number): boolean {
	const at = lastStamped(path, messageAt);
	return at !== undefined && at > left;
}

/**
 * Whether the log at `path`, written since `came`, was placed since
 * then and not only added to by a pi here. `born` is when the
 * filesystem says the file was made: an arrival places the log as a
 * new file, while a pi here adds to the one it found, so a log made
 * since `came` is the one placed, whatever a pi added after. Where the
 * filesystem doesn't say, the log's last entry stands in: one stamped
 * since `came` was added here, which also reads a placed log as added
 * to once a pi here has written an entry that is no message.
 */
function placedSince(
	path: string,
	born: number | undefined,
	came: number,
): boolean {
	if (born !== undefined) return born > came;
	const added = lastStamped(path, entryAt);
	return added === undefined || added <= came;
}

/**
 * What a failed carry's done file is named once a start that was let
 * in set it aside: no name a share, an arrival or a carry reads as a
 * done file.
 */
export const DROPPED = ".carry-dropped.json";

/**
 * What the file of a carry whose word was wrong is named once the
 * person's variable opened the session here: a name nothing reads.
 */
export const OPENED = ".carry-opened.json";

/** One carry of a session from this machine, by the done file it wrote. */
export interface Carry {
	readonly quest: string;
	/** Its done file, or where that was set aside. */
	readonly file: string;
	/** Set where a start that was let in set its done file aside. */
	readonly aside?: true;
	/** When its done file was written, in epoch milliseconds. */
	readonly at: number;
	/** The stamp its done file holds of when it was written, where it holds one. */
	readonly stamp: unknown;
	/** The step its node says it failed at, before anything started. */
	readonly failed: FailedStep | undefined;
	/** When its node said so, in epoch milliseconds, where its word says. */
	readonly said?: number;
	/**
	 * Its node said it failed before anything started, and a machine
	 * said home since that a pi started there: the word was wrong, and
	 * so is whatever the session took here on its say.
	 */
	readonly wrong?: true;
	/** Why a word beside its standing done file isn't believed, where one lies there. */
	readonly doubted?: Doubt;
	/** Where a file named as a failed pi-carry's lies, beside a word doubted or wrong. */
	readonly failedSaid?: string;
}

/**
 * Every carry of `asked.session` from this machine that left a done
 * file here that is believed, for each quest in `every`; none for an
 * id no file could be named for. A quest's handover may hold two: the
 * done file that stands, and one a start that was let in set aside.
 * The one set aside is a carry for as long as something still answers
 * it: a machine's word home since that a pi started there, which says
 * it went after all, whatever carry of the quest came after it; or
 * the word that it failed. Set aside with neither, it is a carry long
 * over.
 */
function carriesOf(asked: AwayAsked, every: readonly string[]): Carry[] {
	const { workspaces, session, here, now } = asked;
	if (!PLAIN_ID.test(session)) return [];
	return every.flatMap((quest): Carry[] => {
		const handover = handoverOf(workspaces, quest, here);
		const scratch = join(workspaces, quest);
		const carries: Carry[] = [];
		const file = doneFileOf(handover, session);
		const standing = handed(file, session, now, asked.sure);
		if (standing !== undefined) {
			const { at, stamp } = standing;
			// The word says nothing started; a machine that said home since
			// that a pi did start there says otherwise.
			const made = madeAt(at, stamp);
			const started = startedSince(scratch, session, made, asked.sure);
			// Read once: what is believed and what is doubted are one look.
			const weighed = carryFailedWeighed(handover, session, stamp, asked.sure);
			const word =
				weighed !== undefined && "word" in weighed ? weighed.word : undefined;
			const doubted =
				weighed !== undefined && "doubted" in weighed
					? weighed.doubted
					: undefined;
			const wrong = started && word !== undefined;
			const failedSaid =
				(doubted !== undefined && doubted !== OF_ANOTHER_DONE) || wrong
					? failedSaidIn(handover)
					: undefined;
			carries.push({
				quest,
				file,
				at,
				stamp,
				failed: started ? undefined : word?.step,
				...saidOf(word),
				...(wrong ? { wrong: true as const } : {}),
				...(doubted === undefined ? {} : { doubted }),
				...(failedSaid === undefined ? {} : { failedSaid }),
			});
		}
		const dropped = join(handover, `${session}${DROPPED}`);
		const aside = handed(dropped, session, now, asked.sure);
		if (aside === undefined) return carries;
		const { at, stamp } = aside;
		// Only a carry with a word was ever set aside, so a pi started
		// since reads as that word having been wrong. The word home may
		// answer a later carry of the quest instead, whose own done file
		// is then the newer and the one weighed.
		if (startedSince(scratch, session, madeAt(at, stamp), asked.sure)) {
			// Proved wrong as one standing is, so its file is named the same.
			const failedSaid = failedSaidIn(handover);
			carries.push({
				quest,
				file: dropped,
				at,
				stamp,
				failed: undefined,
				aside: true,
				wrong: true,
				...(failedSaid === undefined ? {} : { failedSaid }),
			});
			return carries;
		}
		const word = carryFailedWordOf(handover, session, stamp, asked.sure);
		if (word !== undefined) {
			carries.push({
				quest,
				file: dropped,
				at,
				stamp,
				failed: word.step,
				...saidOf(word),
				aside: true,
			});
		}
		return carries;
	});
}

/** Every carry of `asked.session` from this machine, in each quest's scratch ({@link carriesOf}). */
export function carriesHere(asked: AwayAsked): Carry[] {
	return carriesOf(asked, asked.listed ?? namesIn(asked.workspaces));
}

/** When `word` was said, as a field to spread, where it says. */
function saidOf(word: { readonly said?: number } | undefined): {
	readonly said?: number;
} {
	return word?.said === undefined ? {} : { said: word.said };
}

/**
 * The step the newest carry of `asked.session` from this machine failed
 * at, as its node's word says, before anything started on the machine
 * it was for; nothing where it wasn't carried from here or its node
 * said no such thing of that carry. It asks of that one carry alone,
 * for the window that waits on it; whether a start here is let in is
 * {@link carriedAway}'s to say, which judges it by its other carries
 * too.
 */
export function carryFailedHere(asked: AwayAsked): FailedStep | undefined {
	return failedCarryHere(asked)?.step;
}

/**
 * What {@link carryFailedHere} answers, with when its node said so
 * where the word holds that: a window that finds the word long after
 * promises nothing its node no longer does. It is asked at each look
 * of a window that waits and of an open session's mark, so no done
 * file is read where no word lies beside one: a handover takes files
 * from fenced commands, and a done file may be as large as a share
 * takes. Any plain file under the word's name opens that read, so a
 * fenced command that writes one has each look pay it: time alone.
 */
export function failedCarryHere(asked: AwayAsked): FailedWord | undefined {
	const newest = newestFailed(asked);
	if (newest?.failed === undefined) return undefined;
	return { step: newest.failed, ...saidOf(newest) };
}

/**
 * The newest carry of `asked.session` from this machine, where its
 * node's word says it failed; nothing where no word lies beside a
 * done file of it, which is asked before any done file is read.
 */
function newestFailed(asked: AwayAsked): Carry | undefined {
	const { workspaces, session, here } = asked;
	const every = asked.listed ?? namesIn(workspaces);
	const word = (quest: string) =>
		carryFailedFileOf(handoverOf(workspaces, quest, here), session);
	const worded =
		PLAIN_ID.test(session) &&
		every.some((quest) => writtenAt(word(quest)) !== undefined);
	if (!worded) return undefined;
	const carries = carriesOf(asked, every);
	const newest = carries.reduce<Carry | undefined>(
		(last, carry) => (last === undefined || carry.at > last.at ? carry : last),
		undefined,
	);
	return newest?.failed === undefined ? undefined : newest;
}

/**
 * The newest carry of `session` from this machine, where it hasn't come
 * back since; nothing for one never carried from here, one that came
 * back or has run here since, or an id no file could be named for. A
 * carry its node says failed before anything started is none. Its
 * carries are `known` where the asker walked them already.
 */
export function carriedAway(
	asked: AwayAsked,
	known?: readonly Carry[],
): Away | undefined {
	const { workspaces, session, here, now } = asked;
	const every = asked.listed ?? namesIn(workspaces);
	const carries = (known ?? carriesOf(asked, every)).filter(
		(carry) => carry.failed === undefined,
	);
	if (carries.length === 0) return undefined;
	const left = Math.max(...carries.map((carry) => carry.at));
	// What a session took once let in on a word that was wrong doesn't
	// say it lives here: a machine said that carry reached it.
	const wrong = carries.some((carry) => carry.wrong && carry.at === left);
	if (!wrong && asked.log !== undefined && ranSince(asked.log, left)) {
		return undefined;
	}
	const { log } = asked;
	const written = log === undefined ? undefined : writtenAt(log);
	const born = log === undefined ? undefined : (asked.born ?? bornAt)(log);
	const back = every.some((quest) => {
		const scratch = join(workspaces, quest);
		const record = arrivalRecordOf(scratch, session);
		const arrived = writtenAt(record);
		const returned = arrived !== undefined && arrived >= left;
		if (returned && !saysNotWhole(record, asked.sure)) return true;
		if (log === undefined || written === undefined) return false;
		return namesIn(join(scratch, HANDOVER)).some((machine) => {
			if (sameMachine(machine, here)) return false;
			const came = handed(
				doneFileOf(handoverOf(workspaces, quest, machine), session),
				session,
				now,
			)?.at;
			return (
				came !== undefined &&
				came > left &&
				written > came &&
				placedSince(log, born, came)
			);
		});
	});
	if (back) return undefined;
	const made = Math.min(
		...carries
			.filter((carry) => carry.at === left)
			.map((carry) => madeAt(carry.at, carry.stamp)),
	);
	const newest = carries.filter((carry) => carry.at === left);
	const doubted = newest.find((carry) => carry.doubted !== undefined)?.doubted;
	const failedSaid = newest.find(
		(carry) => carry.failedSaid !== undefined,
	)?.failedSaid;
	// A quest may hold two carries of it, one standing and one set aside.
	return {
		at: left,
		...(made < left ? { made } : {}),
		quests: [...new Set(carries.map((carry) => carry.quest))],
		...(wrong ? { wrong: true as const } : {}),
		...(doubted === undefined ? {} : { doubted }),
		...(failedSaid === undefined ? {} : { failedSaid }),
	};
}

/**
 * The step the newest carry of `asked.session` from this machine failed
 * at, where nothing else says the session is away either: it never
 * left, so one still open here, turned away by that carry, takes what
 * it is given again. Nothing where that carry didn't fail, or a carry
 * before it is not come back from. It reads no done file where no
 * word lies beside one ({@link failedCarryHere}).
 *
 * A session still open here asks of the carry it made itself, by the
 * stamp `own` its done file held as it was written: a later carry of
 * the session, made by another pi once it ran here again, writes its
 * done file under the same name, and its failing says nothing of the
 * one this window made, which went.
 */
export function neverLeft(
	asked: AwayAsked,
	own?: { readonly stamp: unknown },
): FailedStep | undefined {
	const newest = newestFailed(asked);
	if (newest?.failed === undefined) return undefined;
	if (own !== undefined && !sameStamp(newest.stamp, own.stamp)) {
		return undefined;
	}
	return carriedAway(asked) === undefined ? newest.failed : undefined;
}

/**
 * Whether two done files' stamps are one carry's: letter for letter,
 * or neither a string, which no harness writes and no two reads of
 * one file answer alike, so that told apart, a file stamped so could
 * never be set aside.
 */
export function sameStamp(one: unknown, other: unknown): boolean {
	return (
		one === other || (typeof one !== "string" && typeof other !== "string")
	);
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
	// The carry is named, since one whose done file a start set aside
	// stands under no name a word home is otherwise weighed against.
	const carry = { at: away.made ?? away.at, quests: away.quests };
	for (const to of [...workers].sort()) {
		const word = { workspaces, session, to, here, now, carry };
		const said = arrivalSaidHome(word);
		if (said?.whole) return { kind: "there", to, seen: "arrived" };
		if (said !== undefined) {
			unstarted ??= { kind: "unstarted", to, why: said.why };
			continue;
		}
		const since = arrivalUnderWay(word);
		if (
			since !== undefined &&
			now - since <= followedFor(workspaces, here, session, away.quests)
		) {
			arriving ??= { kind: "there", to, seen: "arriving" };
		}
	}
	if (arriving !== undefined) return arriving;
	const [listed] = elsewhere;
	if (listed !== undefined) return { kind: "listed", to: listed.to };
	return unstarted ?? { kind: "unknown" };
}
