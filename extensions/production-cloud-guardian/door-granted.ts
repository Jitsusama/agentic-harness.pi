/**
 * The yeses a door is given ahead.
 *
 * A door has no screen and nobody to ask, so it refuses every delete
 * and every change to access or keys in production (door.ts). Where
 * the person has said yes to one such call, whoever keeps the door
 * lays that yes beside its list as a grant: the call's program and
 * its words, each as the program will get them, the one production
 * project it reaches, a time the yes ends at, and a line saying why.
 * The door then runs the call whose words are a grant's, word for
 * word, and no other, and keeps the grant's reason in its record.
 *
 * A grant is taken narrowly, since it stands in for a person looking
 * at the call. Its words read one way only; it names its project
 * itself, where one left to the tools' settings could move between
 * the judging and the run; the door finds it reaching that project
 * and no other; and it ends within seven days. It lets by nothing
 * else a door stops: a call that touches the sign-in, one that acts
 * on more than its words and one that names its project twice stay
 * stopped. A list that doesn't read whole grants nothing.
 *
 * The file is a yes in the person's name, so it is kept where the
 * program's callers can't write, as the list and the record are.
 */

import { readFileSync } from "node:fs";
import { isRecord } from "../../lib/internal/record.ts";

/** A file's JSON, or why it can't be read as that. */
export type JsonFile =
	| { readonly parsed: unknown }
	| { readonly unread: string };

/** The JSON the file at `path` holds. */
export function jsonFile(path: string): JsonFile {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch (error) {
		const code =
			isRecord(error) && typeof error.code === "string" ? error.code : "";
		return { unread: `it can't be read${code === "" ? "" : `, ${code}`}` };
	}
	try {
		return { parsed: JSON.parse(text) };
	} catch {
		// A half-saved file reads as no list, never as an empty one.
		return { unread: "it isn't JSON" };
	}
}

/** One call the person said yes to ahead. */
export interface Grant {
	/** The program's name, as a call runs it. */
	readonly program: string;
	/** Every word the program gets after its name, in order. */
	readonly words: readonly string[];
	/** The one production project the call reaches, by id. */
	readonly project: string;
	/** When the yes ends. */
	readonly until: Date;
	/** Why it was given, in one line, for the record. */
	readonly why: string;
}

/** The grants a list holds, or why it grants nothing. */
export type ListedGrants =
	| { readonly grants: readonly Grant[] }
	| { readonly unread: string };

/** A program's name as a grant gives it: no path before it. */
const PROGRAM = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** A time as a grant gives it: a date and a time of day, in UTC. */
const UNTIL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

/** A grant's reason: one line the record can keep. */
const WHY = /^\P{Cc}{1,200}$/u;

/** The grant `entry` is, or what it is short of. */
function grantOf(entry: unknown): Grant | string {
	const { program, words, project, until, why } = isRecord(entry) ? entry : {};
	if (typeof program !== "string" || !PROGRAM.test(program)) {
		return "names no program by its name alone";
	}
	if (
		!Array.isArray(words) ||
		!words.every((word): word is string => typeof word === "string")
	) {
		return "has words that aren't a list of words";
	}
	if (typeof project !== "string" || project === "") return "names no project";
	const ends = new Date(
		typeof until === "string" && UNTIL.test(until) ? until : Number.NaN,
	);
	if (Number.isNaN(ends.getTime())) {
		return "has no time it ends at, as 2026-01-31T17:00:00Z";
	}
	if (typeof why !== "string" || !WHY.test(why)) {
		return "doesn't say why in one line";
	}
	return { program, words, project, until: ends, why };
}

/**
 * The grants the file at `path` holds, when it reads whole: the file
 * is there and is JSON, its `granted` is a list, and every grant in
 * it has its program, words, project, end and reason. One grant short
 * of a field leaves the whole list granting nothing, as a list of
 * projects short of an entry stops every call: what was meant by a
 * file half right isn't the door's to guess.
 */
export function listedGrants(path: string): ListedGrants {
	const file = jsonFile(path);
	if ("unread" in file) return file;
	const entries = isRecord(file.parsed) ? file.parsed.granted : undefined;
	if (!Array.isArray(entries)) return { unread: "its `granted` is no list" };
	const grants: Grant[] = [];
	for (const [at, entry] of entries.entries()) {
		const grant = grantOf(entry);
		if (typeof grant === "string") {
			return { unread: `its grant ${at + 1} ${grant}` };
		}
		grants.push(grant);
	}
	return { grants };
}

/** How far ahead a grant may end and still be taken. */
const MOST_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What a granted list says of one call: the grant laid for its words,
 * or a line for the caller on why the yes it looked for isn't taken.
 */
export type Laid = { readonly grant: Grant } | { readonly note: string };

/**
 * The grant the list at `path` lays for a program run with `argv`,
 * its own name first, at `now`; a note where one is laid and can't be
 * taken, or the list can't be read; nothing where none is laid. The
 * last grant with the call's words answers, so a fresh yes is added
 * after an ended one. `readings` is how many ways the words read.
 */
export function laidFor(
	argv: readonly string[],
	name: string,
	readings: number,
	path: string,
	now: Date,
): Laid | undefined {
	const listed = listedGrants(path);
	if ("unread" in listed) {
		return {
			note: `The granted list at ${path} can't be judged by (${listed.unread}).`,
		};
	}
	const words = argv.slice(1);
	const grant = listed.grants
		.filter(
			(one) =>
				one.program === name &&
				one.words.length === words.length &&
				one.words.every((word, at) => word === words[at]),
		)
		.at(-1);
	if (grant === undefined) return undefined;
	const left = grant.until.getTime() - now.getTime();
	if (left <= 0) {
		return {
			note: `The yes laid for these words ended at ${grant.until.toISOString()}.`,
		};
	}
	if (left > MOST_AHEAD_MS) {
		return {
			note: "The yes laid for these words ends more than seven days from now, which is longer than one is taken for.",
		};
	}
	if (readings !== 1) {
		return {
			note: "A yes is laid for these words, but they read more than one way: write each flag's value as --flag=value, in the grant too.",
		};
	}
	return { grant };
}

/** A grave call's yes: the reason it was given, or what to say of none. */
export type Yes =
	| { readonly why: string }
	| { readonly notes: readonly string[] };

/**
 * The yes `laid` gives a grave call found reaching `projects`, those
 * in `pointed` only by where the tools point.
 */
export function yesTo(
	laid: Laid | undefined,
	found: {
		readonly projects: readonly string[];
		readonly pointed: readonly string[];
	},
): Yes {
	if (laid === undefined) return { notes: [] };
	if ("note" in laid) return { notes: [laid.note] };
	if (found.pointed.length > 0) {
		return {
			notes: [
				"A yes is laid for these words, but they leave their project to where the tools point, which can move before the run: name it in the call, and in the grant.",
			],
		};
	}
	const { project, why } = laid.grant;
	if (found.projects.length !== 1 || found.projects[0] !== project) {
		return {
			notes: [
				`A yes is laid for these words in ${project}, and they reach ${found.projects.join(", ")}.`,
			],
		};
	}
	return { why };
}
