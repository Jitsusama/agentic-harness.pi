/**
 * The looks a presence holds: every look its session has standing on
 * the person's list, so whoever reads presences reads what he is
 * pointed at, on any machine, without reading the looks folder of the
 * machine that keeps it.
 *
 * A look is said here on every machine, the person's own too, and is
 * no want: a want rings and takes the one place a session has for
 * each kind, and a look that only wants seeing should do neither. A
 * reader that draws a list of looks reads this; one that draws what
 * waits on him goes on reading the wants.
 *
 * Only what still stands is said: a look he cleared, one resolved
 * without him and one past its time leave the list, as they leave
 * his. Each is said by its own id, which a look pointed at again
 * keeps, with when it was laid, so a reader folds what two sessions
 * of one quest both say and orders them alike on every machine.
 *
 * A look's words are its session's own, so a reader holds each to one
 * line of bounded length, and a presence is read by every peer and
 * crosses a link whole, so a credential a line quoted is scrubbed as
 * it is said, as a strip's line is.
 *
 * A presence is whatever its session's machine wrote, and a launcher
 * opens what it lists. So a look is held, as it is said and again as
 * it is read, to what a look that crosses as a want is held to: a
 * target its kind opens (a web address, an absolute path, a session's
 * id) and no control or format character in what names it, which
 * could draw a target unlike what it opens. What reads one reads a
 * bounded count of bounded strings, and one look for one id.
 *
 * A file's path names a file of its session's machine alone. Where
 * the whole of it is kept in a quest's record the look says that place
 * too, as its want does (looks/copy.ts), so a list on another machine
 * opens the file from its own copy of the record: a quest's id, a path
 * that stays within the quest's folder and the file's hash, and
 * nothing where any of the three is out of shape, the look names no
 * file or the path holds what the scrub would cut.
 */

import { isRecord } from "../internal/record.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import { namesFile } from "../internal/session/wants.ts";
import { copyFrom, type LookCopy } from "./looks/copy.ts";
import {
	HAPPENED_CHARACTERS,
	isLookKind,
	type Look,
	type LookKind,
	MATTERS_CHARACTERS,
	MOST_CHOICES,
} from "./looks/looks.ts";
import { outsideTargetRefusal } from "./looks/target.ts";
import { cutWhole, oneLine } from "./one-line.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** The most looks a presence says: the newest, where more stand. */
export const MOST_LOOKS_SAID = 16;

/** The most characters of a look's id, title, thread, act or choice. */
const NAME_CHARS = 200;

/** The most characters of what a look opens: a URL or a path. */
const TARGET_CHARS = 2000;

/** The most entries read of a presence's looks, before any is weighed. */
const MOST_LOOKS_READ = MOST_LOOKS_SAID * 4;

/** The most characters of any word read, past which it says nothing. */
const MOST_READ_CHARS = 8000;

/**
 * Control and format characters and line breaks, which could make what
 * a list shows of a name differ from what it opens: the marks that
 * turn text's direction among them.
 */
const UNSHOWN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** Where a look said in a presence stands: unopened, or opened. */
const SAID_STATES = ["waiting", "opened"] as const;

type SaidState = (typeof SAID_STATES)[number];

/** One answer a said look offers, as a want's choice reads. */
export interface SaidLookChoice {
	/** What an answer names to pick it: its label. */
	readonly value: string;
	readonly label: string;
	/** What follows once he picks it, in a sentence. */
	readonly description?: string;
}

/** One look as a presence holds it. */
export interface SaidLook {
	/** The look's own id, kept when it is pointed at again. */
	readonly id: string;
	/** When it was pointed at, as an ISO time in UTC. */
	readonly at: string;
	readonly state: SaidState;
	/** Whether it wants something back, or is only to see. */
	readonly asks: boolean;
	readonly kind: LookKind;
	/** What opens: a URL, an absolute path or a session id. */
	readonly target: string;
	readonly title: string;
	/** The thread its session set, folding its looks whatever they open. */
	readonly thread?: string;
	/** Which showing this is, which an answer may name. */
	readonly raised?: number;
	/** What happened, and why it matters to him. */
	readonly happened?: string;
	readonly matters?: string;
	/** What he presses to open it. */
	readonly act?: string;
	readonly choices?: readonly SaidLookChoice[];
	/** Present when he may answer in his own words. */
	readonly words?: true;
	/**
	 * Where the whole of the file it names lies in a quest's record,
	 * which a reader on a machine the file is not on opens in its place.
	 */
	readonly copy?: LookCopy;
}

/** Words on one line, their secrets out of sight, cut to `most`. */
function held(text: unknown, most: number): string {
	if (typeof text !== "string" || text.length > MOST_READ_CHARS) return "";
	return cutWhole(oneLine(scrubSecrets(text).text), most);
}

/**
 * What names a thing exactly (a look's id, what it opens), which a
 * cut or a scrub would turn into the name of something else: as it
 * was said, or nothing where it runs past `most`, holds a character
 * a list wouldn't show, or holds a credential.
 */
function exact(text: unknown, most: number): string {
	if (typeof text !== "string" || text.length > MOST_READ_CHARS) return "";
	const name = text.trim();
	if (name.length > most || UNSHOWN.test(name)) return "";
	return scrubSecrets(name).text === name ? name : "";
}

/** `name: words` where the words say anything, held to `most`. */
function worded<Name extends string>(
	name: Name,
	text: unknown,
	most: number,
): Partial<Record<Name, string>> {
	const words = held(text, most);
	return words === "" ? {} : ({ [name]: words } as Record<Name, string>);
}

/** The choices a look offers, as its want would say them. */
function choicesOf(
	choices: readonly { label?: unknown; description?: unknown }[],
): { choices?: SaidLookChoice[] } {
	const said: SaidLookChoice[] = [];
	for (const choice of choices.slice(0, MOST_CHOICES)) {
		const label = held(choice.label, NAME_CHARS);
		if (label === "") continue;
		said.push({
			value: label,
			label,
			...worded("description", choice.description, MATTERS_CHARACTERS),
		});
	}
	return said.length > 0 ? { choices: said } : {};
}

/** Whether `state` is one a said look stands in. */
function isSaidState(state: unknown): state is SaidState {
	return SAID_STATES.some((one) => one === state);
}

/**
 * Where the whole file of a look of `kind` at `target` lies, held to a
 * copy's shape and to what its want would say (wants.ts): only for a
 * look that names a file, and never a path the scrub would cut, since
 * a presence is read by every peer.
 */
function copied(
	kind: string,
	target: string,
	value: unknown,
): { copy?: LookCopy } {
	if (!namesFile(kind, target)) return {};
	const copy = copyFrom(value);
	if (copy === undefined) return {};
	return scrubSecrets(copy.path).text === copy.path ? { copy } : {};
}

/** A showing's count, where it is one. */
function showing(raised: unknown): { raised?: number } {
	return typeof raised === "number" && Number.isInteger(raised) && raised > 0
		? { raised }
		: {};
}

/**
 * One look held to its shape, or nothing where it names no id, no
 * time, no known kind or state, or nothing its kind opens.
 */
function saidLook(one: {
	readonly [field: string]: unknown;
}): SaidLook | undefined {
	const id = exact(one.id, NAME_CHARS);
	const at = zonedTimeOf(one.at);
	const target = exact(one.target, TARGET_CHARS);
	const title = held(one.title, NAME_CHARS);
	if (id === "" || at === undefined || target === "" || title === "") {
		return undefined;
	}
	if (!isSaidState(one.state) || !isLookKind(one.kind)) return undefined;
	if (outsideTargetRefusal(one.kind, target)) return undefined;
	return {
		id,
		at,
		state: one.state,
		// A look that doesn't say counts as asking, as its record reads.
		asks: one.asks !== false,
		kind: one.kind,
		target,
		title,
		...worded("thread", one.thread, NAME_CHARS),
		...showing(one.raised),
		...worded("happened", one.happened, HAPPENED_CHARACTERS),
		...worded("matters", one.matters, MATTERS_CHARACTERS),
		...worded("act", one.act, NAME_CHARS),
		...(Array.isArray(one.choices)
			? choicesOf(one.choices.filter(isRecord))
			: {}),
		...(one.words === true ? { words: true as const } : {}),
		...copied(one.kind, target, one.copy),
	};
}

/**
 * The newest `MOST_LOOKS_SAID` of `looks`, longest standing first,
 * one for each id: the first that says it.
 */
function inOrder(looks: readonly SaidLook[]): SaidLook[] {
	const ids = new Set<string>();
	const first = looks.filter((look) => {
		if (ids.has(look.id)) return false;
		ids.add(look.id);
		return true;
	});
	return [...first]
		.sort((one, other) => Date.parse(one.at) - Date.parse(other.at))
		.slice(-MOST_LOOKS_SAID);
}

/**
 * The looks a presence says for `looks`, a session's own as its
 * folder keeps them, or nothing when none stands. A look kept before
 * looks said what happened says its why there. A file is whatever was
 * written to it, so one whose choices are no list says none of them
 * rather than failing the rest.
 */
export function looksToSay(
	looks: readonly Look[],
): readonly SaidLook[] | undefined {
	const said = looks.flatMap((look) => {
		const one = saidLook({
			...look,
			happened: look.happened ?? look.why,
			choices: Array.isArray(look.choices)
				? look.choices.filter(isRecord).map((choice) => ({
						label: choice.label,
						description: choice.follows,
					}))
				: undefined,
			words: isRecord(look.wants) ? look.wants.words : undefined,
		});
		return one === undefined ? [] : [one];
	});
	return said.length > 0 ? inOrder(said) : undefined;
}

/**
 * The looks a presence read from disk says, each held to its shape:
 * of its first `MOST_LOOKS_READ` entries, so a presence that lists
 * more costs its reader no more.
 */
export function looksSaid(value: unknown): { looks?: readonly SaidLook[] } {
	if (!Array.isArray(value)) return {};
	const read = value.slice(0, MOST_LOOKS_READ);
	const said = read.filter(isRecord).flatMap((one) => {
		const look = saidLook(one);
		return look === undefined ? [] : [look];
	});
	return said.length > 0 ? { looks: inOrder(said) } : {};
}
