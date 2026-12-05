/**
 * Evidence that the person is back at the machine, read from the lines
 * they type while its word says they are away.
 *
 * A line typed in one window brings back that conversation alone
 * (machine.ts): they may be answering it from bed. That left the
 * machine's word standing for as long as nobody said "I'm back". On
 * 4 December it said Joel was away for 23 hours while he typed into
 * session after session all day, and every session he hadn't typed
 * into held its asks of him for a person it took to be gone.
 *
 * So each session writes down the lines typed into it during the
 * absence, in a folder all of them read, and the absence ends on every
 * session once those lines show one sitting at the machine of at least
 * ten minutes: someone who got up for one answer has left by then. A
 * sitting is lines typed, in whichever sessions, each within the hour
 * of the one before, so two answers hours apart are two sittings and
 * prove nothing. A line typed within ten minutes of the leave being
 * said is a parting word and no part of one.
 *
 * The desk is known by the mark the desktop touches as a key or touch
 * comes and removes two minutes after the last
 * (`someone-at-the-machine` in the login's runtime folder, core.nix's
 * swayidle-away). Only a line that finds it touched within ten minutes
 * is part of a sitting, the line that ends the absence among them, so
 * a line typed from elsewhere proves nothing, nor one beside a mark
 * whose keeper stopped and left it standing: someone who answered from
 * bed and then got up for one answer has typed one line at the desk.
 * The folder is the runtime folder the process was told of, which the
 * fence empties for what the model runs. A pi told of none, or of one
 * that is no absolute path, as one started over ssh or from cron may
 * be, reads no mark on a machine that makes its login a runtime
 * folder (`untold`): the mark is then where its commands could touch
 * it. Such a pi, and a machine with a place for the mark that nothing
 * keeps, so end an absence only on the person's word. A machine with
 * no place for it, a Mac among them, asks instead that the sitting
 * has lines in two sessions. The mark itself is still the machine's:
 * a pi told of the folder reads one that a command of a pi told of
 * none has touched, until the fence covers it for that pi too.
 * One line, at night or not, still ends the absence where it was typed
 * and nowhere else.
 *
 * A record says that its lines were typed at the desk (`desk`), and
 * one that doesn't counts for nothing: a session still running the
 * code from before lines were checked writes down an answer from bed.
 *
 * A time read from a file may be one no session wrote, or one from
 * before the clock was set back. One that can't be read, or lies
 * further ahead of the clock than its rule reaches behind it, proves
 * nothing.
 *
 * An absence is told by when its word was last said, not by the start
 * the word names: a leave said through a session still away keeps that
 * session's start, and the lines from before it are no part of it.
 *
 * The void's lines and the launcher's words are no evidence: both are
 * how the person talks to the machine from away.
 */

import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { loginRuntimeFolder } from "../fence/compile-cache-place.ts";
import { plainRuntimeDir } from "../fence/fence-runtime-dir.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { clearWriting, writeWhole } from "../write-whole.ts";

/** How long a sitting's lines must span to end the absence. */
export const AT_DESK_FOR_MS = 10 * 60_000;

/** How long after a leave is said a typed line is a parting word. */
export const PARTING_MS = 10 * 60_000;

/** How long after one line the next still belongs to its sitting. */
export const ONE_SITTING_MS = 60 * 60_000;

/** How long ago the desktop may have touched its mark and someone be there. */
export const MARK_FRESH_MS = 10 * 60_000;

/** How long a session's record nothing wrote to is kept. */
const KEPT_FOR_MS = 24 * 60 * 60_000;

/** The lines of one sitting typed into one session. */
export interface Typed {
	/** The absence they were typed in: when its word was last said. */
	readonly said: string;
	/** When the sitting's first was typed here, as an ISO time. */
	readonly first: string;
	/** When the latest was. */
	readonly last: string;
	/**
	 * That each was typed with someone at the desk, or on a machine
	 * with no mark to say so.
	 */
	readonly desk: true;
}

/** The sitting a typed line belongs to, across the machine's sessions. */
export interface Sitting {
	/** When its first line was typed, in whichever session. */
	readonly began: string;
	/** How many sessions it has a line in, the asking one among them. */
	readonly sessions: number;
}

/**
 * What the desktop's mark says of the desk. A machine may keep none
 * (`unmarked`), and a process may be told of no folder to read the
 * machine's in (`untold`).
 */
export type Desk = "someone" | "nobody" | "unmarked" | "untold";

/** Where sessions write down the lines typed into them, one file each. */
export function typedDir(): string {
	return join(stateDir("away-workflow"), "typed");
}

/** The file of `session`'s lines; its id is a name, never a path. */
function fileOf(dir: string, session: string): string {
	return join(dir, `${session.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
}

/** A session's lines as its file holds them, or nothing it can't be read as. */
function typedIn(file: string): Typed | undefined {
	let read: unknown;
	try {
		read = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		// Gone, or cut short: it says nothing.
		return undefined;
	}
	if (!isRecord(read)) return undefined;
	const { said, first, last, desk } = read;
	if (typeof said !== "string" || desk !== true) return undefined;
	if (typeof first !== "string" || Number.isNaN(Date.parse(first))) {
		return undefined;
	}
	if (typeof last !== "string" || Number.isNaN(Date.parse(last))) {
		return undefined;
	}
	return { said, first, last, desk };
}

/**
 * Write down that a line was typed into `session` at `at`, during the
 * absence whose word was last said at `said`, and say what sitting it
 * belongs to. The caller has found the desk not empty. A parting word
 * is not written down and belongs to none.
 * Records of another absence or an earlier sitting count for nothing,
 * nor does one whose times make no sense, and one nothing wrote to in
 * a day is removed.
 */
export function noteTyped(
	session: string,
	said: string,
	at: Date,
	dir = typedDir(),
): Sitting | undefined {
	const parted = Date.parse(said) + PARTING_MS;
	// A leave whose time can't be read has no parting word to tell.
	if (Number.isNaN(parted) || at.getTime() < parted) return undefined;
	const sitsOn = (typed: Typed | undefined): typed is Typed =>
		typed?.said === said &&
		Math.abs(at.getTime() - Date.parse(typed.last)) <= ONE_SITTING_MS &&
		Date.parse(typed.first) <= Date.parse(typed.last) &&
		Date.parse(typed.first) <= at.getTime() &&
		Date.parse(typed.first) >= parted;
	const mine = fileOf(dir, session);
	const before = typedIn(mine);
	const now = at.toISOString();
	const first = sitsOn(before) ? before.first : now;
	const own: Typed = { said, first, last: now, desk: true };
	writeWhole(mine, `${JSON.stringify(own)}\n`);
	clearWriting(dir, at.getTime() - KEPT_FOR_MS);
	let began = first;
	let sessions = 1;
	for (const name of readdirSync(dir)) {
		const file = join(dir, name);
		if (!name.endsWith(".json") || file === mine) continue;
		const theirs = typedIn(file);
		if (sitsOn(theirs)) {
			sessions += 1;
			if (Date.parse(theirs.first) < Date.parse(began)) began = theirs.first;
			continue;
		}
		try {
			if (at.getTime() - statSync(file).mtimeMs >= KEPT_FOR_MS) rmSync(file);
		} catch {
			// Gone as it was looked at, which is what removing it is for.
		}
	}
	return { began, sessions };
}

/**
 * Where the desktop keeps its mark that someone is at it, as far as
 * this process may read it: in the runtime folder it was told of,
 * which the fence empties for what the model runs. Told of none, it
 * has no such place: the fence leaves the login's own folder as it
 * is, so a mark read there is one a fenced command can touch or take
 * away. A relative one names no folder, as the fence reads it, so a
 * mark is never looked for in the tree the model writes.
 */
export function deskMark(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const folder = plainRuntimeDir(env.XDG_RUNTIME_DIR);
	return folder ? join(folder, "someone-at-the-machine") : undefined;
}

/**
 * What the desk says at `at` to a process with `env`, on a machine
 * that makes `login` its login's runtime folder, null where it makes
 * none. A process told of no runtime folder on a machine that makes
 * one (a pi started over ssh or from cron) is `untold`, which proves
 * no more than nobody there: the desktop keeps its mark where this
 * process can't trust it (`deskMark`), and read as a machine that
 * keeps none, two lines from bed would end the absence. Only a
 * machine that makes no such folder, a Mac among them, is one that
 * keeps no mark.
 */
export function deskFor(
	at: Date,
	env: NodeJS.ProcessEnv = process.env,
	login: string | null = loginRuntimeFolder() ?? null,
): Desk {
	const mark = deskMark(env);
	if (mark === undefined && login !== null) return "untold";
	return deskAt(at, mark);
}

/**
 * What the desktop's `mark` says at `at`. It is touched as a key or touch
 * comes after a second without one, so a mark older than
 * `MARK_FRESH_MS` is one its keeper left behind, and one dated further
 * ahead is from before the clock was set back.
 */
export function deskAt(at: Date, mark: string | undefined): Desk {
	if (mark === undefined) return "unmarked";
	try {
		const touched = statSync(mark).mtimeMs;
		return Math.abs(at.getTime() - touched) <= MARK_FRESH_MS
			? "someone"
			: "nobody";
	} catch {
		// No mark: no key or touch came in the desktop's two minutes.
		return "nobody";
	}
}

/**
 * What a typed line's sitting proves at `at`, as what the person did:
 * nothing while it proves no more than one answer.
 */
export function backOn(
	sitting: Sitting,
	at: Date,
	desk: Desk,
): string | undefined {
	if (at.getTime() - Date.parse(sitting.began) < AT_DESK_FOR_MS) {
		return undefined;
	}
	if (desk === "someone") return "typed at the desk over ten minutes";
	if (desk === "unmarked" && sitting.sessions > 1) {
		return "typed in two sessions over ten minutes";
	}
	return undefined;
}
