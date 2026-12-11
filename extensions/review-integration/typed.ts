/**
 * The person's own typed word to post the drafts they were shown.
 *
 * Nothing is posted in the person's name on a change they did not
 * write unless its author is on their list (posting.ts). On 6 December
 * Joel asked a session for "a quality review on each" of two changes by
 * a colleague he would not list, and the rule refused the very reviews
 * he asked for. A first cure had him type a line naming each change
 * and its verdict: "why are you telling me to type commands in
 * windows?". So he says what he would say to a person. Once
 * `review_draft` has rendered a draft in the session's window, a line
 * he then types there that says to post (lib/core/review/posting/posting.ts)
 * lets that draft be published, as it was shown and with the verdict
 * it was shown with, once. He names no change and no verdict. Once
 * it has gone, that word reaches the session's later reviews of the
 * same change for a day, unshown (`Went` in asked.ts).
 *
 * What the program holds to, since the session's own word for any of
 * it would be the model's:
 *
 * - The draft was shown by the tool, in a window: a render in a
 *   session with none, or in a subagent, shows nobody anything. A
 *   draft that has changed since is shown again first, and so is one
 *   whose change has taken commits since. The render names the
 *   verdict and everything else a publish sends.
 * - The line is the last thing he typed here, holds a word that says
 *   to post, and came after the showing; or in the run that showed
 *   it, of a draft that stood when he typed and had been shown in no
 *   form: on 9 December his "post it" came while the batch that
 *   rendered two drafts was still running, was stamped before the
 *   showing, and the reviews waited for it a second time. A showing
 *   in a later run takes a later line, as does a draft he had read
 *   in another form, and one begun after he typed: "go ahead", said
 *   of something else, opens no review written since. A line that
 *   itself says to post a review is the exception: on 10 December
 *   his "land a new review" began the run that wrote the review and
 *   showed it, and the publish waited for a second line, since the
 *   word he gave came before there was a draft. Such a line reaches
 *   a draft the run that reads it shows, where he had read no form
 *   of that draft when he typed: one he had read goes as he read it
 *   or takes a later line, and what a run his line waits behind
 *   writes was written without it, as is what a run another's
 *   words began writes. A draft something was posted of is
 *   forgotten as shown, since a change keeps one draft for every
 *   review of it and the next it holds is another review. A run is
 *   counted by its end, so one pi tried again reads as two, and a
 *   word typed before the retry is asked for again. A later line of
 *   his without one closes it; whether a line with one is a question
 *   or says not to is the session's to read, as a person would.
 * - He is told in his window, as each review goes, which change it
 *   goes on, with which verdict and on which line of his. It is
 *   counted under the publishing guard as let through.
 *
 * Only what a person typed into the session's own window is his line.
 * pi marks a mesh message, a steer, a relay and a host's first words
 * as not its own input. What pi's command line started it with, a
 * message or a file's text, comes through the same door as a typed
 * line, so the first input of a pi started with either is never heard,
 * nor a later word of that command line, where no run has yet started
 * in the process: past that the start prompt has had its turn, as when
 * a session takes this code by a reload. Nothing is heard in a session
 * with no window, in a subagent, under the harness's header or in
 * another's steer, whatever pi calls it. A command of his, opening
 * with a slash or a bang, is said to pi and neither opens nor closes
 * anything. What a session writes itself is never read.
 *
 * A line is used for a draft once the call it lets through tries a
 * send: a send that failed may have landed, and a call that tried none
 * leaves it as it was. `review_draft` runs one call on a draft at a
 * time, so two that ask at once get one post between them. The line
 * lapses after {@link TYPED_FOR_MS}, and it is
 * forgotten, with what was shown, when the session becomes another or
 * pi starts again. A remark sent outside a draft was shown to nobody
 * and goes on no line.
 *
 * The same hearing keeps a line that asks for a review of a change he
 * names, which posts that review with no showing and no word here
 * (asked.ts): this is the way for a review he did not ask for by name.
 *
 * And it keeps his last lines, {@link LINES_MOST} of them for as long
 * as a word stands, for an act he typed for on a change he did not
 * write: an edit, a merge, a comment outside any draft. On 7 December
 * a session refused the edits he had just typed for, as his "to do by
 * hand": "you are NOT allowed to block me from valid work." So a line
 * of his that asks for the act ({@link typedAsk}) lets it go, with no
 * showing and no second word, as often as the act takes, and he is
 * told in his window which line each went on ({@link toldOfLine}).
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { ChangeRef, Verdict } from "../../lib/core/review/index.ts";
import {
	type DraftAsShown,
	headMoved,
	MOVED,
} from "../../lib/core/review/posting/as-shown.ts";
import {
	type Act,
	actAskedFor,
	speaksOfOne,
} from "../../lib/core/review/posting/asked-acts.ts";
import { handedOn } from "../../lib/core/review/posting/handed.ts";
import {
	saysPlainNo,
	saysPlainYes,
	takesItsOwnYes,
	yesKey,
} from "../../lib/core/review/posting/plain-yes.ts";
import {
	changesNamedIn,
	linksPointedAt,
	readsALink,
} from "../../lib/core/review/posting/pointed.ts";
import {
	asksToPost,
	asksToPostAReview,
	reviewsAskedFor,
	reviewsTakenBack,
	takesEveryReviewBack,
} from "../../lib/core/review/posting/posting.ts";
import { hosted, sessionSlot } from "../../lib/core/session/index.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import {
	forgetTypedLines,
	keepTypedLine,
} from "../../lib/guardian/typed-lines.ts";
import {
	answerWanted,
	forgetWanted,
	yesTo,
} from "../../lib/guardian/wanted.ts";
import { startWordsOf } from "../../lib/internal/automated.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { isPersonsOwnText } from "../../lib/internal/session/driven.ts";
import {
	startPrompts,
	startWords,
} from "../../lib/internal/session/first-prompt.ts";
import { firstPromptSlot } from "../../lib/internal/session/first-prompt-slot.ts";
import { keepTypedStart } from "../../lib/internal/session/started-ask.ts";
import {
	isOthersSteerText,
	isProgramsLineAsPerson,
} from "../../lib/mesh/steer-whose.ts";
import {
	offerTypedClaim,
	type TypedClaim,
	typedClaimOf,
} from "../../lib/mesh/typed-claim.ts";
import { SETTLED_OPENS } from "../../lib/mesh/waiting.ts";
import {
	forgetAsks,
	hasPersonsWindow,
	noteAsk,
	noteRunEnd,
	noteSendFailed,
	noteStartedAsk,
	noteWentOnWord,
	pointedAt,
	wordsEnded,
} from "./asked.ts";
import {
	begunByOthers,
	noteBegun,
	noteNamed,
	noteRunOver,
	noteTaken,
	noteWaiting,
} from "./begun.ts";

/** How long a typed word stands: a working day's review, not a week's. */
const TYPED_FOR_MS = 12 * 60 * 60 * 1000;

/** How many of his lines are kept to find an ask for an act among. */
const LINES_MOST = 20;

/** The most of his line said back, so a long one doesn't fill a notice. */
const LINE_MOST = 200;

/** The last thing the person typed to the session. */
interface Line {
	/** What he typed, less the space around it. */
	readonly text: string;
	/** Whether it holds a word that says to post. */
	readonly asks: boolean;
	/** Whether it is a yes and nothing else: a word for what he was shown. */
	readonly plain?: boolean;
	/**
	 * Whether it says to post a review. A record a build before this
	 * one kept has none, and is read as not saying so.
	 */
	readonly ofAReview?: boolean;
	/** When it was typed. */
	readonly at: number;
	/** How many showings there had been here when it was typed. */
	readonly order: number;
	/**
	 * The last run it reaches a showing in: the one it was typed in or
	 * began, counted by the runs ended here before it. A record a build
	 * before this one kept has none, and reaches no later showing.
	 */
	readonly reaches?: number;
	/**
	 * The drafts that stood when it was typed and had been shown in no
	 * form: the ones a showing later in its run is reached in. A draft
	 * he had read in another form, or one begun after he typed, takes
	 * a line typed since its showing.
	 */
	readonly unseen?: ReadonlySet<string>;
	/**
	 * The drafts he had been shown in some form when it was typed: a
	 * line that says to post a review is about what he read of them,
	 * and reaches no other form. A record a build before this one kept
	 * has none, and held no line that said to post a review either.
	 */
	readonly read?: ReadonlySet<string>;
	/** The drafts a call has tried a send of on it. */
	readonly used: Set<string>;
}

/** A line the person typed, as it is kept to find an ask for an act in. */
interface Typed {
	readonly text: string;
	readonly at: number;
	/** Set where it is the words of a start they asked, typed in no window. */
	readonly start?: true;
	/**
	 * The change each act went on first, where the line spoke of one
	 * change and named none: it goes on no other.
	 */
	went?: Partial<Record<Act, { key: string; label: string }>>;
}

/** What a session has shown its person, and heard them type last. */
interface Heard {
	/**
	 * Each draft the tool rendered here: as what, which showing it was,
	 * and in which run, counted by the runs ended here before it.
	 */
	shown: Map<
		string,
		{ mark: string; order: number; run?: number; head?: string }
	>;
	/** How many runs have ended here. */
	runs?: number;
	/** Each draft that has held something here, by its id. */
	drafted?: Set<string>;
	/** The last line the person typed here, whatever it said. */
	last?: Line;
	/**
	 * The lines the person typed here, oldest first, the newest
	 * {@link LINES_MOST}. A record a build before this one kept has
	 * none, and is read as holding its last line alone.
	 */
	lines?: Typed[];
	/** How many showings there have been, to tell a line's place among them. */
	order: number;
	/** What the command line started pi with, until each has passed. */
	start?: { first: boolean; later: string[] };
	/**
	 * What a start this session makes hands on of the newest line typed
	 * here: none where that line asks a review of no change.
	 */
	claim?: TypedClaim;
}

/** What `session` has heard and shown, kept for its life in this process. */
function heard(session: ExtensionContext): Heard {
	// Named anew with its shape: a session reloaded from a build that
	// kept another record under an old name starts this one empty, and
	// never reads that one as this.
	return sessionSlot<Heard>("pi:review-shown-and-typed", session, () => ({
		shown: new Map(),
		order: 0,
	}));
}

/** The lines `state` keeps, made of its last where an older build kept it. */
function linesOf(state: Heard): Typed[] {
	state.lines ??=
		state.last === undefined
			? []
			: [{ text: state.last.text, at: state.last.at }];
	return state.lines;
}

/**
 * Whether this input, which pi calls its own, is what its command line
 * started it with: the first input of a pi started with a message or a
 * file, and each later message once. A host hands a conversation its
 * first words itself, marked as such.
 */
function isStartPrompt(state: Heard, text: string): boolean {
	if (hosted()) return false;
	if (state.start === undefined) {
		// Loaded into a pi whose first prompt has had its run, as a reload
		// onto this is, nothing typed from here on is its command line's.
		const given = firstPromptSlot().ran
			? { first: false, later: [] }
			: startPrompts();
		state.start = { first: given.first, later: [...given.later] };
		if (given.first) return true;
	}
	const at = state.start.later.indexOf(text);
	if (at < 0) return false;
	state.start.later.splice(at, 1);
	return true;
}

/**
 * What a start `ctx`'s session makes now hands on of the line its
 * person typed (lib/mesh/typed-claim.ts): the claim of the newest
 * line that asked a review of a change, for a day, with every start
 * the session makes in a run its person's words began. It is held to
 * no one run: a seat started an hour on, for other work, is handed it
 * too, and reaches the changes that line named and no other. A run
 * another session's words began follows those words, so a start made
 * in it is no ask of the person's.
 */
function claimOf(ctx: ExtensionContext): TypedClaim | undefined {
	const claim = heard(ctx).claim;
	if (claim === undefined || begunByOthers(ctx)) return undefined;
	return claim.at > Date.now() - CLAIMED_FOR_MS ? claim : undefined;
}

/** Whether `text` takes a review back: of every change, or of one it names. */
function takesBack(text: string): boolean {
	return takesEveryReviewBack(text) || reviewsTakenBack(text).length > 0;
}

/** How long a typed line is handed on with a start: as long as an ask stands. */
const CLAIMED_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * The custom message the mesh starts a run with, as it names it
 * (extensions/mesh-workflow/delivery.ts).
 */
const MESH_TURN = "mesh";

/** The tools that write what they are given and read nothing. */
const WRITES_ONLY = new Set(["write", "edit"]);

/**
 * Whether a run the mesh starts with `message` is the session's own
 * work going on: a hold it waited on is over, which delivers no
 * peer's message, or what it raised for the person settled. Any
 * other is begun over a peer's words: those delivered with it, or
 * those handed over earlier that it is started to read.
 */
function isOwnMeshTurn(message: {
	content: unknown;
	details?: unknown;
}): boolean {
	const { details } = message;
	if (isRecord(details) && Array.isArray(details.messages)) {
		return details.messages.length === 0;
	}
	return answerOf(message.content).startsWith(SETTLED_OPENS);
}

/**
 * Whether words a session is given as a user's are another's: a
 * peer's or the machine's steer, under the harness's header or in
 * the frame older logs hold, or what a start left it. Any other
 * turn the harness starts itself is nobody's, and continues what
 * came before; so does a program's line under the person's name, as
 * a launcher's to a session it reopens, which asks for nothing new.
 */
function isOthersWords(text: string): boolean {
	if (startWordsOf(text) !== undefined) return true;
	return isOthersSteerText(text) && !isProgramsLineAsPerson(text);
}

/** What a call was answered with, or a message holds, as words. */
function answerOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.flatMap((part: unknown) =>
			typeof part === "object" &&
			part !== null &&
			"text" in part &&
			typeof part.text === "string"
				? [part.text]
				: [],
		)
		.join("\n");
}

/** Keep the last thing the person types to a session. */
export function hearTypedWords(pi: ExtensionAPI): void {
	pi.on("agent_end", (_event, ctx) => {
		noteRunEnd(ctx);
		noteRunOver(ctx);
		const state = heard(ctx);
		state.runs = (state.runs ?? 0) + 1;
	});
	// A run a peer's message begins follows the peer's words (begun.ts).
	pi.on("before_agent_start", (event, ctx) => {
		if (
			event.messageType === "custom" &&
			event.message.customType === MESH_TURN &&
			!isOwnMeshTurn(event.message)
		) {
			noteBegun(ctx, "others");
		}
	});
	// Another's words that waited for the run going begin what follows
	// them as pi reads them.
	pi.on("message_start", (event, ctx) => {
		if (event.message.role !== "user") return;
		noteTaken(ctx, answerOf(event.message.content));
	});
	// What a read of the link the person pointed at was answered with
	// names the changes that link leads to.
	pi.on("tool_result", (event, ctx) => {
		if (event.isError || WRITES_ONLY.has(event.toolName)) return;
		const pointed = pointedAt(ctx);
		if (pointed === undefined) return;
		const links = linksPointedAt(pointed.words);
		if (links.length === 0 || !readsALink(event.input, links)) return;
		noteNamed(ctx, pointed.line, changesNamedIn(answerOf(event.content)));
	});
	pi.on("input", (event, ctx) => {
		// The first words of a start the person asked are their ask, as
		// the session's node says.
		if (event.source !== "interactive") {
			if (startedOnAsk(ctx, event.text)) noteBegun(ctx, "theirs");
			else if (isOthersWords(event.text)) {
				// Queued behind a run under way, they begin what follows once
				// pi reads them; read into it, they began nothing.
				if (event.streamingBehavior === "followUp") {
					noteWaiting(ctx, event.text);
				} else if (event.streamingBehavior !== "steer") {
					noteBegun(ctx, "others");
				}
			}
			return;
		}
		const state = heard(ctx);
		// Asked of every input, heard or not, so the first is told from
		// the second.
		// Whoever started pi wrote these, which any session can do: they
		// are no word of the person's to post, and no ask of theirs.
		// Unless its node says a cell asked this start for a line the
		// person typed there, which was kept as pi started (below).
		if (isStartPrompt(state, event.text)) {
			noteBegun(ctx, startedOnAsk(ctx, event.text) ? "theirs" : "others");
			return;
		}
		if (!hasPersonsWindow(ctx) || !isPersonsOwnText(event.text)) return;
		const text = event.text.trim();
		// A command is said to pi, not to the session.
		if (text.startsWith("/") || text.startsWith("!")) return;
		noteAsk(ctx, text);
		noteBegun(ctx, "theirs");
		// Kept for the guards that take a typed line as the person's yes.
		keepTypedLine(ctx, text, Date.now());
		// And for a seat this session starts on it: the changes the line
		// asks a review of, as read here and never as a model says them.
		const claim = typedClaimOf(
			text,
			Date.now(),
			reviewsAskedFor(text).flatMap((named) => handedOn(named) ?? []),
		);
		if (claim !== undefined) state.claim = claim;
		// A line that asks no review ends the one before it, but for a
		// line read into the run under way or queued behind it, which
		// speaks to the work going ("use the careful model for it"): the
		// seat that run then starts is still for the review asked, unless
		// this line takes a review back.
		else if (event.streamingBehavior === undefined || takesBack(text)) {
			delete state.claim;
		}
		offerTypedClaim(() => claimOf(ctx), ctx);
		const lines = linesOf(state);
		lines.push({ text, at: Date.now() });
		if (lines.length > LINES_MOST) lines.shift();
		// A yes is their word for what a tool held for it (wanted.ts); a
		// line read into the run a yes began ends it only by a no.
		const plain = saysPlainYes(text);
		const ends = event.streamingBehavior === undefined || saysPlainNo(text);
		answerWanted(ctx, plain, { text, at: Date.now() }, ends);
		state.last = {
			text,
			asks: asksToPost(text),
			plain,
			ofAReview: asksToPostAReview(text),
			at: Date.now(),
			order: state.order,
			// One typed to wait for the run going begins the next.
			reaches:
				(state.runs ?? 0) + (event.streamingBehavior === "followUp" ? 1 : 0),
			unseen: new Set(
				[...(state.drafted ?? [])].filter((id) => !state.shown.has(id)),
			),
			read: new Set(state.shown.keys()),
			used: new Set(),
		};
	});
}

/**
 * Hear `text` as the first words of a start the person asked, where
 * its node says so: the words they asked it with are then a line of
 * theirs, read for an act as one typed here is. Answers whether it
 * was those first words.
 */
function startedOnAsk(ctx: ExtensionContext, text: string): boolean {
	const started = noteStartedAsk(ctx, text);
	if (started === undefined) return false;
	if (started.line !== undefined) linesOf(heard(ctx)).push(started.line);
	return true;
}

/**
 * As pi starts: a lane a session's own start began is handed its
 * words on pi's command line and no seed, so its node is asked whose
 * they are before pi reads them (lib/internal/session/started-ask.ts).
 * Nothing is asked of a start that is none of pi's own (`reason`), in
 * a host, which hands a conversation its first words itself, or of a
 * pi whose first prompt has had its run.
 */
export async function keepStartsTypedAsk(
	session: ExtensionContext,
	reason: string,
): Promise<void> {
	if (reason !== "startup" || hosted() || firstPromptSlot().ran) return;
	const given = startWords();
	// Files named with it stand before it in what pi reads.
	if (given.files) return;
	await keepTypedStart(session, given.first, process.env);
}

/** Forget what `session` heard and showed, as it becomes another session. */
export function forgetTypedWords(session: ExtensionContext): void {
	const state = heard(session);
	state.shown.clear();
	state.drafted?.clear();
	delete state.last;
	delete state.lines;
	// What a start hands on is read from here as it is made, so the
	// session it becomes hands on none of this one's.
	delete state.claim;
	forgetAsks(session);
	forgetTypedLines(session);
	forgetWanted(session);
}

/**
 * The line the person typed in `ctx`'s session that asks for `act` on
 * `change`, while it stands; their newest line on it as `not` where
 * that says not to; nothing where no line of theirs speaks of it.
 * Nothing of a line is used up: an act may take several calls. But a
 * line that says a merge or a close of one change and names none is
 * held to the first change it is asked of here, and of any other it
 * is said as `spent`, with the change it went `on`: "merge it", typed
 * of one change at ten, lands no other at noon. A read asks with
 * `peek`, which holds the line to nothing: on 8 December a read of
 * one change would have spent a comment's line there, and the comment
 * the person asked for, on another, been refused.
 */
export function typedAsk(
	ctx: ExtensionContext,
	change: { label: string; url?: string },
	act: Act,
	peek = false,
):
	| { line: string }
	| { not: string }
	| { spent: string; on: string }
	| undefined {
	const since = Date.now() - TYPED_FOR_MS;
	// A start's words are theirs on a node's word: they land or post nothing.
	const lines = linesOf(heard(ctx)).filter(
		(line) => line.at > since && !(line.start && takesItsOwnYes(act)),
	);
	const ask = actAskedFor(
		lines.map((line) => line.text),
		act,
		change,
	);
	const key = (change.url ?? change.label).toLowerCase();
	// Their yes to this act, held here for want of a line (wanted.ts).
	const yes = yesTo(ctx, yesKey(act, key), Date.now());
	if (yes !== undefined) return { line: yes };
	if (ask === undefined || !("line" in ask) || !speaksOfOne(ask.line, act)) {
		return ask;
	}
	// The newest line of those words is the one that asked.
	const asked = [...lines].reverse().find((line) => line.text === ask.line);
	if (asked === undefined) return ask;
	const first = asked.went?.[act] ?? { key, label: change.label };
	if (!peek) asked.went = { ...asked.went, [act]: first };
	return first.key === key ? ask : { spent: ask.line, on: first.label };
}

/**
 * Tell the person that `what`, an act on a change they did not write,
 * goes ahead on `line`, which they typed, and count it under `guard`
 * as let through.
 */
export function toldOfLine(
	ctx: ExtensionContext,
	guard: string,
	what: string,
	line: string,
): void {
	if (hasPersonsWindow(ctx)) {
		ctx.ui.notify(
			`Going ahead with ${what} because you typed: "${line.slice(0, LINE_MOST)}"`,
			"info",
		);
	}
	reportGuard({
		guard,
		kind: "waved",
		title: `${what} on the person's typed line`,
		body: line,
	});
}

/** Whether the person has typed a line in `ctx`'s window, whatever it said. */
export function hasTypedHere(ctx: ExtensionContext): boolean {
	return heard(ctx).last !== undefined;
}

/**
 * The draft of this id holds something in `ctx`'s session: a line
 * typed from here on may be about it.
 */
export function noteDrafted(ctx: ExtensionContext, id: string): void {
	if (!hasPersonsWindow(ctx)) return;
	const state = heard(ctx);
	state.drafted ??= new Set();
	state.drafted.add(id);
}

/**
 * The tool rendered `draft` in `ctx`'s window. Shown again unchanged it
 * keeps its place, so a line typed since the first showing still
 * reaches it; changed, it is as new.
 */
export function noteShown(ctx: ExtensionContext, draft: DraftAsShown): void {
	if (!hasPersonsWindow(ctx)) return;
	const state = heard(ctx);
	if (state.shown.get(draft.id)?.mark === draft.mark) return;
	state.order += 1;
	state.shown.set(draft.id, {
		mark: draft.mark,
		order: state.order,
		run: state.runs ?? 0,
		...(draft.head === undefined ? {} : { head: draft.head }),
	});
}

/**
 * Something of the draft of this id was posted from `ctx`'s session.
 * A change keeps one draft for every review of it, so what it holds
 * next is another review: neither a form of what he read, nor one
 * that stood when he next types.
 */
export function notePosted(ctx: ExtensionContext, id: string): void {
	const state = heard(ctx);
	state.shown.delete(id);
	state.drafted?.delete(id);
}

/** A typed word that lets one draft be published, for one call. */
export interface TypedGrant {
	/** The call is about to try a send: the word is used from here. */
	sending(): void;
	/**
	 * The call is over, `landed` of its sends known to have landed. Of
	 * a word no send was tried on nothing is said. One that was is
	 * counted under `guard`, and this is the line said back.
	 */
	done(guard: string, landed: number): string | undefined;
}

/** What stands between a draft and the person's word. */
export interface Lacking {
	/** A showing, a showing of it as it now stands, or a line since. */
	readonly lacks: "showing" | "showing again" | "word";
}

/** The line that lets `draft` go from `ctx`'s session now, or what it lacks. */
function standing(ctx: ExtensionContext, draft: DraftAsShown): Line | Lacking {
	const state = heard(ctx);
	const shown = state.shown.get(draft.id);
	if (shown === undefined) return { lacks: "showing" };
	if (shown.mark !== draft.mark) return { lacks: "showing again" };
	const line = state.last;
	// Typed since the showing, or in the run that then showed a draft
	// that stood unshown when he typed: he types while a run goes, and
	// what he reads as it ends is what it shows. A showing in a run his
	// line neither was typed in nor began is one he has said nothing
	// of, as is a draft he had read in another form, or one begun after.
	// But a line that says to post a review is his word for the review
	// the run that reads it writes: a draft that run shows, of which
	// he had read no form when he typed. The run is told by a count,
	// which a line queued behind another's words gets wrong, so a run
	// another's words began is never the one.
	const inItsRun =
		line?.reaches !== undefined &&
		shown.run !== undefined &&
		shown.run <= line.reaches;
	const writtenOnIt =
		inItsRun &&
		line?.ofAReview === true &&
		shown.run === line.reaches &&
		line.read?.has(draft.id) === false &&
		!begunByOthers(ctx);
	const sinceShown = line !== undefined && line.order >= shown.order;
	const since =
		sinceShown ||
		(inItsRun && line?.unseen?.has(draft.id) === true) ||
		writtenOnIt;
	// A yes is a word for what he was shown, so only one typed since.
	const asks = line?.asks === true || (line?.plain === true && sinceShown);
	if (
		line === undefined ||
		!asks ||
		!since ||
		line.at <= Date.now() - TYPED_FOR_MS ||
		line.used.has(draft.id)
	) {
		return { lacks: "word" };
	}
	return line;
}

/** What a review of this verdict is, said to a person. */
function called(verdict: Verdict | undefined): string {
	if (verdict === "approve") return "an approval";
	if (verdict === "request-changes") return "a request for changes";
	return "a review";
}

/**
 * The person's word that lets a call publish `draft` on `change` now.
 * Nothing of it is spent until the call says it is
 * {@link TypedGrant.sending}, so a plan asks for it too and leaves it
 * whole.
 */
export function typedGrant(
	ctx: ExtensionContext,
	change: ChangeRef,
	draft: DraftAsShown,
	url?: string,
): TypedGrant | Lacking {
	const line = standing(ctx, draft);
	if ("lacks" in line) return line;
	const what = `${called(draft.verdict)} on ${change.label}, as shown,`;
	const typed = `"${line.text.slice(0, LINE_MOST)}"`;
	// Shown against one head and going on another voids nothing: said.
	const moved = headMoved(heard(ctx).shown.get(draft.id)?.head, draft.head);
	const reviewed = { change, ...(url === undefined ? {} : { url }) };
	const ended = wordsEnded(ctx);
	return {
		sending() {
			line.used.add(draft.id);
			const why = `because you typed: ${typed}${moved ? MOVED.told : ""}`;
			ctx.ui.notify(`Posting ${what} ${why}`, "info");
		},
		done(guard, landed) {
			if (!line.used.has(draft.id)) return undefined;
			if (landed === 0) {
				// No earlier word of theirs reaches another send either.
				noteSendFailed(ctx, reviewed);
				return `The line the person typed is used for ${change.label}, though nothing is known to have landed: a send that failed may have. Posting here again takes another line of theirs.`;
			}
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted ${what} on the person's typed word`,
				body: line.text,
			});
			// That word reaches the session's later reviews of the change.
			const later = noteWentOnWord(
				ctx,
				{
					...reviewed,
					...(draft.verdict === undefined ? {} : { verdict: draft.verdict }),
				},
				line,
				ended,
			);
			const next =
				later === undefined
					? ": posting here again takes another line of theirs."
					: `, and ${later}`;
			return `Posted ${what} because the person typed: ${typed}. That line is used for this draft${next}${moved ? MOVED.said : ""}`;
		},
	};
}
