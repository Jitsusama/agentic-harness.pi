/**
 * What a listed program's call may not be, and how a call breaks it.
 *
 * A row of room-ask-programs.ts's table holds the calls that begin
 * with its words: to a closed set of next words, away from some, away
 * from an option, or away from a word written a certain way. This is
 * the row's shape and its reading; the table says which rows there
 * are and why.
 */

import { curlUnread } from "../../core/internal/guardian/cloud-http.ts";
import type { CloudCallFound } from "../../core/internal/guardian/production-cloud-gate.ts";
import { type Given, said } from "./room-ask-options.ts";

/** Why a call is refused, said after what it would run. */
export const HANDS_BACK = "would hand a credential of Joel's back to the room";
export const SETS_UP = "would change how the program is set up at home";
export const RUNS = "would run a program at home that the command doesn't show";
export const READS_UNSAID = `reads what a file names and the command doesn't, a secret perhaps, and so ${HANDS_BACK}`;
export const OPENS =
	"would open a port on this machine that anything here could reach as Joel";
export const ABOVE =
	"would change what stands over every project, production among them";

/**
 * What is said of the first call of curl's among `calls` that the guard
 * couldn't read, or nothing where it read each: the option it stopped
 * at, as far as its `=`, and never an address, which may hold a
 * sign-in name (the round on #2917, F2).
 */
export function curlUnreadSaid(
	calls: readonly CloudCallFound[],
): string | undefined {
	const [word] = calls.flatMap((call) =>
		call.program === "curl" ? (curlUnread(call.words) ?? []) : [],
	);
	if (word === undefined) return undefined;
	return `its command gives curl ${word}, which isn't read as curl takes it, so what it would do can't be read`;
}

/** What a call may not be, where its words begin with `at`. */
export interface Held {
	/** The words a call begins with for this to hold it; none holds every call. */
	readonly at: readonly string[];
	/** The only words that may follow them. */
	readonly only?: readonly string[];
	/** Words that may not follow them. */
	readonly not?: readonly string[];
	/** How a word is written that may not follow them, where its kind is held whole. */
	readonly unlike?: RegExp;
	/**
	 * Whether a word of `not` is refused wherever it stands after them:
	 * for a program whose options may take the next word, so which word
	 * is its verb's can't be told.
	 */
	readonly anywhere?: boolean;
	/** Whether nothing may follow `--`. */
	readonly endsAtDashes?: boolean;
	/** Options, as written, that may not be given with them. */
	readonly given?: readonly string[];
	/** How a word is written that may stand nowhere in such a call. */
	readonly naming?: RegExp;
	/**
	 * Options, as written, one of which must be given for `naming` to
	 * hold the call: for an address that is read by a call with none
	 * and written to by a call with one.
	 */
	readonly namedWith?: readonly string[];
	readonly why: string;
}

/** gcloud's release tracks, which come before a product's name. */
const TRACK = /^(alpha|beta|preview)$/;

/** The words a call's rules begin at: past gcloud's release track. */
export function verbsOf(
	program: string,
	path: readonly string[],
): readonly string[] {
	return program === "gcloud" && TRACK.test(path[0] ?? "")
		? path.slice(1)
		: path;
}

/**
 * Why `words`, a call of `program`'s read as beginning with `path`,
 * breaks `held`, or nothing.
 */
export function breaks(
	program: string,
	held: Held,
	path: readonly string[],
	words: readonly string[],
	given: readonly Given[],
): string | undefined {
	const verbs = verbsOf(program, path);
	if (!held.at.every((word, at) => verbs[at] === word)) return undefined;
	const after = verbs.slice(held.at.length);
	const next = after[0];
	const begins = [program, ...held.at].join(" ");
	if (held.only && !(next !== undefined && held.only.includes(next))) {
		return `its command has ${begins} run ${next === undefined ? "with no word after it" : said(next)}, where only ${held.only.join(", ")} may be asked of it, and any other ${held.why}`;
	}
	const refused = (held.anywhere ? words : after.slice(0, 1)).find(
		(word) => held.not?.includes(word) || held.unlike?.test(word),
	);
	if (refused !== undefined) {
		return `its command has ${begins} run ${refused}, which ${held.why}`;
	}
	if (held.endsAtDashes && words.includes("--")) {
		return `its command gives ${begins} words past --, which ${held.why}`;
	}
	const option = given.find((one) => held.given?.includes(one.name));
	if (option !== undefined) {
		return `its command gives ${begins} ${option.name}, which ${held.why}`;
	}
	const named = words.find((word) => held.naming?.test(asAPath(word)));
	if (named === undefined) return undefined;
	const { namedWith } = held;
	if (namedWith === undefined) {
		return `its command gives ${begins} ${said(named)}, which ${held.why}`;
	}
	const beside = given.find((one) => namedWith.includes(one.name));
	return beside === undefined
		? undefined
		: `its command gives ${begins} ${said(named)} with ${beside.name}, which ${held.why}`;
}

/**
 * `word` read as a path is where a server takes it: `%6b` is the
 * letter it stands for, a space around it is none of it, a backslash
 * is a slash, and `//` and `/./` are `/`. A `..` part is left as it
 * is: room-ask-programs.ts refuses a word that holds one, written by
 * its numbers or not.
 */
function asAPath(word: string): string {
	return unescaped(word)
		.trim()
		.replaceAll("\\", "/")
		.replaceAll(STEPS_IN_PLACE, "/");
}

/** Slashes with nothing or a lone dot between them, which name no further folder. */
const STEPS_IN_PLACE = /\/(?:\.?\/)+/g;

/**
 * `path` as a program sends it and a server reads it: `/./` taken
 * out and doubled slashes as one.
 */
export function flattened(path: string): string {
	return path.replaceAll(STEPS_IN_PLACE, "/");
}

/** `word` with each `%41` read as the letter it stands for. */
export function unescaped(word: string): string {
	return word.replaceAll(/%([0-9a-f]{2})/gi, (_, hex: string) =>
		String.fromCharCode(Number.parseInt(hex, 16)),
	);
}
