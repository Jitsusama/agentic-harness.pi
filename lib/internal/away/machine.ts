/**
 * Whether the person is away from the machine, shared by every session
 * on it.
 *
 * Being away is something true of a person, not of one terminal. When
 * the person leaves, every session they left running should stop
 * waiting on them, not only the one they happened to say it in; and
 * when they say they are back, every session should know, so none goes
 * on holding approvals for someone who is sitting right there. Before
 * this file each session kept its own absence, and the person had to
 * say they were leaving once per window.
 *
 * So one small file says whether the person is away and since when.
 * The session where they leave or say they are back writes it; every
 * session watches it and follows. A line typed in one window, or a run
 * stopped there, brings back that conversation alone: the person may
 * be answering it from bed, and something other than the person (a
 * compaction's stop, taken for Escape) once ended the whole machine's
 * absence that way twice in one night. Only the fact of the absence is shared: what
 * each session held and decided stays its own, since only that session
 * can make those calls again.
 *
 * The file is written by rename, so a reader sees the old word or the
 * new one and never half of either; the directory is watched rather
 * than the file, because a rename replaces the file a watch would hold.
 * A missing or unreadable file says nothing, which leaves each session
 * as it was rather than ending or starting an absence on a guess.
 *
 * Beside the word lies a mark of one word, `here` or `away`, for what
 * reads no JSON: a machine's node carries it to the machines the person
 * works on from afar, whose sessions follow it as this machine's follow
 * the word. It is written as the word changes sides, and anew for a
 * leave said again from a later start, and its time is set to when
 * its word was said: a reader takes the file's time as when the person
 * left or came back, whenever the mark itself was made.
 */

import {
	existsSync,
	type FSWatcher,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	unlinkSync,
	utimesSync,
	watch,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { stateDir } from "../paths.ts";

/**
 * Whether `cwd` is the void's folder: the conversation the person talks
 * to from bed, whose lines never end an absence, not even its own. It
 * is `void` in the state folder, which XDG_STATE_HOME moves as core.nix
 * follows it, and a link to it is the void too.
 */
export function isTheVoid(
	cwd: string,
	home: string = homedir(),
	state: string | undefined = process.env.XDG_STATE_HOME,
): boolean {
	const here = realOf(cwd);
	// A relative XDG_STATE_HOME is ignored, as the XDG spec says.
	const named = state?.trim();
	const roots = [
		join(home, ".local/state"),
		...(named && isAbsolute(named) ? [named] : []),
	];
	return roots.some((root) => realOf(join(root, "void")) === here);
}

/** A path with its links followed, or as written when it isn't there. */
function realOf(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// A folder that isn't there has no links to follow.
		return resolve(path);
	}
}

/** What the machine says about the person. */
export interface MachineWord {
	/** The absence under way, or undefined when the person is here. */
	readonly away?: { readonly since: string; readonly goal?: string };
	/** When this word was written, as an ISO timestamp. */
	readonly at: string;
	/**
	 * What ended the absence and in which session, kept so an absence
	 * that ended with nobody at the machine can be traced.
	 */
	readonly by?: string;
	/**
	 * The seat on another machine this word was taken from, and when
	 * the person said it there as the seat told it, so the same word
	 * is taken once (from-seats.ts). Missing from a word said here.
	 */
	readonly from?: WordFrom;
}

/** A seat on another machine and when its word was said there. */
export interface WordFrom {
	readonly session: string;
	readonly machine: string;
	readonly since: string;
}

/** The seat `value` names as where a word came from, or none. */
function fromOf(value: unknown): { from?: WordFrom } {
	if (typeof value !== "object" || value === null) return {};
	if (!("session" in value) || typeof value.session !== "string") return {};
	if (!("machine" in value) || typeof value.machine !== "string") return {};
	if (!("since" in value) || typeof value.since !== "string") return {};
	const { session, machine, since } = value;
	return { from: { session, machine, since } };
}

/** Where the machine's word is kept. */
export function machineAwayPath(): string {
	return join(stateDir("away-workflow"), "machine.json");
}

function isWord(value: unknown): value is MachineWord {
	if (typeof value !== "object" || value === null) return false;
	if (!("at" in value) || typeof value.at !== "string") return false;
	if (!("away" in value) || value.away === undefined || value.away === null) {
		return true;
	}
	const away = value.away;
	return (
		typeof away === "object" &&
		"since" in away &&
		typeof away.since === "string" &&
		(!("goal" in away) ||
			away.goal === undefined ||
			typeof away.goal === "string")
	);
}

/** The machine's word, or undefined when nothing readable is there. */
export function readMachineWord(
	path: string = machineAwayPath(),
): MachineWord | undefined {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		return undefined;
	}
	try {
		const value: unknown = JSON.parse(text);
		if (!isWord(value)) return undefined;
		// JSON has no undefined, so a present person is stored as null.
		const from = fromOf("from" in value ? value.from : undefined);
		if (value.away) {
			const { since, goal } = value.away;
			return {
				away: { since, ...(goal !== undefined ? { goal } : {}) },
				at: value.at,
				...from,
			};
		}
		return {
			at: value.at,
			...(typeof value.by === "string" ? { by: value.by } : {}),
			...from,
		};
	} catch {
		return undefined;
	}
}

/**
 * Whether the machine's word is there but can't be read, so an absence
 * it holds can't be told: a missing word says only that nobody left.
 */
export function machineWordUnreadable(
	path: string = machineAwayPath(),
): boolean {
	return existsSync(path) && readMachineWord(path) === undefined;
}

/**
 * Say to every session that the person is away, with the absence's
 * start and goal, or that they are here when `away` is undefined,
 * with `by` saying what brought them back and where, and `from` the
 * seat on another machine the word was taken from. Best-effort: a
 * session that cannot write still keeps its own absence, which is how
 * it behaved before the word was shared. Returns whether the word was
 * written; the mark beside it is kept to the same side once it is.
 */
export function publishMachineWord(
	away: { since: string; goal?: string } | undefined,
	now: Date = new Date(),
	path: string = machineAwayPath(),
	by?: string,
	from?: WordFrom,
): boolean {
	const word = {
		away: away ? { since: away.since, goal: away.goal } : null,
		at: now.toISOString(),
		...(!away && by !== undefined ? { by } : {}),
		...(from !== undefined ? { from } : {}),
	};
	// Read before the write: a leave said again from a later start is
	// a new leave, which a session back alone from the last must hear.
	const stood = readMachineWord(path)?.away?.since;
	if (!writtenWhole(path, `${JSON.stringify(word)}\n`)) return false;
	keepHereMark(away ? "away" : "here", hereMarkPath(path), {
		when: now,
		anew: away !== undefined && stood !== undefined && stood !== away.since,
	});
	return true;
}

/**
 * Write `text` at `path` in a new file renamed over the old, so a
 * reader sees the old whole or the new whole and never a part, dated
 * `when` where one is given. False where it couldn't be written, with
 * nothing left beside it.
 */
function writtenWhole(path: string, text: string, when?: Date): boolean {
	const tmp = join(
		dirname(path),
		`.${basename(path)}.${process.pid}.${Math.random().toString(36).slice(2, 8)}`,
	);
	try {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(tmp, text);
		if (when !== undefined) utimesSync(tmp, when, when);
		renameSync(tmp, path);
		return true;
	} catch {
		try {
			unlinkSync(tmp);
		} catch {
			// Nothing was written, or it is already gone.
		}
		return false;
	}
}

/** The one word the mark holds: whether the person is at the machine. */
export type HereMark = "here" | "away";

/** The mark's file name, beside the machine's word. */
const HERE_MARK = "here-mark";

/** Where the mark lies: beside the machine's word at `word`. */
export function hereMarkPath(word: string = machineAwayPath()): string {
	return join(dirname(word), HERE_MARK);
}

/**
 * Keep the mark at `path` saying `mark`: the bare word and nothing
 * after it, in a new file renamed over the old, so a reader sees one
 * word whole. A mark that says so already is left untouched, which
 * keeps its time the moment the person last left or came back however
 * often the same is said, unless it is to be written `anew`, as for a
 * leave said again from a later start. Its time is `when` where one
 * is given: a room reads it as when the person left or came back, so
 * a mark made late is dated by its word, never by its making.
 * Best-effort, as the word is: false where it couldn't be written.
 */
export function keepHereMark(
	mark: HereMark,
	path: string = hereMarkPath(),
	{ when, anew = false }: { when?: Date; anew?: boolean } = {},
): boolean {
	try {
		if (!anew && readFileSync(path, "utf8") === mark) return true;
	} catch {
		// None yet, or one that can't be read: written afresh.
	}
	return writtenWhole(path, mark, when);
}

/** The time of a mark on a machine nobody ever left: before any absence. */
const NEVER_LEFT = new Date(0);

/**
 * Keep the mark agreeing with the word as it stands at `word`, so a
 * machine whose word was last said before the mark was kept has one
 * before the person next leaves. No word says nobody left; one that is
 * there and can't be read says nothing, and the mark is left alone. A
 * mark made or put right here is dated by when its word was said, and
 * before any absence where there is no word: dated by this start, a
 * `here` would read on a room as the person coming back now, and end
 * an absence they said in a seat there.
 */
export function markAsWordStands(word: string = machineAwayPath()): void {
	const stands = readMachineWord(word);
	if (stands === undefined && existsSync(word)) return;
	const said = stands === undefined ? NEVER_LEFT : new Date(stands.at);
	keepHereMark(stands?.away ? "away" : "here", hereMarkPath(word), {
		when: Number.isNaN(said.getTime()) ? NEVER_LEFT : said,
	});
}

/**
 * Be told each time the machine's word changes. Returns a disposer.
 * The callback gets the word as it reads now; it can be called more
 * than once for one write, so whatever it does must be idempotent.
 */
export function watchMachineWord(
	onChange: (word: MachineWord | undefined) => void,
	path: string = machineAwayPath(),
): () => void {
	const name = basename(path);
	let watcher: FSWatcher | undefined;
	try {
		mkdirSync(dirname(path), { recursive: true });
		watcher = watch(dirname(path), { persistent: false }, (_event, file) => {
			if (file !== null && file !== name) return;
			onChange(readMachineWord(path));
		});
		// A directory removed under the watch ends it with an error; the
		// session keeps its own absence, as it would with no file at all.
		watcher.on("error", () => watcher?.close());
	} catch {
		return () => {};
	}
	return () => watcher?.close();
}

/** What a session should do to agree with the machine. */
export type Agreement =
	| { readonly kind: "nothing" }
	| { readonly kind: "go-away"; readonly since: string; readonly goal?: string }
	| { readonly kind: "come-back" };

/**
 * Compare the machine's word with this session's own absence.
 *
 * A word saying the person is here ends an absence only when it was
 * written after that absence began: a session that went away after
 * the person last typed must not be called back by the older word. No
 * word at all leaves the session as it is, and so does the word of an
 * absence this session alone came back from (`hereFrom`). Hosted
 * conversations and a room's sessions share the absence only
 * (`session`); a plain pi on a machine one person sits at takes the
 * machine's goal with it.
 */
export function agree(
	word: MachineWord | undefined,
	local: { since?: string; goal?: string; hereFrom?: string },
	goalScope: "session" | "machine" = "machine",
): Agreement {
	if (!word) return { kind: "nothing" };
	if (word.away) {
		if (local.since === undefined && word.away.since === local.hereFrom) {
			return { kind: "nothing" };
		}
		const goal = goalScope === "machine" ? word.away.goal : undefined;
		const sameGoal = goal === undefined || goal === local.goal;
		if (local.since !== undefined && sameGoal) return { kind: "nothing" };
		return {
			kind: "go-away",
			since: word.away.since,
			...(goal !== undefined ? { goal } : {}),
		};
	}
	if (local.since !== undefined && word.at > local.since) {
		return { kind: "come-back" };
	}
	return { kind: "nothing" };
}
