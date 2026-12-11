/**
 * The looks a carried session has standing on its person's list, kept
 * on the machine it lands on.
 *
 * A look is a file in its machine's looks folder
 * (../../mesh/looks/looks.ts), and its session answers it there. A
 * carry places the same session on another machine, where that folder
 * holds none of them: his pick reached the session, which found no
 * look to answer, and the session's presence there said it had none
 * standing. So its done file names them, and arriving writes each as
 * a file of the folder here before its log is placed.
 *
 * Only the session's own go: one another session of its quest pointed
 * is that session's, which may still run where this one left. Its own
 * are those kept under its id and under the id of each session its
 * log descends from: a log rolled over into a fresh one is the same
 * conversation under a new id, and a look it pointed at before that
 * names the earlier one. Such a look goes named for the session
 * carried, which is the one that answers it where it lands. What that
 * costs: an earlier session of its line that someone started again
 * beside it keeps its look where this one left too, so that question
 * is on his list on both machines. A done file that says nothing of
 * them, as an older harness's does, leaves the folder here as it was.
 *
 * A done file is whatever the machine that wrote it wrote, and a
 * launcher opens what its machine's folder lists. So each look is
 * held, as it arrives, to what a look said across machines in a
 * presence is held to (../../mesh/presence-looks.ts): a target its
 * kind opens and a name no list would draw as another. Beyond that, a
 * look here is the whole record and not a presence's cut of it, so
 * none arrives with a line break, a control character or a mark that
 * turns the direction of text in any word of it. What that gives: what
 * a list here draws of a look is what the look says. What it costs: a
 * look written over two lines stays on the machine left, as does one
 * only its own machine opens (a diff at a path that is not absolute,
 * a terminal named by other than its session's id), and the arrival
 * says how many.
 *
 * And the record kept is built from a look's own parts, never the
 * entry as written: a look's quest says whose sessions may take his
 * pick of it, and its cell and address say whose window his Go opens,
 * so each is the carried session's own or left out, and what no look
 * holds, an answer among them, is dropped. Its quest is the one the
 * arrival is for, and only where the done file says the same: a done
 * file that names another quest brings no look of that quest's. What
 * that costs a look `show_person` wrote: none, but for an address its
 * session signed with that is neither its own nor its quest's, which
 * is left out.
 *
 * The look on the machine left isn't touched here: it goes once that
 * machine hears this session's presence elsewhere say it (the looks
 * clock, extensions/mesh-workflow/peer/looks.ts), so the carry itself
 * takes none off his list, whether or not it goes on to fail. That
 * clock's older rule may still: a look whose session it finds ended
 * there, with none of its quest there, goes as any ended session's.
 */

import { basename, join } from "node:path";
import { questAddress, sessionAddress } from "../../mesh/address.ts";
import { copyFrom } from "../../mesh/looks/copy.ts";
import {
	ACT_WORDS,
	CHOICE_WORDS,
	HAPPENED_CHARACTERS,
	isLookKind,
	type Look,
	type LookChoice,
	type LookWants,
	looksIn,
	MATTERS_CHARACTERS,
	MOST_CHOICES,
} from "../../mesh/looks/looks.ts";
import { looksToSay, MOST_LOOKS_SAID } from "../../mesh/presence-looks.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { type KeptWant, standingWants } from "../session/kept-wants.ts";
import { writeWhole } from "../write-whole.ts";
import type { WaitingHandover } from "./arrived-wants.ts";
import { messageOf } from "./message.ts";
import { earlierSessions } from "./session-logs.ts";

/**
 * The most looks a done file names and an arrival keeps: as many as a
 * presence says. What that gives: a done file a session with a
 * thousand looks wrote costs its reader no more than one with a few.
 * What it costs: the older ones past it stay on the machine left,
 * where a pick of his finds no session to take it.
 */
export const LOOKS_ALONG = MOST_LOOKS_SAID;

/**
 * How many logs back a session's line of them is followed for the
 * sessions it carries on from. What that gives: a carry reads no more
 * headers than that, however long its session has run, and a line of
 * logs a damaged header turned back on itself ends. What it costs: a
 * look pointed more rollovers ago than that stays on the machine left;
 * a log rolls over once it holds 32 MB (../session/rollover.ts), so
 * that is two gigabytes of log back.
 */
export const LOGS_BACK = 64;

/**
 * The most characters of one look as its file holds it. What that
 * gives: no done file lays a file of any size in the folder every
 * session's clock reads each minute, and no file of that folder, which
 * any session can write, fills or keeps back its session's done file:
 * a carry names none past it either. What it costs: none of a look as
 * `show_person` keeps one, which runs to a few hundred.
 */
const LOOK_CHARS = 16_000;

/**
 * What no word of an arriving look may hold: a control character, a
 * line or paragraph break, or a character that takes no place on a
 * line, as the marks that turn the direction of text, the joiners and
 * spaces of no width, the tag characters and the variation selectors
 * do. What that gives: a word he reads is the word its session's
 * agent reads once he picks it. What it costs: a look whose words
 * hold a joined emoji, or one drawn by a selector, stays behind.
 */
const UNDRAWN =
	/\p{Cc}|\p{Cf}|\p{Zl}|\p{Zp}|[\ufe00-\ufe0f]|[\u{e0100}-\u{e01ef}]/u;

/**
 * The name every look has: sixteen digits of a hash, in small letters
 * (`lookId`, ../../mesh/looks/looks.ts). What holding an arriving id
 * to it gives: a done file names no path, no hidden file and, on a
 * disk that folds case, no other look's file by its name in capitals.
 * What it costs: none of a look `show_person` kept.
 */
const LOOK_ID = /^[0-9a-f]{16}$/;

/** A done file as it may name its session's standing looks. */
export interface LookingHandover extends WaitingHandover {
	readonly looks?: unknown;
}

/** Where an arrival's looks are kept, as arriving has it. */
export interface ArrivingLooks {
	/** The scratch of the quest arrived for, which its id names. */
	readonly scratch: string;
	/** The looks folder to keep them in; this machine's by default. */
	readonly looksInto?: string;
	/** Told once what isn't kept, and why. */
	readonly wantsLeft?: (why: string) => void;
}

/** Where what a session has standing is read, each given in tests. */
export interface StandsFrom {
	/** Where its kept wants are read; this machine's state by default. */
	readonly wantsFrom?: string;
	/** Its machine's looks folder; this machine's own by default. */
	readonly looksFrom?: string;
}

/** This machine's looks folder, as the mesh extension names it. */
const looksDir = (): string => stateDir("looks");

/** Whether `look` stands on the person's list, unopened or opened. */
const stands = (look: { readonly state?: unknown }): boolean =>
	look.state === "waiting" || look.state === "opened";

/**
 * The looks `session` itself has standing in `from`, the newest
 * {@link LOOKS_ALONG} of them and the newest first, for its carry to
 * name; nothing where none stands, so its done file says nothing of
 * them. One a session its `log` descends from pointed is its own too,
 * and is named for `session`; with no log given, or one that names no
 * parent, only those kept under its id are.
 */
export function looksAlong(
	session: string,
	from: string = looksDir(),
	log?: string,
): Look[] | undefined {
	const earlier = new Set(earlierSessions(log, LOGS_BACK));
	const pointed = (look: Look): boolean =>
		look.session === session || earlier.has(look.session);
	const own = looksIn(from)
		.filter((look) => pointed(look) && stands(look))
		.map((look) => (look.session === session ? look : { ...look, session }))
		.filter((look) => JSON.stringify(look).length <= LOOK_CHARS);
	return own.length > 0 ? own.slice(0, LOOKS_ALONG) : undefined;
}

/**
 * What `session` has standing for its person, for its carry to name;
 * `log` is its own, whose line says which sessions it carries on from.
 */
export function standsAlong(
	session: string,
	from: StandsFrom,
	log?: string,
): {
	readonly wants: readonly KeptWant[] | undefined;
	readonly looks: readonly Look[] | undefined;
} {
	return {
		wants: standingWants(session, from.wantsFrom),
		looks: looksAlong(session, from.looksFrom, log),
	};
}

/** Whether no word anywhere in `value` holds what a list wouldn't draw. */
function drawnWhole(value: unknown): boolean {
	if (typeof value === "string") return !UNDRAWN.test(value);
	if (Array.isArray(value)) return value.every(drawnWhole);
	if (!isRecord(value)) return true;
	return Object.entries(value).every(
		([name, part]) => !UNDRAWN.test(name) && drawnWhole(part),
	);
}

/** Whether `entry` has the parts every look has, and stands. */
function isStandingLook(entry: unknown): entry is Look {
	return (
		isRecord(entry) &&
		entry.v === 1 &&
		typeof entry.id === "string" &&
		typeof entry.at === "string" &&
		typeof entry.session === "string" &&
		isLookKind(entry.kind) &&
		typeof entry.target === "string" &&
		typeof entry.title === "string" &&
		typeof entry.why === "string" &&
		stands(entry)
	);
}

/** How many words `text` runs to. */
const wordsIn = (text: string): number =>
	text.split(/\s+/).filter((word) => word !== "").length;

const isWords = (part: unknown): part is string => typeof part === "string";

const isTime = (part: unknown): boolean =>
	isWords(part) && !Number.isNaN(Date.parse(part));

const isFollows = (part: unknown): boolean =>
	part === undefined || isWords(part);

/** Whether `part` is a choice as `show_person` keeps one. */
const isChoice = (part: unknown): boolean =>
	isRecord(part) &&
	isWords(part.label) &&
	part.value === part.label &&
	wordsIn(part.label) <= CHOICE_WORDS &&
	isFollows(part.follows);

/** Whether `part` is at most as many choices as a look offers. */
const isChoices = (part: unknown): boolean =>
	Array.isArray(part) && part.length <= MOST_CHOICES && part.every(isChoice);

/** Whether `part` is what a look wants back, as its second form says. */
const isWants = (part: unknown): boolean =>
	isRecord(part) &&
	(part.words === undefined || typeof part.words === "boolean") &&
	(part.choices === undefined ||
		(Array.isArray(part.choices) &&
			part.choices.length <= MOST_CHOICES &&
			part.choices.every(
				(one) => isRecord(one) && isWords(one.label) && isWords(one.follows),
			)));

/**
 * What each part of a look beyond those every look has must be where
 * an entry says it at all: its kind, and `show_person`'s own bounds
 * on the parts a list lays out in a place of their own, the choices,
 * what happened, why it matters and the act
 * (../../mesh/looks/looks.ts). What they give: none of those runs
 * past its place here. What they cost a look it wrote: none. A
 * title, a why, an ask and what follows a choice are held to no
 * length but {@link LOOK_CHARS}: they are said to the carried
 * session's person and its own agent, whose whole log the same done
 * file names.
 */
const PARTS: Readonly<Record<string, (part: unknown) => boolean>> = {
	ask: isWords,
	choices: isChoices,
	happened: (part) => isWords(part) && part.length <= HAPPENED_CHARACTERS,
	matters: (part) => isWords(part) && part.length <= MATTERS_CHARACTERS,
	act: (part) => isWords(part) && wordsIn(part) <= ACT_WORDS,
	wants: isWants,
	asks: (part) => typeof part === "boolean",
	expiresAt: isTime,
	thread: isWords,
	raised: (part) => Number.isInteger(part),
	openedAt: isTime,
};

/** Whether every further part `entry` says is one a look may hold. */
function wellMade(entry: { readonly [part: string]: unknown }): boolean {
	return Object.entries(PARTS).every(
		([name, holds]) => entry[name] === undefined || holds(entry[name]),
	);
}

/** `choice` with the parts a choice has, and no other. */
function ownChoice(choice: LookChoice): LookChoice {
	const { value, label, follows } = choice;
	return { value, label, ...(follows === undefined ? {} : { follows }) };
}

/** `wants` with the parts it has, and no other. */
function ownWants(wants: LookWants): LookWants {
	const choices = wants.choices?.map(({ label, follows }) => ({
		label,
		follows,
	}));
	return {
		...(choices === undefined ? {} : { choices }),
		...(wants.words === undefined ? {} : { words: wants.words }),
	};
}

/** `name: part` where `part` says anything. */
function said<Name extends string, Part>(
	name: Name,
	part: Part | undefined,
): Partial<Record<Name, Part>> {
	const kept: Partial<Record<Name, Part>> = {};
	if (part !== undefined) kept[name] = part;
	return kept;
}

/**
 * The parts of `look` that say whose it is, as the session carried
 * for `quest` would have them: the cell its id gives, its quest only
 * where that is the one arrived for, and its address only where that
 * is its own or that quest's. Where the done file says another quest
 * than the one arrived for, it keeps no quest and its own address
 * alone.
 */
function ownedBy(look: Look, quest: string | undefined): Partial<Look> {
	const cell = sessionAddress(look.session);
	const own = quest === undefined ? [cell] : [cell, questAddress(quest)];
	return {
		...said(
			"address",
			own.find((address) => address === look.address),
		),
		cell,
		...said("quest", look.quest === quest ? quest : undefined),
	};
}

/** What `look` is about, only where it says the look's own. */
function ownAbout(look: Look): Partial<Look> {
	const { kind, target, title } = look;
	const about = look.about;
	const own =
		isRecord(about) &&
		about.kind === kind &&
		about.target === target &&
		about.title === title;
	return own ? { about: { kind, target, title } } : {};
}

/**
 * `look` as a record of a look's own parts and no other, whose it is
 * held to the session carried for `quest`. Its caller has held every
 * part to {@link wellMade}.
 */
function ownRecord(look: Look, quest: string | undefined): Look {
	return {
		v: 1,
		id: look.id,
		at: look.at,
		session: look.session,
		...ownedBy(look, quest),
		kind: look.kind,
		target: look.target,
		title: look.title,
		why: look.why,
		...said("ask", look.ask),
		...said("choices", look.choices?.map(ownChoice)),
		...said("happened", look.happened),
		...said("matters", look.matters),
		...said("act", look.act),
		...said(
			"wants",
			look.wants === undefined ? undefined : ownWants(look.wants),
		),
		...ownAbout(look),
		...said("asks", look.asks),
		...said("expiresAt", look.expiresAt),
		...said("thread", look.thread),
		...said("raised", look.raised),
		state: look.state,
		...said("openedAt", look.openedAt),
		...said("openedBy", look.openedBy === "word" ? look.openedBy : undefined),
		...said("copy", copyFrom(look.copy)),
	};
}

/**
 * `entry` as the look of `session` it is, or nothing: a standing look
 * of that session's own, named as a file of the folder is, no longer
 * than a look, one a presence would say across machines, drawn whole
 * and saying no more than a look may; kept as a record of a look's
 * own parts, whose it is held to the session carried for `quest`.
 */
function carriedLook(
	entry: unknown,
	session: string,
	quest: string | undefined,
): Look | undefined {
	try {
		if (!isStandingLook(entry) || entry.session !== session) return undefined;
		if (!LOOK_ID.test(entry.id)) return undefined;
		if (JSON.stringify(entry).length > LOOK_CHARS) return undefined;
		if (!(drawnWhole(entry) && wellMade({ ...entry }))) return undefined;
		const across = looksToSay([entry]);
		return across?.some((one) => one.id === entry.id)
			? ownRecord(entry, quest)
			: undefined;
	} catch {
		// What can't be read is no look; the rest are still weighed.
		return undefined;
	}
}

/** What becomes of a look that isn't kept, as each line ends. */
const STAYS =
	"A look not kept here is not on his list here, and his pick of it on the machine it left reaches no session that holds it, until the session points at it again.";

/** `count` with `one` or `many` after it. */
const counted = (count: number, one: string, many: string): string =>
	`${count} ${count === 1 ? one : many}`;

/** `count why`, or nothing where there is none of it. */
const reason = (count: number, why: string): string[] =>
	count > 0 ? [`${count} ${why}`] : [];

/** How one look a done file names fared here: kept, or why it wasn't. */
type Fared = "kept" | "unread" | "anothers" | { readonly unwritten: string };

/** The session an arrival is of and the quest it is for, if any. */
interface Carried {
	readonly session: string;
	readonly quest: string | undefined;
}

/**
 * Whether the arriving look of `carried` may be written over `stood`,
 * the look its folder holds under the same name: the session's own,
 * or one of its quest's that no longer stands. A done file says any
 * name, so another quest's look is never its to write over, standing
 * or not: what he answered of it stays as he answered it.
 */
const givesWay = (stood: Look, carried: Carried): boolean =>
	stood.session === carried.session ||
	(!stands(stood) &&
		carried.quest !== undefined &&
		stood.quest === carried.quest);

/**
 * Keeps `entry` in `dir` where it is a look of the session `carried`
 * and what the folder holds under its name gives way to it, as `here`
 * holds what the folder held; answers how it fared.
 */
function keepOne(
	entry: unknown,
	carried: Carried,
	dir: string,
	here: ReadonlyMap<string, Look>,
): Fared {
	const look = carriedLook(entry, carried.session, carried.quest);
	if (look === undefined) return "unread";
	const stood = here.get(look.id);
	if (stood !== undefined && !givesWay(stood, carried)) return "anothers";
	try {
		writeWhole(
			join(dir, `${look.id}.json`),
			`${JSON.stringify(look, null, 2)}\n`,
		);
		return "kept";
	} catch (error) {
		// The others are still tried; this one is said with what stopped it.
		return { unwritten: messageOf(error) };
	}
}

/**
 * The quest `handover` arrives for in `scratch`, or none: the quest
 * the scratch is named by, only where the done file says the same.
 * A done file is held to the quest it arrives in, as the READMEs it
 * brings are (arrive.ts): else it could say another quest and bring
 * a look any session of that quest would take his pick of.
 */
function questArrivedFor(
	handover: LookingHandover,
	scratch: string,
): string | undefined {
	const quest = basename(scratch);
	return quest === handover.quest ? quest : undefined;
}

/**
 * Keeps the looks `handover` names as its session's own in the looks
 * folder `arriving` names, this machine's where it names none, each
 * under its id. Its caller has held the done file to the session
 * asked to arrive. Of the first {@link LOOKS_ALONG} it names, one
 * that is no standing look of that session a list here could open is
 * passed over, and so is one whose name another session's look
 * stands under here, or another quest's look lies under, standing or
 * not. A look's name is its quest's at what it opens
 * (../../mesh/looks/looks.ts), so one of the same name that no longer
 * stands here, an earlier session of the quest's or the session's own
 * from an earlier stay, is written over, the done file being the later
 * word. One that can't be written keeps none of the others back. What
 * isn't kept is told once, counted by why, a failed write with what
 * the first of them said; nothing is thrown: the arrival is whole
 * without them.
 */
export function keepArrivedLooks(
	handover: LookingHandover,
	arriving: ArrivingLooks,
): void {
	const named = handover.looks;
	if (!Array.isArray(named) || named.length === 0) return;
	const dir = arriving.looksInto ?? looksDir();
	const here = new Map(looksIn(dir).map((look) => [look.id, look]));
	const carried = {
		session: handover.session,
		quest: questArrivedFor(handover, arriving.scratch),
	};
	const fared = named
		.slice(0, LOOKS_ALONG)
		.map((entry) => keepOne(entry, carried, dir, here));
	const count = (how: Fared): number =>
		fared.filter((one) => one === how).length;
	const kept = count("kept");
	if (kept === named.length) return;
	const unwritten = fared.flatMap((one) =>
		typeof one === "string" ? [] : [one.unwritten],
	);
	const whys = [
		...reason(
			count("unread"),
			"read as no standing look of its own that a list here could open",
		),
		...reason(
			count("anothers"),
			"stood here already for another session under the same name",
		),
		...reason(unwritten.length, `couldn't be written (${unwritten[0]})`),
		...reason(
			Math.max(0, named.length - LOOKS_ALONG),
			`came after the first ${LOOKS_ALONG}, the most read`,
		),
	];
	arriving.wantsLeft?.(
		`Of the ${counted(named.length, "look", "looks")} its done file says session ${handover.session} has standing on its person's list, ${counted(kept, "is", "are")} kept here and ${counted(named.length - kept, "is", "are")} not: ${whys.join("; ")}. ${STAYS}`,
	);
}
