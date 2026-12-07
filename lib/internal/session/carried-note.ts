/**
 * The note a hosted conversation leaves as its host closes it for a
 * carry, naming the machine it went to, so each window viewing it joins
 * it there rather than closing (host-holds.ts's viewingWords, then
 * scripts/carried-join.ts). A view's attach ends 0 however its host
 * closed the conversation, so the note is how the window tells a carry
 * from a close.
 *
 * It sits in this machine's runtime folder, the one the node's socket
 * sits in (paths.ts's runtimeDir), one file a session, where the host's
 * conversation and every window viewing it reach it alike. A host keeps
 * several views on one conversation, and their attaches end together, so
 * each reads the note and none takes it; a note stays good only while a
 * carry's close can still be landing ({@link CARRIED_NOTE_FRESH_MS}), so
 * a view of the same session hosted here again later, once it came back,
 * ends as it would have. A close that fails takes the note back.
 *
 * Its folder is this account's alone, and every reader and writer asks
 * that of it before touching the note: a link planted in the folder's
 * place, or at the note's own, would lead a write, a read or a removal
 * somewhere else. A machine with no runtime folder keeps its notes in
 * this account's state folder, never a temporary folder others share.
 */

import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMachineName } from "../machine/machine.ts";
import { runtimeDir, stateDir } from "../paths.ts";
import { writeWhole } from "../write-whole.ts";

/**
 * The carried join (scripts/carried-join.ts), beside this package's
 * scripts, in the version this process loaded.
 */
export const CARRIED_JOIN_SCRIPT = fileURLToPath(
	new URL("../../../scripts/carried-join.ts", import.meta.url),
);

/**
 * How long a carried note names where its session went: past the two
 * minutes a carry's close may take before it counts as failed, and the
 * moment its views take to read it once their attaches end.
 */
export const CARRIED_NOTE_FRESH_MS = 5 * 60_000;

/** The longest a hostname may be, and so a machine a note names. */
const LONGEST_MACHINE_NAME = 253;

/**
 * Whether `name` can name the machine a carried window joins: a
 * hostname's characters and no longer than one, since it becomes a word
 * on the join's command line and in what the window says.
 */
export function joinableMachine(name: unknown): name is string {
	return isMachineName(name) && name.length <= LONGEST_MACHINE_NAME;
}

/** Where `session`'s carried note sits on this machine. */
export function carriedNotePath(
	session: string,
	env: NodeJS.ProcessEnv = process.env,
): string {
	const base = runtimeDir(env) ?? stateDir("carried-notes");
	return join(base, "pi-carried", `${encodeURIComponent(session)}.json`);
}

/**
 * Why `folder` can't hold a carried note: it is a link, no folder,
 * another account's, or one another account may write in. Nothing where
 * it is this account's own folder.
 */
function notOwnFolder(folder: string): string | undefined {
	const at = lstatSync(folder, { throwIfNoEntry: false });
	if (at === undefined) return `${folder} isn't there`;
	const own = process.getuid?.() ?? at.uid;
	return at.isDirectory() &&
		at.uid === own &&
		(at.mode & OTHERS_WRITE) === 0
		? undefined
		: `${folder} isn't a folder of this account's own`;
}

/** The mode bits that let the group or anyone else write in a folder. */
const OTHERS_WRITE = 0o022;

/**
 * Notes that `session` was carried to `to`; throws where it can't, where
 * `to` can't name a machine, or where the note's folder is a link or
 * another account's. The note is written whole and renamed into place,
 * so a link planted where it goes is replaced, never followed.
 */
export function noteCarried(
	path: string,
	to: string,
	now: () => number = Date.now,
): void {
	if (!joinableMachine(to)) {
		throw new Error(`${JSON.stringify(to)} can't name a machine to join`);
	}
	const folder = dirname(path);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	const refused = notOwnFolder(folder);
	if (refused !== undefined) throw new Error(refused);
	writeWhole(path, JSON.stringify({ to, at: new Date(now()).toISOString() }), {
		mode: 0o600,
	});
}

/**
 * Takes a carried note back, for a close that failed after it; in a
 * folder that isn't this account's own it takes nothing, since what is
 * there may be anybody's.
 */
export function unnoteCarried(path: string): void {
	try {
		if (notOwnFolder(dirname(path)) === undefined) {
			rmSync(path, { force: true });
		}
	} catch {
		// A note that couldn't be reached was never there for a view to read.
	}
}

/**
 * The machine a carried note names, while it is fresh, or nothing where
 * none is there, it names none or it is older than a carry's close; a
 * note past naming anything is taken away as it is read. A note in a
 * folder that isn't this account's own, or one that is a link or no
 * plain file, names nothing, since anybody could have put it there; it
 * never waits on what is there, as it would on a pipe.
 */
export function carriedNoteTo(
	path: string,
	now: () => number = Date.now,
): string | undefined {
	let text: string;
	try {
		if (notOwnFolder(dirname(path)) !== undefined) return undefined;
		const fd = openSync(
			path,
			constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		);
		try {
			if (!fstatSync(fd).isFile()) return undefined;
			text = readFileSync(fd, "utf8");
		} finally {
			closeSync(fd);
		}
	} catch {
		// No note, or a link in its place: the conversation closed for
		// something other than a carry.
		return undefined;
	}
	const to = freshTo(text, now());
	if (to === undefined) unnoteCarried(path);
	return to;
}

/** The machine a note's `text` names, if it was written within the freshness. */
function freshTo(text: string, now: number): string | undefined {
	let note: unknown;
	try {
		note = JSON.parse(text);
	} catch {
		// Cut short as it was written, it names no machine to join.
		return undefined;
	}
	if (typeof note !== "object" || note === null) return undefined;
	const to = "to" in note && typeof note.to === "string" ? note.to : "";
	const at =
		"at" in note && typeof note.at === "string"
			? Date.parse(note.at)
			: Number.NaN;
	const age = now - at;
	return joinableMachine(to) && age >= 0 && age <= CARRIED_NOTE_FRESH_MS
		? to
		: undefined;
}
