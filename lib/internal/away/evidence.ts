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
 * absence, in a folder all of them read, and two things end the
 * absence on every session: a line in a second session, since nobody
 * answers two from bed for long, and a line at the desk at least ten
 * minutes after the first, since someone who sat down for one answer
 * has left by then. The desk is known by the mark the desktop keeps
 * while a key or touch came within two minutes
 * (`$XDG_RUNTIME_DIR/someone-at-the-machine`, core.nix's
 * swayidle-away); a machine with no such mark, a Mac among them, has
 * only the first. One line, at night or not, still ends the absence
 * where it was typed and nowhere else.
 *
 * The void's lines and the launcher's words are no evidence: both are
 * how the person talks to the machine from away.
 */

import {
	existsSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { writeWhole } from "../write-whole.ts";

/** How long after the absence's first line a line at the desk ends it. */
export const AT_DESK_FOR_MS = 10 * 60_000;

/** How long a session's record nothing wrote to is kept. */
const KEPT_FOR_MS = 24 * 60 * 60_000;

/** The lines typed into one session during one absence. */
export interface Typed {
	/** The absence they were typed in, as the machine's word dates it. */
	readonly since: string;
	/** When the first was typed, as an ISO time. */
	readonly first: string;
	/** When the latest was. */
	readonly last: string;
}

/** What is known of the lines typed during an absence. */
export interface TypedLines {
	/** The asking session's own. */
	readonly own: Typed;
	/** How many other sessions have one. */
	readonly others: number;
}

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
	const { since, first, last } = read;
	if (typeof since !== "string") return undefined;
	if (typeof first !== "string" || Number.isNaN(Date.parse(first))) {
		return undefined;
	}
	if (typeof last !== "string" || Number.isNaN(Date.parse(last))) {
		return undefined;
	}
	return { since, first, last };
}

/**
 * Write down that a line was typed into `session` at `at`, during the
 * absence the machine dates from `since`, and say what is known of
 * that absence's lines. Records of an earlier absence count for
 * nothing, and one nothing wrote to in a day is removed.
 */
export function noteTyped(
	session: string,
	since: string,
	at: Date,
	dir = typedDir(),
): TypedLines {
	const mine = fileOf(dir, session);
	const before = typedIn(mine);
	const now = at.toISOString();
	const own: Typed = {
		since,
		first: before?.since === since ? before.first : now,
		last: now,
	};
	writeWhole(mine, `${JSON.stringify(own)}\n`);
	let others = 0;
	for (const name of readdirSync(dir)) {
		const file = join(dir, name);
		if (!name.endsWith(".json") || file === mine) continue;
		const theirs = typedIn(file);
		if (theirs?.since === since) {
			others += 1;
			continue;
		}
		try {
			if (at.getTime() - statSync(file).mtimeMs >= KEPT_FOR_MS) rmSync(file);
		} catch {
			// Gone as it was looked at, which is what removing it is for.
		}
	}
	return { own, others };
}

/** Where the desktop keeps its mark that someone is at it, where it has one. */
export function deskMark(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	return env.XDG_RUNTIME_DIR
		? join(env.XDG_RUNTIME_DIR, "someone-at-the-machine")
		: undefined;
}

/** Whether a key or touch came at the desktop within its two minutes. */
export function atTheDesk(mark: string | undefined = deskMark()): boolean {
	return mark !== undefined && existsSync(mark);
}

/**
 * What the lines typed during an absence prove at `at`, as what the
 * person did: nothing while they prove no more than one answer.
 */
export function backOn(
	lines: TypedLines,
	at: Date,
	desk: boolean,
): string | undefined {
	if (lines.others > 0) return "typed in two sessions since leaving";
	const sat = at.getTime() - Date.parse(lines.own.first);
	if (desk && sat >= AT_DESK_FOR_MS) {
		return "typed at the desk ten minutes after your first line";
	}
	return undefined;
}
