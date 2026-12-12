/**
 * What a guard refused for want of the person's word, kept until
 * their next line, and their yes to it where that line is one.
 *
 * A guard that refuses an act because no line of the person's asks
 * for it keeps the act here and tells them so in their window: that
 * telling is a question, and the next line they type there answers
 * it. A yes is their word for each act then held, and they are told
 * what it took; any other line ends the wait, since they were asked
 * and said something else. Whoever hears what is typed reads it as a
 * yes or not (`review-integration` reads it; this file reads no
 * wording) and says which here. A guard only asks whether a yes
 * stands for the act it is about to refuse.
 *
 * Our council and our security desk read the first cut on
 * 11 December: a yes was their word for all that had been held in
 * twelve hours, whatever they had typed since, so "ok thanks" in the
 * evening merged what a session had tried at noon, and a line that
 * said not to in its own words took nothing back. So a yes answers
 * only what waits as it is typed, and stands for half an hour or
 * until a line of theirs ends it.
 *
 * The telling reaches them only where they sit at that window, and a
 * session with none was promised nothing: Joel, 11 December, "we
 * can't have things waiting on me that i can't interact with". So an
 * act held is a row of the session's own as well ({@link HeldRow}),
 * raised as an approval their launcher lists wherever the session
 * runs. Its yes is named for the act and the change, is their word
 * for that one act alone, where a typed yes takes every act held, and
 * the session is told at once, which starts it on the act. Leaving it
 * leaves it undone, and it is not asked again while it waits. A line
 * they type lowers the rows of what it answers. An act held where no
 * window stands goes by its row alone. A row is answered by a steer,
 * and one is read as an answer only where it claims to be the
 * person's (lib/mesh/steer.ts): a cell's yes is no act at all. None is
 * said in a session started with no person, where the wants say
 * nothing (lib/internal/session/wants.ts). It lives with the
 * process: a session started again holds nothing, raises anew what it
 * tries again, and an answer to a row from before reaches none.
 *
 * Our council read the rows on 12 December. A session with no window
 * parks minutes after its run ends, and its row stood on in what it
 * left behind: their yes woke a session that held nothing, and
 * nothing took it. So a park waits while a row stands
 * ({@link rowsHoldPark}), for half a day at most, after which the row
 * is lowered and the act asked anew when it is next tried. Each row
 * answers to values of its own, so a yes read on one lands on no
 * other; a pick reads nothing of the call that held the act, whose
 * context pi takes away at a reload; and a row says what its yes
 * covers where that is more than its act. A row's yes is taken
 * however long it stood, since it names the act it is for.
 */

import { createHash } from "node:crypto";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	sessionCell,
	sessionKeyOf,
	sessionSlot,
} from "../core/session/index.ts";
import { isParkAsk } from "../internal/session/park.ts";
import {
	oneLine,
	sessionWants,
	type Wants,
} from "../internal/session/wants.ts";

/** How long an act waits for their word before it is asked anew, in ms. */
const HELD_FOR_MS = 12 * 60 * 60 * 1000;

/** How long their yes stands for what it took, in ms. */
const YES_FOR_MS = 30 * 60 * 1000;

/** How a row that holds an act opens. */
const HELD_SAID = "Held for your word: ";

/** How a row's two answers open, by value, before the row's own mark. */
const YES = "yes:";
const LEAVE = "leave:";

/** What a park is refused for while a row stands. */
const ROW_HOLDS = "an act waits on a row for the person's word";

/** How a yes given on a row opens, kept as the line that said it. */
const ROW_LINE = "their yes on its row, ";

/** What the answer that leaves an act undone is called. */
const LEAVE_IT = "Leave It";

/** The session cell keeping how the live load tells a session of a pick. */
const TELLER = "agentic-harness.held-row-teller";

/** An act held for the person's word: said to them as `what`, at `at`. */
interface Held {
	readonly what: string;
	readonly at: number;
	/**
	 * Whether a yes typed in the session's own window takes it: one
	 * does unless this says not, since a build from before rows kept no
	 * word of it and a reload carries what that build held.
	 */
	readonly typed?: boolean;
	/** Set once they left it on its row: no yes typed after takes it. */
	readonly left?: true;
	/** Lowers its row, while one stands. */
	readonly lower?: () => void;
}

/** Their yes: the line that said it, and when. */
interface Yes {
	readonly line: string;
	readonly at: number;
}

interface Wanted {
	readonly held: Map<string, Held>;
	readonly yeses: Map<string, Yes>;
}

function wanted(session: ExtensionContext): Wanted {
	return sessionSlot<Wanted>("pi:held-for-the-persons-word", session, () => ({
		held: new Map(),
		yeses: new Map(),
	}));
}

/** How an act held is put to the person as a row they answer anywhere. */
export interface HeldRow {
	/** What its yes is called: the act and the change, as "Merge a#1". */
	readonly yes: string;
	/** Whether a yes typed in the session's own window takes it too. */
	readonly typed: boolean;
	/** The wants it is raised on: the session's own, unless given. */
	readonly wants?: Wants;
	/** The time a pick is taken at: the clock's, unless given. */
	readonly now?: () => number;
	/** What else its yes covers, as a sentence, where it covers more. */
	readonly more?: string;
}

/**
 * Tell `session` of a pick on a row of its own through `tell`, from
 * now on, as each load does when its session starts: a row outlives a
 * reload, and the load that raised it no longer reaches the session.
 */
export function tellHeldThrough(
	session: ExtensionContext,
	tell: (text: string) => void,
): void {
	sessionCell<(text: string) => void>(TELLER, session).set(tell);
}

/**
 * Raise the row of the act `key`, said as `what` and held since `at`,
 * and answer what lowers it. Its yes is their word for that act from
 * the pick on; leaving it keeps the act held and unasked. The session
 * is told before anything is kept, so a pick it can't be told of
 * changes nothing and the row stands to be answered again. What the
 * pick needs of the session is read here, as the row is raised, since
 * the context of the call that raised it is gone after a reload.
 */
function raiseRow(
	session: ExtensionContext,
	key: string,
	what: string,
	at: number,
	row: HeldRow,
): () => void {
	const now = row.now ?? Date.now;
	const state = wanted(session);
	const teller = sessionCell<(text: string) => void>(TELLER, session);
	const said = `${HELD_SAID}${what}`;
	const named = oneLine(row.yes);
	const mark = createHash("sha256")
		.update(`${key}\n${at}`)
		.digest("hex")
		.slice(0, 12);
	const lower: () => void = (row.wants ?? sessionWants()).raise(
		"approval",
		said,
		new Date(now()),
		{
			choices: [
				{
					value: `${YES}${mark}`,
					label: named,
					description:
						row.more === undefined
							? "It is done at once, on your word for this one act."
							: "It is done at once, on your word for this and what the row says with it.",
				},
				{
					value: `${LEAVE}${mark}`,
					label: LEAVE_IT,
					description: "It stays undone, and the session is told so.",
				},
			],
			take(given) {
				const held = state.held.get(key);
				// A row whose act was since taken, ended or asked anew
				// answers nothing.
				if (held?.lower !== lower) {
					lower();
					return;
				}
				const picked = "value" in given ? given.value : undefined;
				const yes = picked === `${YES}${mark}`;
				// Only its own two answers are read: words, or another
				// row's value, are no answer to this one.
				if (!yes && picked !== `${LEAVE}${mark}`) return;
				const tell = teller.get();
				// No load is there to tell the session, so nothing is kept.
				if (tell === undefined) return;
				tell(
					yes
						? `The person answered the row "${said}" with "${named}": that is their word for ${what}${row.more === undefined ? " and for nothing else" : ""}, so do it now, by the same call as before.${row.more === undefined ? "" : ` ${row.more}`}`
						: `The person answered the row "${said}" with "${LEAVE_IT}": ${what} stays undone. Don't try it again or ask them another way, and carry on with what doesn't wait on it.`,
				);
				if (yes) {
					state.yeses.set(key, {
						line: `${ROW_LINE}"${named}"`,
						at: now(),
					});
					state.held.delete(key);
				} else {
					state.held.set(key, {
						what: held.what,
						at: held.at,
						typed: held.typed !== false,
						left: true,
					});
				}
				lower();
			},
		},
		`A session holds this for your word, since no line you typed asks for it: ${what}. "${named}" is your word for it, good for half an hour, and the session does it at once.${row.more === undefined ? "" : ` ${row.more}`} "${LEAVE_IT}" leaves it undone and tells the session so.`,
	);
	return lower;
}

/**
 * Keep the act `key`, said to the person as `what`, as held for
 * their word since `at`. Answers whether it is newly held, so the
 * caller tells them once: an act asked again while it waits is the
 * same wait, and one that waited half a day is asked anew. With a
 * `row` it is raised as one too, in place of any row it had.
 */
export function noteWanted(
	session: ExtensionContext,
	key: string,
	what: string,
	at: number,
	row?: HeldRow,
): boolean {
	const state = wanted(session);
	const held = state.held.get(key);
	if (held !== undefined && held.at > at - HELD_FOR_MS) return false;
	held?.lower?.();
	const lower =
		row === undefined ? undefined : raiseRow(session, key, what, at, row);
	state.held.set(key, {
		what,
		at,
		typed: row?.typed ?? true,
		...(lower === undefined ? {} : { lower }),
	});
	return true;
}

/**
 * The person typed `line`, a yes or not. A yes is their word for
 * each act held as they type it, and they are told which; any other
 * line ends the wait. Their line also ends each yes before it where
 * it `ends` them: one that begins other work or takes a yes back,
 * not one that speaks to the run a yes began. An act held where no
 * window stands waits on: its row alone answers it.
 */
export function answerWanted(
	session: ExtensionContext,
	yes: boolean,
	line: { text: string; at: number },
	ends: boolean,
): void {
	const state = wanted(session);
	if (ends) state.yeses.clear();
	const took: string[] = [];
	for (const [key, held] of [...state.held]) {
		if (held.typed === false) continue;
		held.lower?.();
		state.held.delete(key);
		if (!yes || held.left || held.at <= line.at - HELD_FOR_MS) continue;
		state.yeses.set(key, { line: line.text, at: line.at });
		took.push(held.what);
	}
	if (took.length > 0) {
		session.ui.notify(`Your yes takes: ${took.join("; ")}.`, "info");
	}
}

/**
 * The line that said the person's yes to the act `key`, while it
 * stands at `now`.
 */
export function yesTo(
	session: ExtensionContext,
	key: string,
	now: number,
): string | undefined {
	const yes = wanted(session).yeses.get(key);
	return yes !== undefined && now - yes.at <= YES_FOR_MS ? yes.line : undefined;
}

/**
 * How an act that goes ahead on their yes says what it went on, to
 * them: the `line` they typed, at `most` of it, or the row they
 * answered, since a row's yes was never typed.
 */
export function wentOn(line: string, most: number): string {
	return line.startsWith(ROW_LINE)
		? `on your yes to its row, ${line.slice(ROW_LINE.length)}`
		: `because you typed: "${line.slice(0, most)}"`;
}

/** Whether the person left the act `key` undone on its row. */
export function leftOnItsRow(session: ExtensionContext, key: string): boolean {
	return wanted(session).held.get(key)?.left === true;
}

/**
 * Whether a row of `state` stands at `now`. One that has waited half
 * a day is lowered and its act forgotten, as one asked again then is
 * asked anew: a session is kept awake for a row no longer than that.
 */
function rowStands(state: Wanted, now: number): boolean {
	let stands = false;
	for (const [key, held] of [...state.held]) {
		if (held.lower === undefined) continue;
		if (held.at <= now - HELD_FOR_MS) {
			held.lower();
			state.held.delete(key);
			continue;
		}
		stands = true;
	}
	return stands;
}

/**
 * What refuses a park of `session` while a row of its stands, given
 * each ask to park (lib/internal/session/park.ts): a parked session
 * is another process when it wakes, which holds nothing, so the
 * answer its row was left standing for would be taken by nothing. A
 * restart, and a park its wake follows at once, go ahead: the session
 * comes back saying its rows afresh. Read once, as the session
 * starts, for the reason {@link raiseRow} reads at the raise.
 */
export function rowsHoldPark(
	session: ExtensionContext,
	now: () => number = Date.now,
): (ask: unknown) => void {
	const state = wanted(session);
	const id = sessionKeyOf(session);
	return (ask) => {
		if (!isParkAsk(ask) || ask.session !== id) return;
		if (ask.restart === true || ask.goesOn === true) return;
		if (rowStands(state, now())) ask.refusals.push(ROW_HOLDS);
	};
}

/** Forget what `session` holds and was told yes to, as it becomes another session. */
export function forgetWanted(session: ExtensionContext): void {
	const state = wanted(session);
	for (const held of state.held.values()) held.lower?.();
	state.held.clear();
	state.yeses.clear();
}
