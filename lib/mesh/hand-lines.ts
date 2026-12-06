/**
 * What a room's hand would say on the mesh, kept for the session it
 * works for to say.
 *
 * A hand, a subagent working for a session, has no connection to the
 * node, and the one thing it says is a line to a peer whose work its
 * own overlaps (extensions/mesh-workflow/leases.ts). It wrote that as
 * a message file of its own, signed with its session's address. On a
 * cloud room the messages folder is the node's own store, where a
 * message is the node's write of what a session said on its socket, so
 * a file a hand laid there was one the node had to take from another
 * account on its word for who sent it (EBA482F1, b990b903, 5
 * December).
 *
 * So where another account keeps the messages folder, a hand lays its
 * line in a folder beside it (`hand-lines`), which the node never
 * reads, and the session it works for says the line on its own
 * connection, as it says its hands' leases (worker-held-leases.ts).
 * The session says only what a hand's line may be: news to one peer,
 * within the hour it was laid, in the session's own name whatever the
 * file says, at most eight a take, each left in its log. Anything laid
 * there naming a session's hand is said by that session: the folder
 * is the room's lanes' own, as the hands' lease folder is.
 *
 * The hand counts its line said once it is laid. One the session
 * never takes, as where it runs a harness from before this, is said
 * by nobody, and the hand tells that peer nothing more for the hour.
 */

import { randomBytes } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { writeWhole } from "../internal/write-whole.ts";
import { isAddress } from "./address.ts";
import { holdingFileStem } from "./lease.ts";
import { isHandFileOf } from "./worker-held-leases.ts";

/** The folder beside the node's messages where a room's hands lay their lines. */
export const HAND_LINES = "hand-lines";

/** The most bytes of a line's text a session says for a hand. */
export const HAND_LINE_MOST_BYTES = 4096;

/** How long a line is worth saying: as long as its telling is remembered (told.ts). */
export const HAND_LINE_LASTS_MS = 60 * 60 * 1000;

/** The most lines a session says for its hands in one take; a hand says one for each overlap. */
export const HAND_LINES_A_TAKE = 8;

/** The most bytes of a file read as a line: its text's bound, with room for the rest. */
const FILE_MOST_BYTES = 4 * HAND_LINE_MOST_BYTES;

/** What a session leaves in its log of each line it said for a hand. */
export const HAND_LINE_SAID = "mesh-hand-line";

/** A line a hand would say: news for one peer. */
export interface HandLine {
	/** The hand that laid it, by the file's word. */
	readonly hand: string;
	/** The home group of the peer it is for. */
	readonly to: string;
	readonly text: string;
}

/**
 * Lay `line` in `dir` for the session `hand` works for to say. A line
 * for more than one place, or none, is no hand's to say and is left
 * unlaid.
 */
export function layLine(
	dir: string,
	hand: string,
	line: { readonly to: readonly string[]; readonly text: string },
	now: number = Date.now(),
): void {
	const [to, ...more] = line.to;
	if (to === undefined || more.length > 0) return;
	const name = `${holdingFileStem(hand)}.${now}-${randomBytes(4).toString("hex")}.json`;
	writeWhole(
		join(dir, name),
		`${JSON.stringify({ hand, to, text: line.text, at: new Date(now).toISOString() })}\n`,
	);
}

/**
 * Take the lines `session`'s hands laid in `dir`, oldest first, each
 * removed as it is read so it is said once. One that is no line a hand
 * may say is removed unsaid: not for one peer by its address, saying
 * nothing or too much, of no hand of the session, or not of the hour
 * around now; so is each past the eight a take answers.
 * Another session's line left past its hour is removed too.
 *
 * The folder is every lane's on the room, so what lies under a hand's
 * name is taken for nothing: only a plain file within its bound is
 * read, never a link, a pipe or a folder, and nothing found there
 * makes this throw.
 */
export function takeLines(
	dir: string,
	session: string,
	now: number = Date.now(),
): HandLine[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		// No folder yet: no hand has laid a line.
		return [];
	}
	sweep(dir, names, session, now);
	const lines: HandLine[] = [];
	const own = names
		.filter((one) => isHandFileOf(one, session))
		.sort(
			(one, other) => laidAt(one) - laidAt(other) || (one < other ? -1 : 1),
		);
	for (const name of own) {
		const file = join(dir, name);
		const line = lineIn(plainFile(file), session, now);
		gone(file);
		if (line && lines.length < HAND_LINES_A_TAKE) lines.push(line);
	}
	return lines;
}

/**
 * Remove what lies at `file`, throwing at nothing: a file, a link or
 * a pipe goes, and so does an empty folder. A folder that holds
 * something is left where it is, read by every take as nothing:
 * removing a tree walks it by path, which a take never does.
 */
function gone(file: string): void {
	try {
		rmSync(file, { force: true });
	} catch {
		try {
			rmdirSync(file);
		} catch {
			// A folder that holds something, or not this account's to remove.
		}
	}
}

/** When a line's file says it was laid, by its name; one that says none sorts first. */
function laidAt(name: string): number {
	const [, at] = /\.(\d+)-[0-9a-f]+\.json$/.exec(name) ?? [];
	return at === undefined ? 0 : Number(at);
}

/**
 * What the plain file at `file` holds, read within its bound: nothing
 * for a link, a pipe, a folder, a file past the bound or one that
 * isn't JSON. Opened without following a link and without waiting, so
 * a pipe nobody writes holds nothing up.
 */
function plainFile(file: string): unknown {
	let opened: number | undefined;
	try {
		opened = openSync(
			file,
			constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		);
		const stat = fstatSync(opened);
		if (!stat.isFile() || stat.size > FILE_MOST_BYTES) return undefined;
		return JSON.parse(readFileSync(opened, "utf8"));
	} catch {
		// Gone to another reader, torn, or no file at all: nothing of it is said.
		return undefined;
	} finally {
		if (opened !== undefined) closeSync(opened);
	}
}

/**
 * Remove what other sessions' hands laid in `dir` and nobody took
 * within its hour, as a session that ended leaves: by then it is
 * worth saying to nobody.
 */
function sweep(
	dir: string,
	names: readonly string[],
	session: string,
	now: number,
): void {
	for (const name of names) {
		if (!name.endsWith(".json") || isHandFileOf(name, session)) continue;
		const file = join(dir, name);
		try {
			if (now - statSync(file).mtimeMs >= HAND_LINE_LASTS_MS) rmSync(file);
		} catch {
			// Gone already: taken by its session, or swept by another.
		}
	}
}

/** The line `laid` holds, where it is one a hand of `session` may have said. */
function lineIn(
	laid: unknown,
	session: string,
	now: number,
): HandLine | undefined {
	if (!isRecord(laid)) return undefined;
	const { hand, to, text, at } = laid;
	if (typeof hand !== "string" || !hand.startsWith(`${session}.hand.`)) {
		return undefined;
	}
	if (typeof to !== "string" || typeof text !== "string") return undefined;
	if (!to.startsWith("@") || !isAddress(to.slice(1))) return undefined;
	if (text.trim() === "") return undefined;
	if (Buffer.byteLength(text, "utf8") > HAND_LINE_MOST_BYTES) return undefined;
	const age = typeof at === "string" ? now - Date.parse(at) : Number.NaN;
	if (!(Math.abs(age) < HAND_LINE_LASTS_MS)) return undefined;
	return { hand, to, text };
}
