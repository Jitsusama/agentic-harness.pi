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
 * is asked. When the session left is a done file's word, which a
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
 * held against each other, it is renamed as the others are, first,
 * and said apart, as the one log here that was written over. What it
 * holds of other kinds past what they share is written over with it.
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
 * its own lines. The log renamed before the one that came was written
 * is told all the same, since no later arrival finds it again: the
 * steer waits in the session's inbox until it is started here.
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
	lstatSync,
	openSync,
	readdirSync,
	readSync,
	renameSync,
	statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { isGone } from "../files/errno.ts";
import { headerId } from "../quest/reopening/carried.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";
import { messageAt } from "./went.ts";

/** What a session file pi lists is named with. */
const SESSION_LOG = ".jsonl";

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
	{ move = renameSync, held, compared }: PuttingAside = {},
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
		const why = held ?? leftFor(older, placed, compared);
		if (why !== undefined) {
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
): string | undefined {
	const more = beyond(placed, older, compared);
	if (more === undefined) return NOT_COMPARED;
	return more === "a message" ? HOLDS_MORE : undefined;
}

/**
 * Renames the log that stands at `path`, where the log at `coming` is
 * about to be placed over it, beside itself with the time `now` after
 * its name, and answers that name; nothing where no plain file stands
 * there, or where it holds no message `coming` lacks, so that writing
 * over it loses no turn. One that can't be held against `coming` is
 * renamed too: what it may hold is in no other copy. It throws where
 * the rename does, so nothing is then written over it.
 */
export function keptBefore(
	path: string,
	coming: string,
	now: number,
	compared?: number,
): string | undefined {
	if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return undefined;
	const more = beyond(coming, path, compared);
	if (more === "nothing" || more === "entries") return undefined;
	const to = freeName(`${path}.aside-${stampOf(now)}`);
	renameSync(path, to);
	return to;
}

/**
 * Gives the log {@link keptBefore} renamed to `aside` its name `path`
 * back, where the log that came couldn't be placed after all, so a
 * failed place leaves it as it found it. Answers nothing where it has
 * the name again, or where it lies and why where it hasn't: a file
 * that took the name meanwhile keeps it.
 */
export function putBackBefore(
	aside: string,
	path: string,
): { readonly at: string; readonly why: string } | undefined {
	if (standsAt(path)) {
		return { at: aside, why: "another file has its name by now" };
	}
	try {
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
		return messageFrom(its.fd, line, its.size, chunk) ? "a message" : "entries";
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
 * Whether a line of the log open as `fd`, from `from` to `size`, is a
 * message. Its last line counts though nothing ends it: a line cut
 * short reads as no entry.
 */
function messageFrom(
	fd: number,
	from: number,
	size: number,
	chunk: number,
): boolean {
	const held = Buffer.alloc(chunk);
	let parts: Buffer[] = [];
	const isMessage = () =>
		messageAt(Buffer.concat(parts).toString("utf8")) !== undefined;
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
			if (isMessage()) return true;
			parts = [];
			start = end + 1;
		}
		parts.push(Buffer.from(had.subarray(start)));
		at += read;
	}
	return isMessage();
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
	 * The log the one that came was placed over, by the name it was
	 * given first, where it held a message that one lacks. No later
	 * arrival finds it again, so it is told whether this one ended
	 * whole or not.
	 */
	readonly before?: string;
}

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, of each older log `left` where it was and why, as the
 * machine's pi-carry rather than the person; answers the steer's file
 * name, or nothing where none was left and every place was looked at,
 * or a copy here answers its address, and nothing is told. An arrival
 * that didn't end whole tells only of the log it renamed before the
 * one that came was written. The places that couldn't be looked at are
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
		before,
	}: TellingLeft = {},
): string | undefined {
	if (answered) return undefined;
	const left = whole ? logsLeft : [];
	const unseen = whole ? places : [];
	if (left.length === 0 && unseen.length === 0 && before === undefined) {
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
	if (before !== undefined) {
		told.push(`${next()} ${WRITTEN_OVER}: ${said(before)}. ${READ_THERE}`);
	}
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived here, ${told.join(" ")} Carry on where you left off, and say so to the person where it matters to what they do next.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}

/** What became of the log the one that came was placed over. */
const WRITTEN_OVER =
	"the log of it that stood where this one was placed held a message this one doesn't, so it was renamed before this one was written";

/** What a log so renamed holds, and what it costs. */
export const READ_THERE =
	"What it took here while this session was away is there to read and in no other copy; pi lists it under no session.";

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
