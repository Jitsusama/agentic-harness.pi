/**
 * The yeses a door is given ahead.
 *
 * A door has no screen and nobody to ask, so it refuses every delete
 * and every change to access or keys in production (door.ts). Where
 * the person has said yes to one such call, whoever keeps the door
 * lays that yes beside its list as a grant: the call's program and
 * its words, each as the program will get them, the one production
 * project it reaches, when the yes was said and when it ends, and a
 * line saying why. The door then runs the call whose words are a
 * grant's, word for word, and no other, and keeps the grant's reason
 * in its record.
 *
 * A grant is taken narrowly, since it stands in for a person looking
 * at the call. Its words read one way only. They name the project
 * themselves, once, in the program's own flag: a project named only
 * in a label or a path leaves the run to the tools' settings, which
 * can move between the judging and the run. The door finds the call
 * reaching that project and no other, and no second change within
 * them: a yes is for one. And the yes ends within seven days of being
 * said, and is said no more than seven days ahead. Of several laid
 * for the same words, the last said by now answers. It lets by
 * nothing else a door stops: a call
 * that touches the sign-in, one that acts on more than its words and
 * one that names its project twice stay stopped. A list that doesn't
 * read whole grants nothing.
 *
 * Only the project is pinned. A zone, a region or a cluster the words
 * leave out is the settings' to fill in at the run, so a grant's words
 * say each one.
 *
 * The file is a yes in the person's name, so it is kept where the
 * program's callers can't write, as the list and the record are.
 */

import { readFileSync } from "node:fs";
import {
	namedOnce,
	namingFlag,
} from "../../lib/core/internal/guardian/cloud-readings.ts";
import { programName } from "../../lib/core/internal/guardian/cloud-shell.ts";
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
	/** When the person said yes. */
	readonly said: Date;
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
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

/** How a grant's time is written, said where one isn't. */
const TIME_EXAMPLE = "2026-01-31T17:00:00Z";

/** How long after a yes is said it may end, at most. */
const LONGEST_MS = 7 * 24 * 60 * 60 * 1000;

/** How much of a name the file gave is said back, at most. */
const SHOWN = 40;

/** The fields a grant has. */
const FIELDS = new Set(["program", "words", "project", "said", "until", "why"]);

/**
 * The moment `text` names, where it is a time as a grant gives one on
 * a day the calendar has. The clock reads 31 February on into March,
 * and a yes laid for a day that never comes was laid for no day.
 */
function momentOf(text: unknown): Date | undefined {
	if (typeof text !== "string" || !TIME.test(text)) return undefined;
	const moment = new Date(text);
	if (Number.isNaN(moment.getTime())) return undefined;
	const minute = "2026-01-31T17:00".length;
	return moment.toISOString().slice(0, minute) === text.slice(0, minute)
		? moment
		: undefined;
}

/** A grant's reason: one line the record can keep. */
const WHY = /^\P{Cc}{1,200}$/u;

/** The grant `entry` is, or what it is short of. */
function grantOf(entry: unknown): Grant | string {
	const fields = isRecord(entry) ? entry : {};
	// A field the door doesn't know may narrow the yes in a way it
	// can't hold the call to, a zone say.
	const unknown = Object.keys(fields).find((field) => !FIELDS.has(field));
	if (unknown !== undefined) {
		return `has a field, \`${unknown.slice(0, SHOWN)}\`, that is none of a grant's (${[...FIELDS].join(", ")})`;
	}
	const { program, words, project, said, until, why } = fields;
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
	const given = momentOf(said);
	if (given === undefined) {
		return `has no time the yes was said at: one written as ${TIME_EXAMPLE}, on a day the calendar has`;
	}
	const ends = momentOf(until);
	if (ends === undefined) {
		return `has no time it ends at: one written as ${TIME_EXAMPLE}, on a day the calendar has`;
	}
	const lasts = ends.getTime() - given.getTime();
	if (lasts <= 0) return "ends no later than its yes was said";
	if (lasts > LONGEST_MS) {
		return "ends more than seven days after its yes was said, which is longer than one is taken for";
	}
	if (typeof why !== "string" || !WHY.test(why)) {
		return "doesn't say why in one line";
	}
	return { program, words, project, said: given, until: ends, why };
}

/**
 * The grants the file at `path` holds, when it reads whole: the file
 * is there and is JSON, its `granted` is a list, and every grant in
 * it has its program, words, project, two times and reason, and no
 * field more, and no two are one yes laid twice. One grant short of
 * that leaves the whole list granting
 * nothing, as a list of
 * projects short of an entry stops every call: what was meant by a
 * file half right isn't the door's to guess.
 */
export function listedGrants(path: string): ListedGrants {
	const file = jsonFile(path);
	if ("unread" in file) return file;
	const held = isRecord(file.parsed) ? file.parsed : {};
	const entries = held.granted;
	if (!Array.isArray(entries)) return { unread: "its `granted` is no list" };
	const more = Object.keys(held).find((key) => key !== "granted");
	if (more !== undefined) {
		return {
			unread: `it holds \`${more.slice(0, SHOWN)}\` beside its \`granted\` list`,
		};
	}
	const grants: Grant[] = [];
	const first = new Map<string, number>();
	for (const [at, entry] of entries.entries()) {
		const grant = grantOf(entry);
		if (typeof grant === "string") {
			return { unread: `its grant ${at + 1} ${grant}` };
		}
		// Of one yes laid twice neither was said last, and which of
		// their reasons is kept would rest on where each stands.
		const { program, words, said, until } = grant;
		const yes = JSON.stringify([program, words, said, until]);
		const twin = first.get(yes);
		if (twin !== undefined) {
			return {
				unread: `its grants ${twin + 1} and ${at + 1} are one yes laid twice: the same words, said and ending at the same moments`,
			};
		}
		first.set(yes, at);
		grants.push(grant);
	}
	return { grants };
}

/**
 * What a granted list says of one call: the grant laid for its words,
 * or a line for the caller on why the yes it looked for isn't taken.
 */
export type Laid = { readonly grant: Grant } | { readonly note: string };

/**
 * The grant the list at `path` lays for a program run with `argv`,
 * its own name first, at `now`; a note where one is laid and can't be
 * taken, or the list can't be read; nothing where none is laid. Of
 * the grants with the call's words, the one whose yes was said last
 * by `now` answers, wherever it stands in the file, so a fresh yes is
 * added beside an ended one and one to come waits. `readings` is how
 * many ways the words read.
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
	// A yes dated far ahead would lie ready for whoever holds the list
	// by then, so none is laid more than a grant's longest ahead.
	const ahead = listed.grants.findIndex(
		(one) => one.said.getTime() - now.getTime() > LONGEST_MS,
	);
	if (ahead >= 0) {
		return {
			note: `The granted list at ${path} can't be judged by (its grant ${ahead + 1} is said at ${listed.grants[ahead]?.said.toISOString()}, more than seven days ahead of ${now.toISOString()}, the door's clock).`,
		};
	}
	const words = argv.slice(1);
	const laid = listed.grants.filter(
		(one) =>
			one.program === name &&
			one.words.length === words.length &&
			one.words.every((word, at) => word === words[at]),
	);
	// The one said last by now answers, so a yes laid ahead to follow
	// another doesn't stop the one it follows. Of those to come the
	// first is the one the call waits for. Both go by when each was
	// said, never by where it stands in the file: of two said at one
	// moment the one that ends first answers, so a line that says a
	// yes again with a sooner end shortens it.
	const bySaid = (one: Grant, other: Grant) =>
		one.said.getTime() - other.said.getTime() ||
		other.until.getTime() - one.until.getTime();
	const grant = laid
		.filter((one) => one.said.getTime() <= now.getTime())
		.sort(bySaid)
		.at(-1);
	const [next] = laid
		.filter((one) => one.said.getTime() > now.getTime())
		.sort(bySaid);
	const coming =
		next === undefined
			? undefined
			: `is said at ${next.said.toISOString()}, which is yet to come`;
	if (grant === undefined) {
		return coming === undefined
			? undefined
			: { note: `The yes laid for these words ${coming}.` };
	}
	if (now.getTime() >= grant.until.getTime()) {
		return {
			note: `The yes laid for these words, said at ${grant.said.toISOString()}, ended at ${grant.until.toISOString()}${coming === undefined ? "" : `, and the next ${coming}`}.`,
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
 * What `program`'s naming flag holds where it names `project`.
 * kubectl names a cluster's context, and the one gcloud writes for a
 * cluster holds its project: gke, the project, the place, the cluster.
 */
function namingOf(program: string, project: string): string {
	return program === "kubectl" ? `gke_${project}_PLACE_CLUSTER` : project;
}

/** Whether `held`, a naming flag's value, names `project` for `program`. */
function names(program: string, held: string, project: string): boolean {
	if (program !== "kubectl") return held === project;
	const parts = held.split("_");
	return parts.length === 4 && parts[0] === "gke" && parts[1] === project;
}

/**
 * The yes `laid` gives a grave call, read as `reading` and found
 * reaching `projects`, those in `pointed` only by where the tools
 * point.
 */
export function yesTo(
	laid: Laid | undefined,
	reading: readonly string[],
	found: {
		readonly projects: readonly string[];
		readonly pointed: readonly string[];
		/**
		 * The most calls that are no read in any one reading of the
		 * words, or nothing where they cost more to read than is read.
		 */
		readonly changes: () => number | undefined;
	},
): Yes {
	if (laid === undefined) return { notes: [] };
	if ("note" in laid) return { notes: [laid.note] };
	const { project, why } = laid.grant;
	const program = programName(reading[0] ?? "");
	const flag = namingFlag(program);
	if (flag === undefined) {
		return {
			notes: [
				`A yes is laid for these words, but ${program} has no flag that names its project, so no call of its is granted: \`gcloud storage\` does the same, takes --project, and names the bucket in its words.`,
			],
		};
	}
	const held = namedOnce(reading);
	if (held !== undefined && !names(program, held, project)) {
		return {
			notes: [
				`A yes is laid for these words in ${project}, but they say ${flag}=${held}, which isn't ${flag}=${namingOf(program, project)}: a yes is taken where the call says the grant's project as the grant writes it.`,
			],
		};
	}
	if (held === undefined) {
		return {
			notes: [
				`A yes is laid for these words in ${project}, but they don't say ${flag}=${namingOf(program, project)} once among the program's own words, and a call that doesn't is run wherever the tools point by then: say it in the call, and in the grant.`,
			],
		};
	}
	const changes = found.changes();
	if (changes === undefined) {
		return {
			notes: [
				"A yes is laid for these words, but they cost more to read than the door reads, so the changes in them can't be counted, and a yes is taken for one. Scripts within scripts, and cloud programs named over and over, cost the most: lay the yes for plainer words.",
			],
		};
	}
	if (changes !== 1) {
		return {
			notes: [
				"A yes is laid for these words, but the door reads more than one change in them, and a yes is taken for one. A call within a call that is no read is run for itself. A thing named as a cloud program is, `terraform` say, reads as a call of that program: write its kind before its name, as deployment/NAME or projects/ID/secrets/NAME, in the grant too. A plain path ending in bin/NAME reads as a call of NAME.",
			],
		};
	}
	if (found.pointed.length > 0) {
		return {
			notes: [
				"A yes is laid for these words, but a call within them leaves its project to where the tools point, which can move before the run: name it there, and in the grant.",
			],
		};
	}
	if (found.projects.length !== 1 || found.projects[0] !== project) {
		return {
			notes: [
				`A yes is laid for these words in ${project}, and they reach ${found.projects.join(", ")}.`,
			],
		};
	}
	return { why };
}
