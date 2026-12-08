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
 * Nothing reads what an arrival writes once its hold ends, so the
 * session that arrived is told of each log left (`tellLeft`), by a
 * steer of its own from the machine's pi-carry: it is the one reader
 * that can put one right, or say so to the person. It is told nothing
 * where a copy of it on this machine answers its address, or may: the
 * steer would go to that copy, and wake a kept one on the log left.
 * Nor is it told by an arrival that didn't end whole, which starts no
 * pi here: a later one asks again, and may put aside what this one
 * left. What was left is then in the arrival's record and its own
 * lines.
 *
 * A folder of the store that is there and can't be listed may hold
 * the log pi opens first, so it is said with the logs left, and why.
 *
 * What it leaves as it found it: a start that names an older log by its
 * path finds no file there, and pi then starts an empty session under
 * that path; a log put aside is in no listing, so whatever backs logs
 * up or removes old ones by their name passes it by, and each is a
 * whole copy nothing here ever removes; and a log of the session under
 * another name than pi gives one, in another folder than the placed
 * one's, or reached through a link, is passed by and not said.
 */

import { lstatSync, readdirSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { isGone } from "../files/errno.ts";
import { headerId } from "../quest/reopening/carried.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";

/** What a session file pi lists is named with. */
const SESSION_LOG = ".jsonl";

/** What became of a session's older logs. */
export interface OlderLogs {
	/** Each put aside, by the name it has now. */
	readonly aside: readonly string[];
	/** Each that couldn't be, and why: `pi --session` in its folder still opens it. */
	readonly kept: readonly string[];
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
}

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
	{ move = renameSync, held }: PuttingAside = {},
): OlderLogs {
	const aside: string[] = [];
	const { found, unlisted } = logsOf(id, sessions, dirname(placed));
	const kept = unlisted.map(
		({ folder, why }) =>
			`${folder}: this folder of pi's store couldn't be listed (${why}), so whether it holds an older log of the session isn't known`,
	);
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
		if (held !== undefined) {
			kept.push(`${older}: ${held}`);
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
	return { aside, kept };
}

/** What a log left where it was costs, and what puts it right. */
export const UNTIL_RENAMED =
	"Until such a log is renamed to end otherwise than .jsonl, once nothing uses it, pi started in its folder opens it in place of the one that came, and a carry of the session at rest may take it for the session's log.";

/** What the session told of the logs left is told beside them. */
export interface TellingLeft {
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
	 * what it left, so nothing is told.
	 */
	readonly whole?: boolean;
}

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, of each older log `left` where it was and why, as the
 * machine's pi-carry rather than the person; answers the steer's file
 * name, or nothing where none was left, or a copy here answers its
 * address, or the arrival didn't end whole, and nothing is told. Each
 * is said on one line, cut in its
 * middle past {@link MOST_OF_ONE} characters, and past the first
 * {@link MOST_TOLD} only counted: a log's path holds a folder's name
 * as its maker wrote it, at any length, which the session reads here
 * as the machine's words. The rest are in the arrival's record where
 * one was written, which is then named; its own lines went to streams
 * nothing reads once its hold ends.
 */
export function tellLeft(
	root: string,
	session: string,
	left: readonly string[],
	{ answered = false, record, whole = true }: TellingLeft = {},
): string | undefined {
	if (left.length === 0 || answered || !whole) return undefined;
	const how =
		left.length === 1
			? "1 older log of it on this machine was left where it was"
			: `${left.length} older logs of it on this machine were left where they were`;
	const said = (text: string) => cutMiddle(oneLine(text), MOST_OF_ONE);
	const named = left.slice(0, MOST_TOLD).map(said);
	const more = left.length - named.length;
	const where =
		record === undefined
			? "which its arrival's own lines named"
			: `which its arrival's record names, ${said(record)}`;
	const rest = more > 0 ? `; and ${more} more, ${where}` : "";
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived here, and ${how}: ${named.join("; ")}${rest}. ${UNTIL_RENAMED} Carry on where you left off, and say so to the person where it matters to what they do next.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}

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

/** A folder of pi's store that is there and couldn't be listed, and why. */
interface Unlisted {
	readonly folder: string;
	readonly why: string;
}

/**
 * Every log of the session `id` in pi's store `sessions`, in order:
 * those named as pi names one, and in the folder `beside` those under
 * any name; and each folder there that couldn't be listed.
 */
function logsOf(
	id: string,
	sessions: string,
	beside: string,
): { found: string[]; unlisted: Unlisted[] } {
	const found: string[] = [];
	const unlisted: Unlisted[] = [];
	const own = fileAt(beside);
	for (const folder of namesIn(sessions, unlisted)) {
		const under = join(sessions, folder);
		if (!is(under, "folder")) continue;
		const ending = fileAt(under) === own ? SESSION_LOG : `_${id}${SESSION_LOG}`;
		for (const name of namesIn(under, unlisted)) {
			if (!name.endsWith(ending)) continue;
			const path = join(under, name);
			if (is(path, "file") && headerId(path) === id) found.push(path);
		}
	}
	return { found, unlisted };
}

/**
 * The names in the folder at `path`, in order, or none where it can't
 * be listed: one that is there and can't be is added to `unlisted`.
 */
function namesIn(path: string, unlisted: Unlisted[]): string[] {
	try {
		return readdirSync(path).sort();
	} catch (error) {
		// No folder there holds no log to open; one that is there may.
		if (!isGone(error)) unlisted.push({ folder: path, why: messageOf(error) });
		return [];
	}
}

/** Whether what lies at `path` is itself a folder, or a plain file, and no link to one. */
function is(path: string, kind: "folder" | "file"): boolean {
	try {
		const stats = lstatSync(path);
		return kind === "folder" ? stats.isDirectory() : stats.isFile();
	} catch {
		// Gone since it was listed.
		return false;
	}
}
