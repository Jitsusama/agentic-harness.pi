/**
 * What away mode says, in one place so the wording can be read whole.
 *
 * Everything here is said by the harness as itself, never in the
 * person's voice, and refers to them as "the user".
 */

import { titleSaid } from "../../lib/guardian/unanswered.ts";
import type { HeldCall, Return } from "../../lib/internal/away/state.ts";

/**
 * What the model is told of a held call it asked to take back: that it
 * waits on the person no longer, or, where none went by the number,
 * which are still held.
 */
export function takenBackSaid(
	id: number,
	taken: HeldCall | undefined,
	held: readonly HeldCall[],
): string {
	if (!taken) {
		const still =
			held.length > 0
				? `Held: ${held.map((one) => `#${one.id} (${titleSaid(one.title)})`).join(", ")}.`
				: "Nothing is held.";
		return `⊘ No held call goes by #${id}. ${still}`;
	}
	return `Took back #${taken.id} (${titleSaid(taken.title)}): it waits on the user no longer, and the call was not made. They are still told of it when they are back.`;
}

/** What the model is told when a take-back is asked beside something else. */
export const TAKE_BACK_ALONE =
	"⊘ withdraw takes back one held call and does nothing else: call away with withdraw alone, then again for the rest. Nothing was changed.";

/** Said on a room where the person's leave is said for their own machine. */
const SAID_HOME =
	"It says so for the user's own machine to take up within about a minute, which the other sessions follow.";

/** What the model is told when an absence starts. */
export function awayNow(
	goal: string | undefined,
	already: boolean,
	alone = false,
	crossed = false,
): string {
	const alones = crossed
		? `Away mode is on in this session. ${SAID_HOME}`
		: "Away mode is on, in this session alone: the others here follow the user's own machine.";
	const on = alone
		? alones
		: "Away mode is on, for every session on this machine.";
	const was = crossed
		? `Away mode was already on. ${SAID_HOME}`
		: "Away mode was already on.";
	return [
		already ? was : on,
		goal ? `Goal: ${goal}` : "",
		"Until the user is back, nothing waits on them: a blocking approval is held for their return instead of opening a panel (nothing is sent), and ask takes your recommendation.",
		"Keep working towards the goal. End a run only with a last line starting `Done:` when it is met, `Blocked:` naming what needs the user, or `Waiting:` naming the peer, job or time everything left waits on when nothing needs the user, once nothing within your reach is left; any other ending is sent back to you.",
		"Make reversible choices yourself and say what you chose. Do not look for a way round a held gate. A line the user types ends away mode in this session alone; when they say they are back, call away with back set.",
	]
		.filter(Boolean)
		.join("\n");
}

/**
 * How the person came back: in this session alone, by saying so to the
 * whole machine, or in another window; or `unsaid`, where they never
 * left and the session went away by itself; or `home`, where a call
 * nobody's line began sent a room's seat away and their own machine
 * says they are here.
 */
export type ReturnHow =
	| "alone"
	| "everywhere"
	| "elsewhere"
	| "unsaid"
	| "home";

const OPENINGS: Record<ReturnHow, (since: string) => string> = {
	alone: (since) =>
		`The user is back in this session; away mode has ended here (it began ${since}). Every other session stays away until they run /away off or say they are back, when you call away with back. Deal with what they said first.`,
	everywhere: (since) =>
		`The user is back; away mode has ended (it began ${since}). Deal with what they said first.`,
	elsewhere: (since) =>
		`The user is back at the machine (they said so in another window); away mode has ended here too (it began ${since}).`,
	unsaid: (since) =>
		`Away mode has ended here (it began ${since}): this session went away by itself as it started, because of the machine it runs on, and the user never said they left. What needs them is asked of them again.`,
	home: (since) =>
		`Away mode has ended here (it began ${since}): a call began it in a run no line of the user's began or joined, and their own machine says they are here. They typed nothing in this session. What needs them is asked of them again.`,
};

/** What the model is told when it passes on that the person is back. */
export const BACK_EVERYWHERE =
	"Away mode has ended on every session on this machine. Deal with what the user said first.";

/** Said when this session's word reached no other: no window, or no write. */
export const BACK_HERE_ONLY =
	"Away mode has ended in this session, but the others on this machine couldn't be told. Deal with what the user said first.";

/** Said on a room, whose seats hear of it from the person's own machine. */
export const BACK_THIS_SEAT =
	"Away mode has ended in this session, and the user's own machine is told they are back, which it takes up within about a minute where they left it; each other session follows that machine. Deal with what the user said first.";

/** Said on a room where no line or command of theirs was behind the word. */
export const BACK_SEAT_ALONE =
	"Away mode has ended in this session. No other was told: each session on this machine follows the user's own machine. Deal with what the user said first.";

/**
 * Said on a room where the model passes on a return the person never
 * typed there, of an absence a call began in a run no line of theirs
 * was in, and their own machine marks them here. That mark says only
 * that they never said there that they left, which is enough to end
 * an absence nobody said, and not one of their own.
 */
export const BACK_AS_HOME =
	"Away mode has ended in this session: a call began it in a run no line of the user's began or joined, they typed nothing here since, and their own machine says they are here, which this session agrees with. No other was told: each session on this machine follows the user's own machine.";

/**
 * Said on a room where the model passes on a return to a seat that is
 * not away and that the person hasn't typed in since it came back.
 */
export const BACK_SEAT_NOT_AWAY =
	"This session is not away, so nothing was ended and no other was told: each session on this machine follows the user's own machine.";

/**
 * Said on a room where the model passes on a return the person never
 * typed there, of an absence a call began in a run no line of theirs
 * was in, and their own machine doesn't mark them here, with what the
 * seat's node said of the mark: `away`, null where it holds none,
 * undefined where it gave no word that reads, asked or not. The
 * absence is kept since a call held for them would else wait on
 * someone who is not there. It invites no second call: the model
 * says they are back when they say so, and not to learn the mark.
 */
export function backUntypedOnRoom(home: "away" | null | undefined): string {
	let why = "this machine's node gave no word of what their own machine says";
	if (home === "away") why = "their own machine says they left";
	if (home === null) {
		why = "this machine's node holds no word from the user's own machine";
	}
	return `Away mode stays on: the user has typed nothing in this session since they left, and ${why}, so their return can't be taken from here. It ends with a line they type here or /away off, or by itself once their own machine says, after this, that they are here.`;
}

/**
 * Said when the model passes on a return the person never typed here:
 * a line it read elsewhere is no one's word that they are back.
 */
export const BACK_UNTYPED =
	"Away mode stays on: the user has typed nothing in this session since they left, so their return can't be taken from here. Only a line they type, or /away off, ends it.";

/**
 * Said when the machine's word can't be read: it may hold an absence
 * begun after any line typed here, which saying they are back would end.
 */
export function backUnread(path: string): string {
	return `The machine's away word at ${path} can't be read, so whether any session is still away can't be told, and none was told the user is back. A line the user types ends away mode in the session it is typed in. /away off tries to rewrite the word; if it can't, what is at that path has to be removed, then /away off run again, or the others stay away.`;
}

/** Said in the void when a bare /away can't tell whether the machine is away. */
export function voidUnread(path: string): string {
	return `The machine's away word at ${path} can't be read, so whether the others are away can't be told, and nothing was changed. To end the absence, run /away off; if it can't rewrite the word, remove what is at that path and run /away off again. To leave instead, do the same, then run /away.`;
}

/** Said in the void, which stays at hand while the rest of the machine is away. */
export const VOID_AWAY =
	"Every other session on this machine is now away. This one, the void, stays at hand to talk, and away mode never holds anything here.";

/** Said in the void when its word reached no other session. */
export const VOID_UNTOLD =
	"Away mode is not on: the other sessions on this machine couldn't be told. This one, the void, stays at hand either way.";

/**
 * What the model is told once the person is back: what was held and
 * what was decided for them. Undefined when nothing waited.
 *
 * `elsewhere` is for a session that learns of the return because the
 * person said they are back in another window: they said nothing here,
 * so there is nothing of theirs to deal with first.
 */
export function returnMessage(
	back: Return,
	how: ReturnHow = "everywhere",
): string | undefined {
	const nothingWaited = back.held.length === 0 && back.decided.length === 0;
	// Here alone, the model must know the rest of the machine is still away.
	if (nothingWaited && how !== "alone") return undefined;
	const lines = [OPENINGS[how](back.since)];
	if (back.held.length > 0) {
		lines.push(
			"",
			"Held while they were away, and not sent:",
			...back.held.map((call) => `- #${call.id} ${call.title} (${call.guard})`),
			"Nothing here is approved. If one is still wanted, make the call again and they will be asked in its own panel.",
		);
	}
	if (back.decided.length > 0) {
		lines.push(
			"",
			"Decided without them:",
			...back.decided.map(
				(d) =>
					`- ${d.question} → ${d.answer} (${d.by === "recommendation" ? "your recommendation" : "your call"})`,
			),
			"Tell them about any of these that they would want to revisit.",
		);
	}
	return lines.join("\n");
}

/**
 * Departures said in the first person and in the present, so a pasted
 * log saying "while I was sleeping" does not read as one.
 */
const DEPARTURES = [
	/\bi(?:'m| am)\s+(?:going|heading|off)\s+(?:to\s+)?(?:bed|sleep|out|offline|away|home)\b/i,
	/\b(?:going|heading|off)\s+to\s+(?:bed|sleep)\b/i,
	/\bi(?:'ll| will)\s+be\s+(?:away|out|gone|offline|afk|back)\b/i,
	/\bwhile\s+i(?:'m| am)\s+(?:away|out|gone|asleep|sleeping|offline)\b/i,
	/\b(?:work|keep\s+(?:going|working))\s+(?:unattended|overnight)\b/i,
	/\b(?:afk|brb)\b/i,
];

/** Whether a typed message reads like the person saying they are leaving. */
export function readsLikeDeparture(text: string): boolean {
	return DEPARTURES.some((pattern) => pattern.test(text));
}

/**
 * The hint added to a turn whose message reads like a departure. The
 * harness does not decide; the model reads the message in context.
 */
export const DEPARTURE_HINT =
	"Harness note: the user's message may say they are leaving. If they are saying so now, call away with their goal in their words before carrying on. If they are quoting, pasting or describing something, ignore this note.";
