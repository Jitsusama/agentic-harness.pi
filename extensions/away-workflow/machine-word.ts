/**
 * What one conversation says of the absence to the rest of the machine,
 * and how it follows what they say (`lib/internal/away/machine.ts`).
 *
 * Leaving and saying they are back are the person's word to the whole
 * machine. A line typed in one window, or a run stopped there, brings
 * back that conversation alone: the person may be answering it from
 * bed, and a stop once taken for Escape (a compaction's) ended every
 * session's absence at once. Lines that prove more than one answer
 * (a sitting of ten minutes at the desk:
 * `lib/internal/away/evidence.ts`) end it on every session, since the
 * word otherwise stood until the person thought to say so.
 *
 * A session the person came back to alone goes away again when they
 * next leave, which they say where they are typing: a session back
 * with them, or the void, which follows no absence itself.
 *
 * A goal goes with the word on a machine one person sits at, where
 * every window they left is theirs.
 *
 * A room, a machine the person works on from afar, keeps no word of
 * its own: a seat there neither writes one nor reads one. It starts
 * and stands as a seat at the person's own machine does, here until
 * that machine says they left, by the mark its node carries
 * (`lib/internal/away/home-mark.ts`); it is never away because of
 * where it runs (Joel, 10 December: "cloud machines and non cloud
 * machines need to be treated the same"). Leaving or coming back said
 * in a room's seat moves that seat alone, since the seats of a room
 * are unrelated work and the person's word for them all is said at
 * home. So that home hears it, a seat says the word in its presence
 * where their command or a line of their own is behind it, dated and
 * with no goal, and home takes it up as its own within a minute
 * (`lib/internal/away/from-seats.ts`; Joel, 11 December, said he was
 * leaving in a room's seat and his machine rang for him nine minutes
 * on). An absence they said in a seat is theirs until home says,
 * later, that they are here, or they type a line in it. One a call
 * began in a run no line of theirs began or joined is nobody's, and
 * the model's word ends it where home, asked then, says they are
 * here, however long ago home wrote so.
 *
 * Two earlier rules are why a room's seat may still hold an absence
 * nobody said. Until 9 December a seat's start wrote the room's word,
 * which sent away the seats the person was typing in ("a number of
 * sessions think i am away, i am not away"), and carried one seat's
 * goal to all: on 7 December a seat was sent back to work, run after
 * run, against an order another had said days before. Until this rule
 * each seat went away alone as it started. Such an absence ends the
 * first time the node says home's mark reads here; a node that holds
 * no mark may not have heard home yet, and ends nothing.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { hosted, sessionKeyOf } from "../../lib/core/session/index.ts";
import {
	backOn,
	deskFor,
	noteTyped,
} from "../../lib/internal/away/evidence.ts";
import {
	type HomeMark,
	wordOfHome,
} from "../../lib/internal/away/home-mark.ts";
import {
	agree,
	isTheVoid,
	type MachineWord,
	machineAwayPath,
	markAsWordStands,
	publishMachineWord,
	readMachineWord,
} from "../../lib/internal/away/machine.ts";
import { onRoom, ROOM_GOAL } from "../../lib/internal/away/room.ts";
import {
	backHereAlone,
	goAway,
	hereAloneFrom,
	isAway,
	snapshot,
} from "../../lib/internal/away/state.ts";
import { isPersonsOwnText } from "../../lib/internal/session/driven.ts";
import {
	firstPromptPending,
	isStartPrompt,
} from "../../lib/internal/session/first-prompt.ts";
import type { PersonWord } from "../../lib/internal/session/person-word.ts";
import type { ReturnHow } from "./messages.ts";

/** End this conversation's absence, saying how the person came back. */
type EndAway = (ctx: ExtensionContext, how?: ReturnHow) => void;

/**
 * The entry a room's session leaves as it lets go of a goal its log
 * doesn't say was said in it, naming the goal, so a session that
 * stopped pursuing an order says in its log where the order went.
 */
export const GOAL_LET_GO_ENTRY = "away-goal-let-go";

/** What a typed line proves of the person, beyond that they typed it. */
interface Proof {
	/** What they did that shows them back at the machine, when it does. */
	readonly back?: string;
	/** What the line lacked to count towards that, to end its notice. */
	readonly lacked?: string;
}

/** The machine's word, as one conversation speaks and follows it. */
export interface MachineVoice {
	/**
	 * Tell every session on the machine the person is away, with `goal`
	 * or this session's own. False when a word was wanted and couldn't
	 * be written, and on a room, whose seats are told nothing by one
	 * another: there it is said for the person's own machine to take
	 * up, with no goal and dated `at`, and only where `crosses`.
	 */
	readonly publishAway: (
		ctx: ExtensionContext,
		goal?: string,
		theirs?: boolean,
		at?: Date,
	) => boolean;
	/**
	 * Whether what the person says in this seat now is said for their
	 * own machine: on a room, in a window of theirs, and with their
	 * word behind it, which is their command (`theirs`) or a line of
	 * their own in the run or waiting to begin one. A call the model
	 * made by itself, in a run a peer's message or a finished job
	 * woke, moves this seat alone. Never off a room.
	 */
	readonly crosses: (ctx: ExtensionContext, theirs?: boolean) => boolean;
	/** Words of the person's own reached this seat from outside its window. */
	readonly spoke: () => void;
	/** A run began in this seat. */
	readonly runStarted: () => void;
	/**
	 * The person is back in this conversation alone, having `done` so.
	 * Nothing on a room, where a run is stopped by more than them.
	 */
	readonly backHere: (ctx: ExtensionContext, done: string) => void;
	/**
	 * A line was typed into this conversation: where the lines typed
	 * since the person left prove them back and the others can be told,
	 * the absence ends on every session, and otherwise in this one
	 * alone. `text` is the line: one nobody at the machine typed is no
	 * proof. On a room it ends this conversation's absence alone, and
	 * only where the person typed it at a window joined to the seat.
	 */
	readonly typedHere: (ctx: ExtensionContext, text: string) => void;
	/**
	 * The person said they are back: end the absence on every session.
	 * False when this session couldn't tell the others: it has no window,
	 * the word couldn't be written, or it is a room's seat, which is
	 * back alone. There it is said for their own machine where
	 * `crosses`, and never for a return home's own mark gave.
	 */
	readonly backEverywhere: (
		ctx: ExtensionContext,
		why: string,
		how?: ReturnHow,
		theirs?: boolean,
	) => boolean;
	/**
	 * Agree with the machine's word as this session starts, and keep
	 * the mark beside it for the rooms that follow this machine. A
	 * room's seat reads no word and starts as it was left: here, unless
	 * it was away.
	 */
	readonly start: (ctx: ExtensionContext) => void;
	/** Do what this session must to agree with the machine's word. */
	readonly follow: (
		ctx: ExtensionContext,
		word: MachineWord | undefined,
	) => void;
	/**
	 * A room's node said what the person's own machine marks: the mark,
	 * or null where it has heard none. The seat agrees with it as a seat
	 * at home agrees with the machine's word, and null leaves it as it
	 * was. An absence an earlier rule began by itself ends once home
	 * says they are here, however long ago it said so. Nothing off a
	 * room.
	 */
	readonly homeSays: (ctx: ExtensionContext, mark: HomeMark | null) => void;
}

/**
 * The machine's word for a conversation that ends its absence by
 * `endAway`; `letGo` is told a goal a room's session held and let go,
 * and `say` what the person said outright in a room's seat, that they
 * left or are back, which its presence carries to their own machine.
 *
 * Only their own word is said. One council on this said a call the
 * model made in a run nobody's line began sent the person's machine
 * away, and one in a seat never away brought it back, so a word
 * crosses only by their command or with a line of their own in the
 * run; and what a seat was left to do is never said, since a goal
 * read from a presence is no order for the sessions of another
 * machine.
 */
export function machineVoice(
	endAway: EndAway,
	letGo: (goal: string) => void = () => {},
	say: (ctx: ExtensionContext, word: PersonWord) => void = () => {},
): MachineVoice {
	// This session's own absence when it has one: one still away was told
	// of no new leave, since a line typed here would have brought it back
	// first, so it says the start it holds and wakes no session that came
	// back alone. The void, never away, says the leave began now.
	const publishAway = (
		ctx: ExtensionContext,
		goal?: string,
		theirs = false,
		at: Date = new Date(),
	) => {
		if (!ctx.hasUI && !hosted()) return false;
		const now = snapshot();
		const said = goal ?? now.goal;
		// A room keeps no word: its seats follow the person's own machine,
		// which hears what they said here through this seat's presence.
		// Dated by its saying, not by an absence this seat was already in.
		if (onRoom()) {
			if (crosses(ctx, theirs)) {
				say(ctx, { mark: "away", since: at.toISOString() });
			}
			return false;
		}
		return publishMachineWord({
			since: now.since ?? new Date().toISOString(),
			...(!hosted() && said !== undefined ? { goal: said } : {}),
		});
	};

	// Unless the machine already says so: that word needs no rewrite, and
	// every rewrite wakes every watching session. No word at all is written
	// over too, since sessions can be away from before the word was shared,
	// and they come back only on hearing it.
	const publishHere = (ctx: ExtensionContext, why: string): boolean => {
		if (!ctx.hasUI && !hosted()) return false;
		if (onRoom()) return false;
		const word = readMachineWord();
		if (word && !word.away) return true;
		return publishMachineWord(
			undefined,
			new Date(),
			machineAwayPath(),
			`${why} in session ${sessionKeyOf(ctx)} at ${ctx.cwd}`,
		);
	};

	/**
	 * When home's mark last said the person left, as this room's seat
	 * heard it: the absence a seat they came back to alone stays back
	 * from, as the machine's is at home.
	 */
	let homeAway: string | undefined;

	/**
	 * Whether a line of the person's own waits to begin a run, and
	 * whether one was in the run under way: theirs whether it joins
	 * that run or begins the next, since which is not known here.
	 */
	const own = { pending: false, inRun: false };

	const spoke = () => {
		own.pending = true;
	};

	const runStarted = () => {
		own.inRun = own.pending;
		own.pending = false;
	};

	const crosses = (ctx: ExtensionContext, theirs = false): boolean =>
		onRoom() &&
		Boolean(ctx.hasUI || hosted()) &&
		(theirs || own.pending || own.inRun);

	const backAlone = (ctx: ExtensionContext, done: string) => {
		const room = onRoom();
		// The machine's absence, not this session's own: they differ when
		// this one went away before the word was shared.
		backHereAlone(room ? homeAway : readMachineWord()?.away?.since);
		endAway(ctx, "alone");
		ctx.ui.notify(
			room
				? `Away mode ended in this session: you ${done}. It moves no other session.`
				: `Away mode ended in this session: you ${done}. The others stay away until /away off.`,
			"info",
		);
	};

	const backHere = (ctx: ExtensionContext, done: string) => {
		// A room's run is stopped by its node and its peers too, so a stop
		// there says nothing of the person. A line they typed does
		// (`typedHere`), and so does saying they are back.
		if (onRoom()) return;
		backAlone(ctx, done);
	};

	/**
	 * Whether a line read on a room is one the person typed at a window
	 * joined to its seat. A room's brief is handed to pi on its command
	 * line and comes through the same door, which ended two lanes'
	 * absence before it began (HBZALA, 3 December); a steer is a peer's
	 * or the machine's.
	 */
	const typedOnRoom = (ctx: ExtensionContext, text: string): boolean =>
		Boolean(ctx.hasUI || hosted()) &&
		!firstPromptPending() &&
		!isStartPrompt(text) &&
		isPersonsOwnText(text);

	const backEverywhere = (
		ctx: ExtensionContext,
		why: string,
		how?: ReturnHow,
		theirs = false,
	) => {
		// A room's seat is back alone, and stays back while home's mark
		// still says they left. What they said here goes home through the
		// seat's presence; a return taken from home's own mark is not
		// theirs to send back.
		if (onRoom()) {
			backHereAlone(homeAway);
			if (how !== "home" && crosses(ctx, theirs)) {
				say(ctx, { mark: "here", since: new Date().toISOString() });
			}
		}
		if (isAway()) endAway(ctx, how);
		return publishHere(ctx, why);
	};

	/**
	 * What the lines typed since the person left prove, this one among
	 * them: that they are back, and by what; or no more than this line,
	 * and what it lacked where that is worth telling.
	 */
	const proven = (ctx: ExtensionContext, text: string): Proof => {
		// The void is how they talk to the machine from away.
		if (isTheVoid(ctx.cwd)) return {};
		// A prompt handed in on pi's command line, a sprout's or a spawn's
		// brief and a subagent's task come as typed input too, and nobody
		// at this machine typed them: counted, one real line from bed
		// would then end the absence everywhere.
		if (!ctx.hasUI && !hosted()) return {};
		if (firstPromptPending() || !isPersonsOwnText(text)) return {};
		const word = readMachineWord();
		if (word?.away === undefined) return {};
		const now = new Date();
		// A line typed with nobody at the desk is part of no sitting, or one
		// answer from bed and one at the desk would read as ten minutes
		// there. Said, since a desktop whose mark nothing keeps would
		// otherwise leave the absence standing with no word of why.
		const desk = deskFor(now);
		if (desk === "nobody") {
			return { lacked: ", and nothing marks you at the desk" };
		}
		// Its own cause, since a fresh mark may stand where it can't read.
		if (desk === "untold") {
			return {
				lacked:
					", and this pi was told of no runtime folder to read the desk's mark in",
			};
		}
		try {
			// By when the word was said, not the start it names: a leave said
			// through a session still away keeps that session's start.
			const sitting = noteTyped(sessionKeyOf(ctx), word.at, now);
			return { back: sitting && backOn(sitting, now, desk) };
		} catch {
			// Unwritten or unread, the line proves nothing past this session.
			return { lacked: ", which couldn't be written down" };
		}
	};

	const typedHere = (ctx: ExtensionContext, text: string) => {
		// A room has no desk to prove a sitting at, and no word to tell its
		// other seats by: their line brings back the seat they typed it in.
		if (onRoom()) {
			if (!typedOnRoom(ctx, text)) return;
			spoke();
			if (isAway()) backAlone(ctx, "typed here");
			return;
		}
		const { back: why, lacked = "" } = proven(ctx, text);
		// Told first: where the others can't be, this session is back alone,
		// and must know so and be marked so, or the word still standing
		// sends it away again when it is next read.
		if (why === undefined || !publishHere(ctx, why)) {
			if (isAway()) backHere(ctx, `typed here${lacked}`);
			return;
		}
		if (isAway()) endAway(ctx);
		ctx.ui.notify(
			`Away mode ended on every session: you ${why}. Say so when you leave again.`,
			"info",
		);
	};

	/**
	 * On a room, a goal a session is away with that its log doesn't mark
	 * as said in it is not known to be its own, since a harness before
	 * 8 December handed the room's word's goal to every session there
	 * and marked none: it is let go for the one a room's seat went away
	 * with by itself, and `letGo` is told which. An absence with no
	 * goal is home's or the person's own, and is left as it is.
	 */
	const roomsGoal = () => {
		const { since, goal, goalSaid } = snapshot();
		if (since === undefined || goal === undefined) return;
		if (goal === ROOM_GOAL || goalSaid === true) return;
		goAway(ROOM_GOAL);
		letGo(goal);
	};

	/**
	 * Whether this room's seat is away by an earlier rule and nobody's
	 * word: it holds a goal the person didn't say in it, where an
	 * absence taken from home's mark holds none.
	 */
	const wentByItself = (): boolean => {
		const { since, goal, goalSaid, saidHere } = snapshot();
		return (
			since !== undefined &&
			goal !== undefined &&
			goalSaid !== true &&
			saidHere !== true
		);
	};

	/** Do what `word` asks of this session, sharing its goal or not. */
	const agreeWith = (
		ctx: ExtensionContext,
		word: MachineWord | undefined,
		goalScope: "session" | "machine",
	) => {
		const agreement = agree(
			word,
			{ ...snapshot(), hereFrom: hereAloneFrom() },
			goalScope,
		);
		if (agreement.kind === "go-away") {
			goAway(agreement.goal, new Date(agreement.since));
		} else if (agreement.kind === "come-back") {
			endAway(ctx, "elsewhere");
			ctx.ui.notify("Away mode ended: you are back at the machine.", "info");
		}
	};

	const follow = (ctx: ExtensionContext, word: MachineWord | undefined) => {
		// The void stays at hand, even one restored as away from before
		// it stopped following the machine.
		if (isTheVoid(ctx.cwd)) {
			if (isAway()) endAway(ctx);
			return;
		}
		// A room's seat follows home's mark, and no word kept on the room.
		if (onRoom()) return;
		agreeWith(ctx, word, hosted() ? "session" : "machine");
	};

	const homeSays = (ctx: ExtensionContext, mark: HomeMark | null) => {
		if (!onRoom() || isTheVoid(ctx.cwd)) return;
		const word = mark === null ? undefined : wordOfHome(mark);
		if (word !== undefined) homeAway = word.away?.since;
		// Only home saying they are here ends an absence nobody said: a
		// node that holds no mark may not have heard home yet.
		if (word !== undefined && word.away === undefined && wentByItself()) {
			endAway(ctx, "unsaid");
			ctx.ui.notify(
				"Away mode ended: this session went away by itself as it started, and you never said you left.",
				"info",
			);
			return;
		}
		agreeWith(ctx, word, "session");
	};

	const start = (ctx: ExtensionContext) => {
		const room = onRoom();
		// A machine the person sits at keeps the mark its rooms follow.
		if (!room) markAsWordStands();
		follow(ctx, room ? undefined : readMachineWord());
		if (room && !isTheVoid(ctx.cwd)) roomsGoal();
	};

	return {
		publishAway,
		crosses,
		spoke,
		runStarted,
		backHere,
		typedHere,
		backEverywhere,
		start,
		follow,
		homeSays,
	};
}
