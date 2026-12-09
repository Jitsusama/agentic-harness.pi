/**
 * Putting aside the older logs of a session once the copy a carry
 * brought is placed here ([`arrive.ts`](arrive.ts)).
 *
 * A session whose folder lies in no tree it brought arrives in its
 * quest's scratch, so its log is placed for that folder, and the log it
 * left in the folder it ran in stays where it was. pi opens an id's log
 * in the folder it runs in before any other, so `pi --session <id>`
 * typed where the session always ran opened the old one and said
 * nothing, and a turn taken there went to a copy no carry takes. So
 * once the newer copy is placed, each other log of that session in pi's
 * store is renamed beside itself under a name pi doesn't list. Nothing
 * is removed: what a start here added to one since is still there to
 * read, and renaming it back undoes this.
 *
 * A log is this session's where pi would open it as such: a plain file
 * whose header names the id. Only those named as pi names a log,
 * `<time>_<id>.jsonl`, are opened to read their header, so a store of
 * thousands costs a listing and not a read of each, and a short id
 * takes in no other session's. In the placed log's own folder every
 * log is read, whatever its name: an arrival places a log under the
 * name its done file gives, and pi there reads each one's header.
 *
 * A log is told from the one placed by the file it is, read again at
 * each, so one placed again meanwhile is still the one that came.
 * Where the placed log can't be found, none is put aside, since none
 * can then be told from it. One that is gone by the time it would be
 * renamed, as where another arrival of the same carry renamed it, is
 * neither put aside nor kept: nothing is there to open. One that
 * can't be looked at again is kept, since it may still stand.
 *
 * A log may hold what the copy that came never had, as where the
 * person opened it here while the session was away: put aside, those
 * turns were in no listing and nothing said where. So each is held
 * against the log that came. A log is only added to, and placing one
 * rewrites its header alone, so the one that came begins with all an
 * older one holds unless that one took more here. One that holds a
 * message past what the two share is left and said, for the session
 * to tell the person, and so is one that couldn't be held against
 * it. Entries of other kinds count for nothing, as they do to a start
 * (went.ts): a pi that closes writes some once its copy is cut, and a
 * start that is turned away writes one, none of them a turn. No time
 * is asked, of the log or of a message, so one with no time on it
 * counts as any other. When the session left is a done file's word, which a
 * fenced command can write, and the copy is cut before that file is.
 * It costs a read of each older log, once for one renamed, and a
 * second log of the session until one left is renamed, which the
 * word says.
 *
 * The log the one that came is placed over is asked the same before it
 * is written (`keptBefore`): a session that comes back to the folder
 * it ran in is placed under the name its log there has, and what that
 * log took here meanwhile would otherwise be gone, not renamed. Where
 * it holds a message the log that came doesn't, or the two can't be
 * held against each other, it is first given a second name, as the
 * others are renamed to, and said apart, as the one log here that
 * was written over: the log that came then takes its first name in
 * one step, so no start in between finds the folder without a log.
 * What it holds of other kinds past what they share is written over
 * with it. One that names another session is never written over: a
 * done file is a fenced command's to write, and one naming its log
 * after another session's would have that session's log replaced.
 *
 * Nothing reads what an arrival writes once its hold ends, so the
 * session that arrived is told of each log left (`tellLeft`), by a
 * steer of its own from the machine's pi-carry: it is the one reader
 * that can put one right, or say so to the person. It is told nothing
 * where a copy of it on this machine answers its address, or may: the
 * steer would go to that copy, and wake a kept one on the log left.
 * Nor is it told of them by an arrival that didn't end whole, which
 * starts no pi here: a later one asks again, and may put aside what
 * this one left. What was left is then in the arrival's record and
 * its own lines. The log kept before the one that came was written
 * is told all the same, since no later arrival finds it again: the
 * steer waits in the session's inbox until it is started here. Where
 * that steer is withheld too, the word of the log is carried on in
 * the arrival's record, from each arrival to the next, until one
 * gives it (arrival-record.ts).
 *
 * A folder of the store that is there and can't be listed may hold
 * the log pi opens first, as may one that lists its names and lets
 * none be looked at, and a file named as the session's log that can't
 * be read may be one. Each is said, and why, apart from the logs left:
 * none is known to be a log, and what puts a log right, renaming it,
 * puts none of them right.
 *
 * What it leaves as it found it: a start that names an older log by its
 * path finds no file there, and pi then starts an empty session under
 * that path; a log put aside is in no listing, so whatever backs logs
 * up or removes old ones by their name passes it by, and each is a
 * whole copy nothing here ever removes; and a log of the session under
 * another name than pi gives one, in another folder than the placed
 * one's, or reached through a link, is passed by and not said.
 */

import {
	closeSync,
	fstatSync,
	linkSync,
	lstatSync,
	openSync,
	readdirSync,
	readSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { errnoOf, isGone } from "../files/errno.ts";
import { headerId } from "../quest/reopening/carried.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";

/** What a session file pi lists is named with. */
const SESSION_LOG = ".jsonl";

/**
 * What a log kept first is named with, between its own name and the
 * time: a name no log that was only put aside takes, so a record that
 * names logs kept first (arrival-record.ts) can be held to that kind.
 * A fenced command writes that record and no name in pi's store.
 */
export const KEPT_FIRST_AS = ".kept-";

/** What became of a session's older logs. */
export interface OlderLogs {
	/** Each put aside, by the name it has now. */
	readonly aside: readonly string[];
	/** Each that couldn't be, and why: `pi --session` in its folder still opens it. */
	readonly kept: readonly string[];
	/**
	 * Each place in the store that couldn't be looked at, and why: a
	 * folder that may hold an older log, or a file that may be one.
	 */
	readonly unseen: readonly string[];
}

/** How the older logs are put aside. */
export interface PuttingAside {
	/** Renames one; a test says otherwise. */
	readonly move?: (from: string, to: string) => void;
	/**
	 * Why none may be renamed, where that is so: each is then left where
	 * it is and said with this why.
	 */
	readonly held?: string;
	/** How much of two logs is held to compare them, at a time; a test names less. */
	readonly compared?: number;
	/** The most of one line that is held to read it; a test names less. */
	readonly longest?: number;
}

/** Why a log is left that holds a message the one that came lacks. */
export const HOLDS_MORE =
	"it holds a message the log that came doesn't, as one taken here while this session was away is, so it is left where the person can read it";

/** Why a log is left that couldn't be held against the one that came. */
export const NOT_COMPARED =
	"whether it holds a message the log that came doesn't couldn't be read, so it is left where it can be read";

/**
 * Puts aside every log of the session `id` in pi's store `sessions` but
 * the one at `placed`, each renamed beside itself with the time `now`
 * after its name, and answers what became of each. One that can't be
 * renamed is left and said; the rest are put aside all the same. The
 * placed log is known by the file it is, under whatever name or
 * spelling of its path it is found. It throws nothing: each log's
 * fault is caught and said with that log.
 */
export function olderLogsAside(
	id: string,
	placed: string,
	sessions: string,
	now: number,
	{ move = renameSync, held, compared, longest }: PuttingAside = {},
): OlderLogs {
	const aside: string[] = [];
	const kept: string[] = [];
	const { found, unseen } = logsOf(id, sessions, dirname(placed));
	for (const older of found) {
		const came = fileAt(placed);
		if (came === undefined) {
			kept.push(
				`${older}: the log that came isn't to be found at ${placed}, so none can be told from it`,
			);
			continue;
		}
		// By its name first: two looks at one path can differ where the
		// placed log is written again between them.
		if (older === placed || fileAt(older) === came) continue;
		const why = held ?? leftFor(older, placed, compared, longest);
		if (why !== undefined) {
			// Gone as it was read, as where another arrival of the same
			// carry renamed it: nothing is left there to open.
			if (why === NOT_COMPARED && goneFrom(older)) continue;
			kept.push(`${older}: ${why}`);
			continue;
		}
		try {
			const to = freeName(`${older}.aside-${stampOf(now)}`);
			move(older, to);
			aside.push(to);
		} catch (error) {
			// Gone since it was listed: nothing is left there to open.
			if (goneFrom(older)) continue;
			kept.push(`${older}: ${messageOf(error)}`);
		}
	}
	return { aside, kept, unseen: unseen.map(({ at, why }) => `${at}: ${why}`) };
}

/**
 * Why the log at `older` is left for what it holds, or nothing where
 * it holds no message the log at `placed` lacks. Short of knowing,
 * it is left: what it may hold is in no other copy.
 */
function leftFor(
	older: string,
	placed: string,
	compared: number | undefined,
	longest: number | undefined,
): string | undefined {
	const more = beyond(placed, older, compared, longest);
	if (more === undefined) return NOT_COMPARED;
	return more === "a message" ? HOLDS_MORE : undefined;
}

/** How a log is kept before it is written over; a test says otherwise. */
export interface KeepingBefore {
	/** How much of the two logs is held to compare them, at a time. */
	readonly compared?: number;
	/** The most of one line that is held to read it. */
	readonly longest?: number;
	/** Names the file at `from` a second time, as `to`, as a hard link does. */
	readonly name?: (from: string, to: string) => void;
	/**
	 * The session the arrival was asked for. A log that stands is
	 * written over only for it: a done file and the log beside it are
	 * both a quest's commands' to write, so one naming another session
	 * would otherwise have that session's log replaced on its word.
	 */
	readonly asked?: string;
}

/**
 * Keeps the log that stands at `path`, where the log at `coming` is
 * about to be placed over it, under a second name beside itself, with
 * {@link KEPT_FIRST_AS} and the time `now` after its name, and answers
 * that name; nothing where
 * no plain file stands there, or where it holds no message `coming`
 * lacks, so that writing over it loses no turn. One that can't be
 * held against `coming` is kept too: what it may hold is in no other
 * copy.
 *
 * It keeps its first name as well, until the log that comes is
 * renamed over it in one step: a start in its folder meanwhile opens
 * it, never an empty session, and an arrival killed between the two
 * leaves it as it was, with one name more. Only on a disk that names
 * no file twice is it renamed, and then has no first name until the
 * copy is written; there, two arrivals in one millisecond may give
 * it one name, the second writing over the first.
 *
 * It throws where the log that stands there names another session
 * than the one that comes, as where a done file names its log after
 * another's, and where the one that comes names another session than
 * the arrival was `asked` for, as where a done file was written to
 * name one: nothing is then written over the log that stands, which
 * is what each refusal is for. And it throws where the rename does.
 */
export function keptBefore(
	path: string,
	coming: string,
	now: number,
	{ compared, longest, name = linkSync, asked }: KeepingBefore = {},
): string | undefined {
	if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return undefined;
	const comes = headerId(coming);
	if (asked !== undefined && comes !== asked) {
		throw new Error(
			`the log that came names another session than ${asked}, the one asked to arrive, so the log that stands at ${path} isn't written over on its word`,
		);
	}
	const stands = headerId(path);
	if (stands !== undefined && stands !== comes) {
		throw new Error(
			`the log that stands at ${path} is another session's, so the one that came isn't written over it`,
		);
	}
	const more = beyond(coming, path, compared, longest);
	if (more === "nothing" || more === "entries") return undefined;
	for (;;) {
		const to = freeName(`${path}${KEPT_FIRST_AS}${stampOf(now)}`);
		try {
			name(path, to);
			return to;
		} catch (error) {
			// Another arrival took that name since the look: the next free
			// one is tried, and nothing of its is written over.
			if (errnoOf(error) === "EEXIST") continue;
			// A disk that names no file twice: it goes by the one name.
			renameSync(path, to);
			return to;
		}
	}
}

/**
 * Leaves the log {@link keptBefore} kept as `aside` as it was found,
 * where the log that came couldn't be placed after all: its second
 * name is taken away where it still has its first, `path`, and where
 * it was renamed it is given that name back. Answers nothing where it
 * stands under `path` alone again, or where it lies and why where it
 * doesn't: a file that took the name meanwhile keeps it.
 */
export function putBackBefore(
	aside: string,
	path: string,
): { readonly at: string; readonly why: string } | undefined {
	try {
		const kept = plainAt(aside);
		if (standsAt(path)) {
			if (kept === undefined || plainAt(path) !== kept) {
				return { at: aside, why: "another file has its name by now" };
			}
			rmSync(aside);
			return undefined;
		}
		renameSync(aside, path);
		return undefined;
	} catch (error) {
		return { at: aside, why: messageOf(error) };
	}
}

/** How much of two logs is held to compare them, at a time. */
const COMPARED_AT_ONCE = 2 ** 20;

/** What a log holds past what it shares with the one that came. */
type Beyond = "nothing" | "entries" | "a message";

/**
 * What the log at `older` holds, past its header, beyond what the log
 * at `came` begins with past its own: a log is only added to, and
 * placing one rewrites its header alone, so where `came` begins with
 * all of it, `older` holds nothing `came` lacks. Where it doesn't,
 * the lines of `older` from the first the two differ on are read for
 * a message, the one kind of entry that says the session ran
 * (went.ts). Nothing where either can't be read, or has no whole
 * header: the two were then never held against each other.
 */
function beyond(
	came: string,
	older: string,
	chunk = COMPARED_AT_ONCE,
	longest?: number,
): Beyond | undefined {
	const open: number[] = [];
	try {
		const [its, their] = [older, came].map((path) => {
			const fd = openSync(path, "r");
			open.push(fd);
			return { fd, at: pastHeader(fd), size: fstatSync(fd).size };
		});
		if (its?.at === undefined || their?.at === undefined) return undefined;
		const shared = Math.min(its.size - its.at, their.size - their.at);
		// Where the line the two first differ on begins, in the older log.
		let line = its.at;
		let differ = its.size - its.at > shared;
		const one = Buffer.alloc(chunk);
		const other = Buffer.alloc(chunk);
		for (let done = 0; done < shared; ) {
			const most = Math.min(shared - done, chunk);
			const read = readSync(its.fd, one, 0, most, its.at + done);
			// Shorter than it was a moment ago: no longer the log looked at.
			if (read === 0) return undefined;
			if (!filled(their.fd, other, read, their.at + done)) return undefined;
			const mine = one.subarray(0, read);
			const same = sameUntil(mine, other.subarray(0, read));
			const ended = mine.subarray(0, same).lastIndexOf(0x0a);
			if (ended !== -1) line = its.at + done + ended + 1;
			if (same < read) {
				differ = true;
				break;
			}
			done += read;
		}
		if (!differ) return "nothing";
		const message = messageFrom(its.fd, line, its.size, chunk, longest);
		if (message === undefined) return undefined;
		return message ? "a message" : "entries";
	} catch {
		// One that can't be read isn't known to hold nothing more.
		return undefined;
	} finally {
		for (const fd of open) closeSync(fd);
	}
}

/** How many bytes `one` and `other`, of one length, begin alike with. */
function sameUntil(one: Buffer, other: Buffer): number {
	if (one.equals(other)) return one.length;
	let same = 0;
	while (one[same] === other[same]) same += 1;
	return same;
}

/**
 * The most of one line that is held to read it: far past any entry pi
 * writes, a tool's whole output among them. A log's lines are a
 * fenced command's to write where it lies in a folder one can reach,
 * and a line is held whole to be read.
 */
const MOST_OF_A_LINE = 64 * 2 ** 20;

/**
 * Whether the log line `line` is a message that shows the session
 * ran, as a start reads one (went.ts), but for its time, which
 * nothing here asks: any entry of that kind but one whose run was
 * aborted, which only an assistant's says.
 */
function isMessage(line: string): boolean {
	let entry: unknown;
	try {
		entry = JSON.parse(line);
	} catch {
		// A line cut short, or no entry.
		return false;
	}
	if (typeof entry !== "object" || entry === null) return false;
	const { type, message } = entry as Record<string, unknown>;
	if (type !== "message") return false;
	const said = (message ?? {}) as { stopReason?: unknown };
	return said.stopReason !== "aborted";
}

/**
 * Whether a line of the log open as `fd`, from `from` to `size`, is a
 * message. Its last line counts though nothing ends it: a line cut
 * short reads as no entry. Nothing where a line runs past
 * {@link MOST_OF_A_LINE}: it was never read, so it isn't known to be
 * none.
 */
function messageFrom(
	fd: number,
	from: number,
	size: number,
	chunk: number,
	most = MOST_OF_A_LINE,
): boolean | undefined {
	const held = Buffer.alloc(chunk);
	let parts: Buffer[] = [];
	let length = 0;
	const isMessageHeld = () => isMessage(Buffer.concat(parts).toString("utf8"));
	for (let at = from; at < size; ) {
		const read = readSync(fd, held, 0, Math.min(chunk, size - at), at);
		if (read === 0) break;
		const had = held.subarray(0, read);
		let start = 0;
		for (
			let end = had.indexOf(0x0a);
			end !== -1;
			end = had.indexOf(0x0a, start)
		) {
			parts.push(Buffer.from(had.subarray(start, end)));
			if (isMessageHeld()) return true;
			parts = [];
			length = 0;
			start = end + 1;
		}
		parts.push(Buffer.from(had.subarray(start)));
		length += read - start;
		if (length > most) return undefined;
		at += read;
	}
	return isMessageHeld();
}

/** The most of a log read for its header: far past any pi writes. */
const HEADER_LIMIT = 64 * 1024;

/** Where the log open as `fd` goes on past its header's line, or nothing where that line isn't whole. */
function pastHeader(fd: number): number | undefined {
	const start = Buffer.alloc(HEADER_LIMIT);
	const read = readSync(fd, start, 0, HEADER_LIMIT, 0);
	const end = start.subarray(0, read).indexOf(0x0a);
	return end === -1 ? undefined : end + 1;
}

/** Whether `count` bytes of the file open as `fd`, from `at`, were read into `into`. */
function filled(fd: number, into: Buffer, count: number, at: number): boolean {
	for (let had = 0; had < count; ) {
		const read = readSync(fd, into, had, count - had, at + had);
		if (read === 0) return false;
		had += read;
	}
	return true;
}

/** What a log left where it was costs, and what puts it right. */
export const UNTIL_RENAMED =
	"Until such a log is renamed to end otherwise than .jsonl, once nothing uses it, pi started in its folder opens it in place of the one that came, and a carry of the session at rest may take it for the session's log.";

/** What a place that couldn't be looked at costs, and what puts it right. */
export const UNTIL_SEEN =
	"An older log there is one pi started in its folder opens in place of the one that came: once the place can be looked at, as where its mode is put right, rename any log of the session there to end otherwise than .jsonl, once nothing uses it.";

/** What the session told of the logs left is told beside them. */
export interface TellingLeft {
	/** Each place in pi's store that couldn't be looked at, and why. */
	readonly unseen?: readonly string[];
	/**
	 * Whether a copy of the session on this machine answers its address,
	 * or may (log-in-use.ts): then nothing is told, since that copy would
	 * take the steer, and a kept one's holder would start it for it on
	 * the very log that was left, beside the copy that came.
	 */
	readonly answered?: boolean;
	/** The arrival's record, where one was written, which names every log left. */
	readonly record?: string;
	/**
	 * Whether the arrival ended whole, as it does unless told otherwise:
	 * one that didn't starts no pi here, and a later one may put aside
	 * what it left, so nothing is told of the logs left or the places
	 * unseen.
	 */
	readonly whole?: boolean;
	/**
	 * Each log a copy that came was placed over, by the name it was
	 * kept under first, where it held a message that copy lacks or
	 * couldn't be held against it: this arrival's, and those of
	 * arrivals before it that told no session (arrival-record.ts). No
	 * later arrival finds one again, so each is told whether this one
	 * ended whole or not.
	 */
	readonly before?: readonly string[];
}

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, of each older log `left` where it was and why, as the
 * machine's pi-carry rather than the person; answers the steer's file
 * name, or nothing where none was left and every place was looked at,
 * or a copy here answers its address, and nothing is told. An arrival
 * that didn't end whole tells only of the logs kept before a copy
 * that came was written over them. The places that couldn't be looked at are
 * counted and said apart, with what puts those right, and so is the
 * log the one that came was placed over, where that was kept. Each
 * is said on one line, cut in its
 * middle past {@link MOST_OF_ONE} characters, and past the first
 * {@link MOST_TOLD} only counted: a log's path holds a folder's name
 * as its maker wrote it, at any length, which the session reads here
 * as the machine's words. The rest are in the arrival's record where
 * one was written, which is then named, with who else can write it:
 * it lies in the quest's scratch, so the machine vouches for it only
 * as it was written. Its own lines went to streams nothing reads once
 * its hold ends.
 */
export function tellLeft(
	root: string,
	session: string,
	logsLeft: readonly string[],
	{
		answered = false,
		record,
		whole = true,
		unseen: places = [],
		before = [],
	}: TellingLeft = {},
): string | undefined {
	if (answered) return undefined;
	const left = whole ? logsLeft : [];
	const unseen = whole ? places : [];
	if (left.length === 0 && unseen.length === 0 && before.length === 0) {
		return undefined;
	}
	const said = (text: string) => cutMiddle(oneLine(text), MOST_OF_ONE);
	const where =
		record === undefined
			? "which its arrival's own lines named"
			: `which its arrival's record named as it was written, ${said(record)}, a file its quest's own commands can write since`;
	const each = (all: readonly string[]) => {
		const named = all.slice(0, MOST_TOLD).map(said);
		const more = all.length - named.length;
		return `${named.join("; ")}${more > 0 ? `; and ${more} more, ${where}` : ""}`;
	};
	const logs =
		left.length === 1
			? "1 older log of it on this machine was left where it was"
			: `${left.length} older logs of it on this machine were left where they were`;
	const looked = `${unseen.length === 1 ? "1 place" : `${unseen.length} places`} in pi's store here couldn't be looked at`;
	const told: string[] = [];
	const next = () => (told.length === 0 ? "and" : "Beside that,");
	if (left.length > 0) {
		told.push(`${next()} ${logs}: ${each(left)}. ${UNTIL_RENAMED}`);
	}
	if (unseen.length > 0) {
		told.push(`${next()} ${looked}: ${each(unseen)}. ${UNTIL_SEEN}`);
	}
	if (before.length > 0) {
		told.push(
			`${next()} ${keptFirst(before.length)}: ${each(before)}. ${READ_THERE}`,
		);
	}
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived here, ${told.join(" ")} Carry on where you left off, and say so to the person where it matters to what they do next.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}

/**
 * What became of `count` logs a copy that came was placed over. It
 * says both reasons one is kept, since which it was isn't carried on,
 * and no more of the copy than that it is placed: one kept first
 * whose copy then couldn't be written is said the same way.
 */
export function keptFirst(count: number): string {
	return count === 1
		? "a log of it that stood where the one that came is placed held a message that one doesn't, or couldn't be held against it, so it was kept under another name first"
		: `${count} logs of it that stood where one that came is placed held a message that one doesn't, or couldn't be held against it, so each was kept under another name first, by this arrival or one before it`;
}

/** What a log so kept holds, and what it costs. */
export const READ_THERE =
	"What such a log took here while this session was away is there to read and in no other copy; pi lists it under no session.";

/** How many logs left where they were a steer names; the rest it counts. */
const MOST_TOLD = 5;

/**
 * The most characters of one log and its why that a steer says: past
 * what a real log's path and why run to, so only a name made to be
 * long is cut, and a steer of five stays a few thousand characters.
 */
const MOST_OF_ONE = 1000;

/**
 * Which file lies at `path`, as the disk tells files apart, or nothing
 * for none. Read as whole numbers of any size: a file's number past
 * what a float holds would otherwise read the same as its neighbour's.
 */
function fileAt(path: string): string | undefined {
	try {
		const found = statSync(path, { bigint: true, throwIfNoEntry: false });
		return found === undefined ? undefined : `${found.dev}:${found.ino}`;
	} catch {
		// Unreadable: no file known to be the same as another.
		return undefined;
	}
}

/** Which plain file is named `path` itself, no link followed, or nothing for none. */
function plainAt(path: string): string | undefined {
	const found = lstatSync(path, { bigint: true, throwIfNoEntry: false });
	return found?.isFile() ? `${found.dev}:${found.ino}` : undefined;
}

/** `now` as a file's name takes it: its ISO time, digits and letters only. */
function stampOf(now: number): string {
	return new Date(now).toISOString().replace(/[-:.]/gu, "");
}

/** `name` where nothing lies there, else the first of `name-2`, `name-3` on that is free. */
function freeName(name: string): string {
	if (!standsAt(name)) return name;
	for (let n = 2; ; n += 1) {
		if (!standsAt(`${name}-${n}`)) return `${name}-${n}`;
	}
}

/** Whether anything lies at `path`, a link that leads nowhere included. */
function standsAt(path: string): boolean {
	return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

/** Whether it is known that nothing lies at `path` any more. */
function goneFrom(path: string): boolean {
	try {
		return !standsAt(path);
	} catch {
		// It can't be looked at, so it may still stand there.
		return false;
	}
}

/** A place in pi's store that is there and couldn't be looked at, and why. */
interface Unseen {
	readonly at: string;
	readonly why: string;
}

/**
 * Every log of the session `id` in pi's store `sessions`, in order:
 * those named as pi names one, and in the folder `beside` those under
 * any name; and each place there that couldn't be looked at.
 */
function logsOf(
	id: string,
	sessions: string,
	beside: string,
): { found: string[]; unseen: Unseen[] } {
	const found: string[] = [];
	const unseen: Unseen[] = [];
	const own = fileAt(beside);
	for (const folder of namesIn(sessions, unseen)) {
		const under = join(sessions, folder);
		if (!is(under, "folder", unseen)) continue;
		const ending = fileAt(under) === own ? SESSION_LOG : `_${id}${SESSION_LOG}`;
		for (const name of namesIn(under, unseen)) {
			if (!name.endsWith(ending)) continue;
			const path = join(under, name);
			if (!is(path, "file", unseen)) continue;
			if (headerId(path) === id) found.push(path);
			else if (name.endsWith(`_${id}${SESSION_LOG}`)) unread(path, unseen);
		}
	}
	return { found, unseen };
}

/**
 * The names in the folder at `path`, in order, or none where it can't
 * be listed: one that is there and can't be is added to `unseen`.
 */
function namesIn(path: string, unseen: Unseen[]): string[] {
	try {
		return readdirSync(path).sort();
	} catch (error) {
		// No folder there holds no log to open; one that is there may.
		if (!isGone(error)) {
			unseen.push({
				at: path,
				why: `this folder of pi's store couldn't be listed (${messageOf(error)}), so whether it holds an older log of the session isn't known`,
			});
		}
		return [];
	}
}

/**
 * Whether what lies at `path` is itself a folder, or a plain file, and
 * no link to one. One that is there and can't be looked at is added to
 * `unseen`: a folder that lists its names and lets none be looked at
 * would otherwise read as one whose every log went since.
 */
function is(path: string, kind: "folder" | "file", unseen: Unseen[]): boolean {
	try {
		const stats = lstatSync(path);
		return kind === "folder" ? stats.isDirectory() : stats.isFile();
	} catch (error) {
		// Gone since it was listed: nothing is there to open.
		if (!isGone(error)) {
			unseen.push({
				at: path,
				why: `it couldn't be looked at (${messageOf(error)}), so whether it is, or holds, an older log of the session isn't known`,
			});
		}
		return false;
	}
}

/**
 * Adds the file at `path`, named as pi names a log of the session and
 * naming no session this could read, to `unseen` where it can't be
 * opened to read: one that opens names another session, or none.
 */
function unread(path: string, unseen: Unseen[]): void {
	try {
		closeSync(openSync(path, "r"));
	} catch (error) {
		// Gone since it was listed: nothing is there to open.
		if (isGone(error)) return;
		unseen.push({
			at: path,
			why: `it is named as a log of the session and couldn't be read (${messageOf(error)}), so whether it is one isn't known`,
		});
	}
}
