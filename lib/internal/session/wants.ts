/**
 * What a session is waiting on its person for, said on the bus.
 *
 * Joel works across many windows, and a session that needed him sat
 * waiting in whichever one he was not looking at: an approval panel
 * open, a question at the end of a run, an away run ended `Blocked:`.
 * The desktop's launcher lists sessions from the mesh's presence files,
 * so each want is said here as it starts and as it ends, and the mesh
 * writes the one standing longest into the session's presence for the
 * launcher to mark and notice.
 *
 * Three kinds are the person's, since an ask and an approval can stand
 * at once and are answered apart, and a fourth is answered for him by
 * his own machine:
 *
 * - question: the session asked something and is waiting for the answer,
 *   or answered a line of the person's that no window showed them
 *   ("Answered you: ...", away-workflow's answered.ts), which asks only
 *   to be read.
 * - approval: a gate is waiting for a yes or no, or calls were held for
 *   the person's return while they were away.
 * - blocked: a run ended on something only the person can do, away or
 *   not, until they write to the session or a later run says nothing
 *   is left for them.
 * - secret-ask: a session on a machine with no daemon to ask sent a
 *   secret ask home (lib/internal/secrets/ask-home.ts). The person's own
 *   machine files it and answers the want with how it ended, so it is
 *   never shown to him as a want: the ask itself is what he sees.
 *
 * A want is said when it starts, when what it says changes, and when it
 * ends. Raising one already standing keeps when it started, so "since"
 * means how long the person has been waited on.
 *
 * A question an open ask waits on carries its choices, so a launcher can
 * show them and let the person answer where they are (KP0L6A, 12
 * November). An answer given there reaches the panel that raised the
 * want by the want's id, through {@link Wants.answer}, and the panel
 * takes it as if it were typed.
 * A want keeps its id as asks are raised over one another, so each ask
 * says which raising it is (`raised`), and an answer naming one is taken
 * only while the want says that raising: an ask raised over the one the
 * person read, offering the same value, took his answer as its own. An
 * answer naming none goes to whichever ask the want says, as a launcher
 * from before the name sends it. The count begins at the moment its
 * wants were made, since a want kept through a park or a host's restart
 * is said again under its old id by wants made anew: begun at one each
 * time, their raisings would repeat those an answer was written for.
 * Wants held from before raisings, as a session reloaded onto this keeps
 * until it starts again, say none and read none named.
 *
 * A want can carry the whole of what it asks beside its one line, its
 * paragraphs kept, since a run ending on several questions said only the
 * last of them, cut to a line, and the person couldn't answer from the
 * launcher (KP0L6A, 24 November).
 *
 * Long because the order of a want's raisings, what it says and which
 * ask takes an answer are one closure's state, read from outside in the
 * shapes kept beside it, and a split would pass that state between
 * files.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { sessionCell } from "../../core/session/index.ts";
import { copyFrom, type LookCopy } from "../../mesh/looks/copy.ts";
import { outsideTargetRefusal } from "../../mesh/looks/target.ts";
import { headOfText, readsAsLookText } from "../../mesh/looks/text.ts";
import { oneLine as folded } from "../../mesh/one-line.ts";
import { scrubSecrets } from "../secrets/secrets.ts";
import { noPersonHere } from "./no-person.ts";

/** Said on the bus when a want starts, changes or ends. */
export const SESSION_WANTS = "session:wants:v1";

/**
 * What a session can be waiting on its person for: an answer, an
 * approval, or an unattended run that ended blocked. Something only he
 * can do while the session carries on, said with mesh_wait, is no want:
 * the launcher's Needs You reads it from its own file, and the session
 * is still free to answer its peers. A secret ask sent home waits on
 * him too, through the ask his own machine files for it.
 */
export type WantKind = "question" | "approval" | "blocked" | "secret-ask";

/** What `SESSION_WANTS` carries: a want standing, or one kind ended. */
export type WantEvent =
	| {
			readonly kind: WantKind;
			/** When it started, as an ISO time. */
			readonly since: string;
			/** One short line saying what is wanted. */
			readonly said: string;
			/** The whole of what it asks, where that says more than `said`. */
			readonly asked?: string;
			/** The choices it can be answered with, when it is an ask. */
			readonly ask?: WantAsk;
			/**
			 * Set where it is a call held while the person is away: it
			 * waits for them to be back and asks nothing of them now, where
			 * an approval open at a screen does.
			 */
			readonly held?: true;
			/**
			 * Set where it is a reply that answered a line of the person's
			 * which no window showed them: it asks only to be read, where
			 * a question waits on their answer.
			 */
			readonly answer?: true;
	  }
	| { readonly kind: WantKind; readonly said: null };

/** One answer an ask offers. */
export interface WantChoice {
	readonly value: string;
	readonly label: string;
	readonly description?: string;
}

/**
 * The look an ask stands for, when a session on a machine no launcher
 * reads raised its look as a want (look-want.ts): what it opens, as a
 * look on the list has it, so the launcher can draw it as a look rather
 * than read it out of the want's words (Y2YBTS, 2 December).
 */
export interface WantLook {
	/** What opens it: pr, page, file, diff or terminal. */
	readonly kind: string;
	readonly target: string;
	readonly title: string;
	readonly thread?: string;
	/**
	 * What a file's look opens, as text, since the path names a file of
	 * the session's machine alone: the person's launcher opens these
	 * words where it can't open the path.
	 */
	readonly text?: string;
	/** Whether `text` is only the head of what the file held. */
	readonly cut?: boolean;
	/** The whole file's size in bytes, where its session read it. */
	readonly bytes?: number;
	/** Present only as `true`: the file is not text, so no words go. */
	readonly binary?: true;
	/** Where the whole file lies in a quest's record (copy.ts). */
	readonly copy?: LookCopy;
}

/**
 * Whether a look names a file of its session's machine: a file, or a
 * diff named by its path, which is a file as much.
 */
export function namesFile(kind: string, target: string): boolean {
	return kind === "file" || (kind === "diff" && target.startsWith("/"));
}

/** The longest any part of a want's look may be and still be read. */
export const LOOK_PART_CHARS = 2000;

/**
 * The longest text a file's look carries. A want rides its session's
 * presence, rewritten at each change and read by every peer, so the
 * text is paid at every write while the look stands: this holds a
 * report of a few thousand words whole, and a longer one is cut.
 */
export const LOOK_TEXT_CHARS = 32_000;

/** The choices an ask offers, as the ask tool has them. */
export interface WantAsk {
	readonly choices: readonly WantChoice[];
	/** The value the asker recommends, when it names one. */
	readonly recommended?: string;
	/** Whether an answer in the person's own words is taken. */
	readonly allowOther?: boolean;
	/** The look this ask answers, when it was raised for one. */
	readonly look?: WantLook;
	/**
	 * Which raising of its want this ask is, a count its session keeps:
	 * an answer naming it is taken only while that raising is the one
	 * the want says. The wants say it; one given with an ask to raise is
	 * not read.
	 */
	readonly raised?: number;
}

/** The one answer a look asking nothing back offers: that it was seen. */
export const SEEN = "seen";

/**
 * Whether a want only shows the person something: an approval offering
 * no choice but that it was seen and taking no words of his, as a look
 * asking nothing back is raised. A launcher lists such a want among his
 * looks and its session as wanting nothing, so it never stands over one
 * that asks. The launcher's rule, conjunct for conjunct, read by the
 * raising order and a presence alike: a question's values are its
 * asker's to write, and one reading as seen makes it no look.
 */
export function onlyShows(kind: WantKind, ask: WantAsk | undefined): boolean {
	return (
		kind === "approval" &&
		ask !== undefined &&
		ask.choices.length === 1 &&
		ask.choices[0]?.value === SEEN &&
		ask.allowOther !== true
	);
}

/** What a look opens, as show_person names it. */
const LOOK_KINDS: ReadonlySet<string> = new Set([
	"pr",
	"page",
	"file",
	"diff",
	"terminal",
]);

/**
 * Control and format characters and line breaks, which could make what
 * a launcher shows of a target differ from what it opens (council
 * 000043, B): format characters take in every mark that turns text's
 * direction, the Arabic letter mark among them (48BD93D0, 3 December).
 */
const UNSHOWN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/**
 * A want's look read from outside, or nothing when it is not one: a kind
 * a look opens, and each part a string no longer than
 * {@link LOOK_PART_CHARS} holding no control or format characters, with
 * target and title not empty, and a target show_person would take for
 * its kind (see {@link outsideTargetRefusal}), since the person's
 * launcher opens it.
 */
export function lookFrom(value: unknown): WantLook | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { kind, target, title, thread, text, cut, bytes, binary, copy } =
		value as Record<string, unknown>;
	const part = (one: unknown): one is string =>
		typeof one === "string" &&
		one.length <= LOOK_PART_CHARS &&
		!UNSHOWN.test(one);
	if (!(part(kind) && part(target) && part(title))) return undefined;
	if (!LOOK_KINDS.has(kind) || target === "" || title === "") {
		return undefined;
	}
	if (thread !== undefined && !part(thread)) return undefined;
	if (outsideTargetRefusal(kind, target) !== undefined) return undefined;
	return {
		kind,
		target,
		title,
		...(thread === undefined ? {} : { thread }),
		...(namesFile(kind, target)
			? { ...textPart(text, cut), ...filePart(bytes, binary, copy) }
			: {}),
	};
}

/**
 * What a look says of the file it names beyond its words, read from
 * outside: its size where that is a whole number of bytes, that it is
 * not text where that is said plainly, and where the whole of it lies
 * in a quest's record. Each is left out where it is not of its shape,
 * and the look is still a look.
 */
function filePart(
	bytes: unknown,
	binary: unknown,
	copy: unknown,
): { bytes?: number; binary?: true; copy?: LookCopy } {
	const kept = copyFrom(copy);
	return {
		...(typeof bytes === "number" && Number.isSafeInteger(bytes) && bytes >= 0
			? { bytes }
			: {}),
		...(binary === true ? { binary: true as const } : {}),
		...(kept === undefined ? {} : { copy: kept }),
	};
}

/**
 * The text a file's look carries, read from outside, or none of it
 * where it is not one: words of a look that names a file, not empty, no
 * longer than {@link LOOK_TEXT_CHARS}, holding no control or format
 * character but newlines and tabs. A look whose text is not that is
 * still a look, drawn as one that carries none.
 */
function textPart(text: unknown, cut: unknown): { text?: string; cut?: true } {
	if (typeof text !== "string" || text === "") return {};
	if (text.length > LOOK_TEXT_CHARS || !readsAsLookText(text)) return {};
	return { text, ...(cut === true ? { cut: true as const } : {}) };
}

/** An answer given away from the panel: one of its choices, or words. */
export type GivenAnswer =
	| { readonly value: string }
	| { readonly other: string };

/** An ask's choices read from outside, or nothing when they are not. */
export function askFrom(value: unknown): WantAsk | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { choices, recommended, allowOther, look, raised } = value as Record<
		string,
		unknown
	>;
	if (!Array.isArray(choices)) return undefined;
	const read: WantChoice[] = [];
	for (const one of choices) {
		if (typeof one !== "object" || one === null) return undefined;
		const {
			value: chosen,
			label,
			description,
		} = one as Record<string, unknown>;
		if (typeof chosen !== "string" || typeof label !== "string") {
			return undefined;
		}
		read.push({
			value: chosen,
			label,
			...(typeof description === "string" ? { description } : {}),
		});
	}
	return {
		choices: read,
		...(typeof recommended === "string" ? { recommended } : {}),
		...(typeof allowOther === "boolean" ? { allowOther } : {}),
		...lookPart(lookFrom(look)),
		...(isRaising(raised) ? { raised } : {}),
	};
}

/**
 * The raising an answer names where what it named was no count: none a
 * want ever says, so the answer reaches its want and is refused there.
 */
export const NO_RAISING = 0;

/** Whether `value` names a raising: a count from one up. */
export function isRaising(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function lookPart(look: WantLook | undefined): { look?: WantLook } {
	return look === undefined ? {} : { look };
}

/** An answer given away from a panel, read from outside. */
export function givenFrom(value: unknown): GivenAnswer | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { value: chosen, other } = value as Record<string, unknown>;
	if (typeof chosen === "string") return { value: chosen };
	if (typeof other === "string") return { other };
	return undefined;
}

/** The id a want of this kind, begun then, goes by. */
export function wantId(kind: WantKind, since: string): string {
	return `${kind}@${since}`;
}

/** The kind of want a secret ask sent home is said as. */
export const HOME_ASK_WANT = "secret-ask" satisfies WantKind;

const KINDS: ReadonlySet<string> = new Set([
	"question",
	"approval",
	"blocked",
	HOME_ASK_WANT,
]);

/** Whether a payload is a want, as this version says one. */
function isWant(data: unknown): data is WantEvent {
	if (typeof data !== "object" || data === null) return false;
	const { kind, since, said } = data as Record<string, unknown>;
	if (typeof kind !== "string" || !KINDS.has(kind)) return false;
	if (said === null) return true;
	return typeof said === "string" && typeof since === "string";
}

/** Hear every want start, change and end. Returns a disposer. */
export function onWants(
	bus: EventBus,
	listener: (want: WantEvent) => void,
): () => void {
	return bus.on(SESSION_WANTS, (data) => {
		if (isWant(data)) listener(data);
	});
}

/** The longest a want's line is said at, so a launcher can show it whole. */
export const SAID_CHARS = 120;

/**
 * One line, no longer than {@link SAID_CHARS}, broken where any listing
 * of another session's text breaks it (lib/mesh/one-line.ts).
 */
export function oneLine(text: string): string {
	const line = folded(text);
	return line.length <= SAID_CHARS
		? line
		: `${line.slice(0, SAID_CHARS - 1).trimEnd()}\u2026`;
}

/**
 * The longest a want's whole ask is said at: a reply runs to a few
 * paragraphs, and a presence is rewritten as it changes, so one pasted
 * whole can't swell every write of it.
 */
export const ASKED_CHARS = 4000;

/**
 * How much of a long ask's start is kept before its cut: enough to say
 * what it is about, leaving the rest to its end, where a reply puts its
 * questions and an away run its `Blocked:` line.
 */
const HEAD_CHARS = 600;

/**
 * What may redraw a reader's screen, break a line or hide inside one, as
 * lib/mesh/one-line.ts names it, less the plain spaces an ask indents
 * with; a lone half of a surrogate pair too, which a strict reader
 * refuses.
 */
const UNSEEN_CLASS =
	"[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\uFE00-\\uFE0F\\u{E0100}-\\u{E01EF}\\u115F\\u1160\\u3164\\uFFA0\\u2800]";
const UNSEEN = new RegExp(UNSEEN_CLASS, "gu");

/**
 * The whole of what a want asks, its paragraphs and indentation kept, or
 * nothing when it says no more than `said`. Nothing in a line may redraw
 * a reader's screen, blank lines between paragraphs are kept to one, and
 * past {@link ASKED_CHARS} its middle is cut where the cut shows, saying
 * how much went, so its start and its end, where the questions are, stay.
 */
export function wholeAsk(text: string, said: string): string | undefined {
	const whole = text
		.split(/\r?\n/)
		.map((line) => line.replace(UNSEEN, " ").trimEnd())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.replace(/^\n+|\s+$/g, "");
	if (whole.trim() === "" || whole.trim() === said) return undefined;
	return whole.length <= ASKED_CHARS ? whole : middleCut(whole);
}

/** `whole` held to {@link ASKED_CHARS}, its middle cut where the cut shows. */
function middleCut(whole: string): string {
	const note = (gone: number) => `\n\n\u2026 (${gone} characters cut)\n\n`;
	// The note's count never has more digits than the whole's length.
	const room = ASKED_CHARS - note(whole.length).length;
	const head = whole.slice(0, apart(whole, HEAD_CHARS, -1)).trimEnd();
	const from = apart(whole, whole.length - (room - head.length), 1);
	const tail = whole.slice(from).trimStart();
	return `${head}${note(whole.length - head.length - tail.length)}${tail}`;
}

/**
 * `at`, or the index a step `by` from it when `at` falls between the two
 * halves of a surrogate pair, so a cut there never splits a character.
 */
function apart(text: string, at: number, by: -1 | 1): number {
	const low = text.charCodeAt(at);
	const high = text.charCodeAt(at - 1);
	const splits =
		low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
	return splits ? at + by : at;
}

/** The wants a session has standing, said on whichever bus is bound. */
export interface Wants {
	/**
	 * Raise a want of this kind, or change what one already standing says.
	 * The answer lowers this raising; the want ends once every raising of
	 * its kind is lowered, or when {@link Wants.end} ends it. `asked` is
	 * the whole of what it asks, said beside its line (see `wholeAsk`).
	 * One whose ask only shows something ({@link onlyShows}) is raised
	 * beneath every raising that does not, and over those that do.
	 * `held` says it is a call held while the person is away, which the
	 * want says for as long as that raising is the one it says: it is
	 * raised beneath every raising somebody can answer now. `answer`
	 * says it is a reply that answered the person, which asks only to
	 * be read.
	 */
	raise(
		kind: WantKind,
		said: string,
		now?: Date,
		ask?: AskedWant,
		asked?: string,
		held?: boolean,
		answer?: boolean,
	): () => void;
	/**
	 * Change what the raising `lower` lowers says, where it stands, keeping
	 * its place among its kind's raisings, so an own want said anew never
	 * covers a newer raising's choices (council 000014, B). Answers whether
	 * it still stood to change; a copy from before raisings kept their
	 * places has no such method.
	 */
	resay?(lower: () => void, said: string, asked?: string): boolean;
	/**
	 * Raise a want of this kind beneath every raising of it standing
	 * but those that only show something, so it marks the session and
	 * covers no ask's line or choices: it is said once those above it
	 * are lowered. A copy from before this was kept has no such method.
	 */
	raiseBeneath?(kind: WantKind, said: string): () => void;
	/** Whether the raising `lower` lowers is what its want says now. */
	saidNow?(lower: () => void): boolean;
	/** End every raising of this kind, as the person's answer does. */
	end(kind: WantKind): void;
	/** Whether a want of this kind stands. */
	stands?(kind: WantKind): boolean;
	/**
	 * Give the want `id` names an answer from away from its panel,
	 * answering whether a panel took it. Nothing takes one for a want
	 * that has ended, that is no ask, or whose ask offers no such answer,
	 * nor one naming a raising the want doesn't say now. Wants a copy
	 * from before raisings still holds after a reload read none named.
	 */
	answer?(id: string, given: GivenAnswer, raised?: number): boolean;
	/** Say the wants on this bus from now on, and say those standing on it. */
	bind(bus: EventBus): void;
	/** Stop saying anything on this bus, if it is the one bound. */
	unbind(bus: EventBus): void;
}

/** An ask's choices, and what takes an answer given away from it. */
export interface AskedWant extends WantAsk {
	take(given: GivenAnswer): void;
}

/** What one raising of a want says. */
interface Raising {
	said: string;
	asked?: string;
	readonly ask?: AskedWant;
	/** Whether it is a call held while the person is away. */
	readonly held: boolean;
	/** Whether it is a reply that answered the person, only to be read. */
	readonly answer: boolean;
	/** Whether its ask only shows the person something. */
	readonly shows: boolean;
	/** Which raising it is, among all its session's wants raised. */
	readonly raised: number;
}

/**
 * A want standing, with every raising of it still up, the one it says
 * last. It says that raising whole, line and choices together, so a
 * pick always answers what the person read (council 000035, C), and a
 * raising lowered gives the want back to the one beneath it: a look
 * raised beside a gate's approval, once answered, leaves the gate's line
 * and choices (council 000024, B). In order: the raisings that only
 * show something, oldest first; those raised beneath, newest first; the
 * rest, oldest first. A launcher lists a want that only shows something
 * among the person's looks and its session as wanting nothing, so one
 * raised over a gate's approval hid the gate from him (8 December).
 */
interface Standing {
	readonly since: string;
	/**
	 * When an ask was raised over answers nobody had read: the want is
	 * begun anew then, since a launcher knows a want by its kind and its
	 * start and would take the ask for the answer it had already said.
	 * Gone once only answers stand again, which are as they first were.
	 */
	anew?: string;
	readonly raisings: Raising[];
}

/** When `want` began, as it is said: anew, where an ask stands over answers. */
function beganOf(want: Standing): string {
	return want.anew ?? want.since;
}

/** What a standing want says now. */
interface Said {
	readonly said: string;
	readonly asked?: string;
	readonly ask?: AskedWant;
	readonly held?: boolean;
	readonly answer?: boolean;
	readonly raised?: number;
}

/** Whether a raising is an answer to be read, which asks nothing. */
function isAnswer(raising: Raising): boolean {
	return raising.answer;
}

/** What `want` says: its topmost raising, the last in its order. */
function saidBy(want: Standing): Said | undefined {
	return want.raisings.at(-1);
}

/** Whether two things a want says say the same. */
function sameSaid(one: Said | undefined, other: Said | undefined): boolean {
	return (
		one?.said === other?.said &&
		one?.asked === other?.asked &&
		(one?.held ?? false) === (other?.held ?? false) &&
		(one?.answer ?? false) === (other?.answer ?? false) &&
		one?.ask === other?.ask &&
		// An ask is said with its raising, so two raisings of one ask differ.
		(one?.ask === undefined || one?.raised === other?.raised)
	);
}

/**
 * The ask's choices as said on the bus, without what takes an answer,
 * and which raising it is, when it is one.
 */
function choicesOf(ask: AskedWant, raised: number | undefined): WantAsk {
	return {
		choices: ask.choices.map((one) => ({
			value: one.value,
			label: one.label,
			...(one.description === undefined
				? {}
				: { description: one.description }),
		})),
		...(ask.recommended === undefined ? {} : { recommended: ask.recommended }),
		...(ask.allowOther === undefined ? {} : { allowOther: ask.allowOther }),
		...lookPart(unscrubbed(ask.look)),
		...(raised === undefined ? {} : { raised }),
	};
}

/**
 * The look as said on the bus, or none when a part of it holds what the
 * scrub would cut: a presence is read by every peer, and a target cut
 * would open nothing, so such a look is said only in the want's words,
 * which are scrubbed.
 */
function unscrubbed(look: WantLook | undefined): WantLook | undefined {
	const read = lookFrom(look);
	if (read === undefined) return undefined;
	const parts = [
		read.kind,
		read.target,
		read.title,
		read.thread ?? "",
		read.copy?.path ?? "",
	];
	if (!parts.every((part) => scrubSecrets(part).text === part)) {
		return undefined;
	}
	if (read.text === undefined) return read;
	// Its text is said scrubbed rather than the look lost: nothing opens
	// by it, so a mark where a secret stood breaks nothing. A mark can be
	// longer than what it stands for, so the bound is held again.
	const { text: _text, cut: _cut, ...bare } = read;
	const scrubbed = scrubSecrets(read.text).text;
	const text = headOfText(scrubbed, LOOK_TEXT_CHARS);
	const cut = read.cut === true || text.length < scrubbed.length;
	return { ...bare, text, ...(cut ? { cut: true as const } : {}) };
}

/** Whether `ask` takes `given`: a choice it offers, or words it allows. */
function offers(ask: WantAsk, given: GivenAnswer): boolean {
	if ("value" in given) {
		return ask.choices.some((one) => one.value === given.value);
	}
	return ask.allowOther === true && given.other.trim() !== "";
}

/**
 * A fresh set of wants, bound to nothing, counting its raisings on from
 * `from`: the moment it is made, unless a test says. Sessions use the
 * one {@link sessionWants} keeps; this is for tests.
 */
export function createWants(from = Date.now()): Wants {
	const standing = new Map<WantKind, Standing>();
	let bus: EventBus | undefined;
	// A session started with no person says no want, since none reads
	// it; one ending is still said, for a want from before that was learnt.
	const say = (event: WantEvent) => {
		if (event.said !== null && noPersonHere()) return;
		bus?.emit(SESSION_WANTS, event);
	};
	const sayStanding = (kind: WantKind, want: Standing) => {
		const now = saidBy(want);
		if (now === undefined) return;
		say({
			kind,
			since: beganOf(want),
			said: now.said,
			...(now.asked === undefined ? {} : { asked: now.asked }),
			...(now.ask ? { ask: choicesOf(now.ask, now.raised) } : {}),
			...(now.held ? { held: true as const } : {}),
			...(now.answer ? { answer: true as const } : {}),
		});
	};
	const end = (kind: WantKind) => {
		if (standing.delete(kind)) say({ kind, said: null });
	};
	// Counted across every kind and never again from one while these
	// wants live, so no two raisings of one want share a name: a want
	// keeps its id as its raisings come and go. Begun at the moment these
	// wants were made, in milliseconds, which no wants made before have
	// counted to: they would have raised more asks than milliseconds went by.
	let raisings = Number.isSafeInteger(from) && from > 0 ? from : 0;
	// Each standing raising by its lowering, so it can be said anew in place.
	const places = new WeakMap<
		() => void,
		{ kind: WantKind; want: Standing; raising: Raising }
	>();
	// A presence is read by every peer and kept a day after its session
	// ends, so a credential a reply quoted goes no further than its log:
	// its line is scrubbed as its whole is, since a look's title or a
	// gate's call can carry one too (council 000043, A).
	const wholeOf = (asked: string | undefined, line: string) =>
		asked === undefined ? undefined : wholeAsk(scrubSecrets(asked).text, line);
	const lineOf = (said: string) => oneLine(scrubSecrets(said).text);
	const raise = (
		kind: WantKind,
		said: string,
		now: Date,
		ask: AskedWant | undefined,
		asked: string | undefined,
		beneath: boolean,
		held: boolean,
		answer: boolean,
	): (() => void) => {
		const line = lineOf(said);
		const whole = wholeOf(asked, line);
		const current = standing.get(kind);
		const want: Standing = current ?? {
			since: now.toISOString(),
			raisings: [],
		};
		const before = saidBy(want);
		// The topmost ask is the one an answer from away goes to.
		const raising: Raising = {
			said: line,
			...(whole === undefined ? {} : { asked: whole }),
			...(ask === undefined ? {} : { ask }),
			held,
			answer,
			shows: onlyShows(kind, ask),
			raised: ++raisings,
		};
		// Over those that only show, which stand first, and under the rest.
		// A held call goes there too: nobody can answer it until back, so
		// over an approval somebody can answer now it would make the whole
		// want read as held (its council, three reviewers).
		const unread = want.raisings.length > 0 && want.raisings.every(isAnswer);
		if (unread && !answer) want.anew = now.toISOString();
		const beneathIt = want.raisings.filter((one) => one.shows).length;
		if (beneath || raising.shows || held) {
			want.raisings.splice(beneathIt, 0, raising);
		} else want.raisings.push(raising);
		standing.set(kind, want);
		if (current === undefined || !sameSaid(before, saidBy(want))) {
			sayStanding(kind, want);
		}
		let lowered = false;
		const lower = () => {
			if (lowered) return;
			lowered = true;
			places.delete(lower);
			// A want ended meanwhile, and perhaps raised afresh, is not this one.
			if (standing.get(kind) !== want) return;
			const was = saidBy(want);
			want.raisings.splice(want.raisings.indexOf(raising), 1);
			if (want.raisings.length === 0) {
				end(kind);
				return;
			}
			if (want.raisings.every(isAnswer)) delete want.anew;
			// Its panel is gone, so its choices answer nothing any more, and
			// the want says what the raisings still up say.
			if (!sameSaid(was, saidBy(want))) sayStanding(kind, want);
		};
		places.set(lower, { kind, want, raising });
		return lower;
	};
	return {
		resay(lower, said, asked = undefined) {
			const place = places.get(lower);
			if (place === undefined || standing.get(place.kind) !== place.want) {
				return false;
			}
			const { kind, want, raising } = place;
			const was = { ...saidBy(want) };
			raising.said = lineOf(said);
			const whole = wholeOf(asked, raising.said);
			if (whole === undefined) delete raising.asked;
			else raising.asked = whole;
			const now = saidBy(want);
			if (was.said !== now?.said || was.asked !== now?.asked) {
				sayStanding(kind, want);
			}
			return true;
		},
		raise: (
			kind,
			said,
			now = new Date(),
			ask = undefined,
			asked = undefined,
			held = false,
			answer = false,
		) => raise(kind, said, now, ask, asked, false, held, answer),
		raiseBeneath: (kind, said) =>
			raise(kind, said, new Date(), undefined, undefined, true, false, false),
		saidNow(lower) {
			const place = places.get(lower);
			return (
				place !== undefined &&
				standing.get(place.kind) === place.want &&
				saidBy(place.want) === place.raising
			);
		},
		end,
		stands: (kind) => standing.has(kind),
		answer(id, given, raised = undefined) {
			for (const [kind, want] of standing) {
				if (wantId(kind, beganOf(want)) !== id) continue;
				const said = saidBy(want);
				// One naming a raising answers the ask its writer read, so
				// no ask raised since, or said again from beneath, takes it.
				if (raised !== undefined && said?.raised !== raised) return false;
				const ask = said?.ask;
				if (!(ask && offers(ask, given))) return false;
				ask.take(given);
				return true;
			}
			return false;
		},
		bind(next) {
			bus = next;
			for (const [kind, want] of standing) sayStanding(kind, want);
		},
		unbind(gone) {
			if (bus === gone) bus = undefined;
		},
	};
}

/**
 * The session's wants. Kept in a session cell, which on plain pi is the
 * global symbol itself, because a reload loads this module afresh while
 * a panel raised by the old copy may still be open: the one holder
 * outlives the copies, so what it holds is said again on the bus the
 * reloaded session binds. On a host each conversation has its own.
 */
const HELD = "agentic-harness.session-wants";
/** Each owner's standing wants, kept the same way. */
const OWNERS = "agentic-harness.session-wants-owners";
/** How many things show the wants, kept the same way. */
const SHOWN = "agentic-harness.session-wants-shown";

/** What the session's cell `name` holds, made on first asking. */
function held<T>(name: string, create: () => T): T {
	const cell = sessionCell<T>(name);
	const there = cell.get();
	if (there !== undefined) return there;
	const made = create();
	cell.set(made);
	return made;
}

/** The session's wants, made on first asking. */
export function sessionWants(): Wants {
	return held(HELD, createWants);
}

/**
 * Wants a caller keeps one of per kind, saying what each is now, for
 * those that are a standing state rather than one wait each: calls held
 * while the person is away, a run that ended blocked or asking.
 */
export interface OwnWants {
	/**
	 * Say this kind is wanted, keeping when it was first wanted, with the
	 * whole of what it asks when that says more than its line, whether
	 * it is a call held while the person is away, and whether it is a
	 * reply that answered them, which asks only to be read.
	 */
	say(
		kind: WantKind,
		said: string,
		now?: Date,
		asked?: string,
		held?: boolean,
		answer?: boolean,
	): void;
	/** This caller no longer wants this kind. */
	settle(kind: WantKind): void;
}

/**
 * One owner's wants in this process, the same ones however often its
 * extension is reloaded: a session reloads itself when it is still,
 * which is just when a blocked run or a question stands, and the copy
 * loaded after must be able to settle what the one before said.
 */
export function ownWants(owner: string): OwnWants {
	const owners = held(OWNERS, () => new Map<string, OwnWants>());
	let own = owners.get(owner);
	if (!own) {
		own = createOwnWants(sessionWants());
		owners.set(owner, own);
	}
	return own;
}

/**
 * Say that this process's wants are shown to the person, as the mesh
 * shows them in the session's presence for the launcher, until the
 * answer is called. While they are, a want is the one voice for what it
 * waits on: the launcher already posts a notice for each, so a desktop
 * notification of the same thing reached Joel twice, and one the
 * launcher never withdrew. Kept in a cell, like the wants, so a
 * reload's old copy and new one count the same showing. The answer
 * hides from the session that showed, wherever it is called, and only
 * from the count it raised: once the wants are forgotten, a showing
 * from before can't hide one made since.
 */
export function showWants(): () => void {
	const shown = showing();
	shown.count += 1;
	let hidden = false;
	return () => {
		if (hidden) return;
		hidden = true;
		shown.count = Math.max(0, shown.count - 1);
	};
}

/** How many things show a session's wants, as one record its answers lower. */
interface Shown {
	count: number;
}

/**
 * The session's showing record. A copy loaded before this one kept a bare
 * count under the same name, which a reload across them finds and carries
 * into the record.
 */
function showing(): Shown {
	const cell = sessionCell<Shown | number>(SHOWN);
	const there = cell.get();
	if (typeof there === "object") return there;
	const made = { count: typeof there === "number" ? there : 0 };
	cell.set(made);
	return made;
}

/** Whether something shows the session's wants to the person. */
export function wantsShown(): boolean {
	return showing().count > 0;
}

/** Forget the session's wants, their owners and their showing. For tests. */
export function forgetWants(): void {
	for (const name of [HELD, OWNERS, SHOWN]) sessionCell(name).clear();
}

/** One raising per kind on these wants, replaced as what it says changes. */
export function createOwnWants(wants: Wants): OwnWants {
	const raised = new Map<
		WantKind,
		{ lower: () => void; held: boolean; answer: boolean }
	>();
	return {
		say(kind, said, now, asked, held = false, answer = false) {
			// Said in place where it still stands, so it keeps its place under
			// any newer raising; else raised anew before the old is lowered,
			// so the want never ends between the two and keeps its start. A
			// raising is held or not, and an answer to be read or not, for as
			// long as it stands, so one whose answer to either changes is
			// raised anew too.
			const before = raised.get(kind);
			if (
				before?.held === held &&
				before.answer === answer &&
				wants.resay?.(before.lower, said, asked)
			) {
				return;
			}
			const lower = wants.raise(
				kind,
				said,
				now,
				undefined,
				asked,
				held,
				answer,
			);
			before?.lower();
			raised.set(kind, { lower, held, answer });
		},
		settle(kind) {
			raised.get(kind)?.lower();
			raised.delete(kind);
		},
	};
}

/**
 * How long a panel stands unanswered before it counts as a want where
 * its person is at the session. A panel the person answers at a glance,
 * as they do one their own command opened, then says nothing to a
 * launcher watching for wants. One put up with nobody at the session
 * counts at once (`lib/ui/panel.ts`).
 */
export const WANT_AFTER_MS = 5_000;

/**
 * Wait for an answer, raising a want of this kind if it has not come
 * within {@link WANT_AFTER_MS}. The want dates from when the wait began,
 * and is lowered however the wait ends. An `ask` says its choices with
 * the want, and takes an answer given away from the panel; `asked` is the
 * whole of what it asks, said beside its line.
 */
export async function waitedOn<T>(
	kind: WantKind,
	said: string,
	answer: Promise<T>,
	wants: Wants = sessionWants(),
	afterMs: number = WANT_AFTER_MS,
	ask: AskedWant | undefined = undefined,
	asked: string | undefined = undefined,
): Promise<T> {
	const began = new Date();
	let lower: (() => void) | undefined;
	const timer = setTimeout(() => {
		lower = wants.raise(kind, said, began, ask, asked);
	}, afterMs);
	timer.unref?.();
	try {
		return await answer;
	} finally {
		clearTimeout(timer);
		lower?.();
	}
}

/**
 * Give the session's want `id` an answer from away from its panel,
 * answering whether a panel took it. Wants a copy from before answers
 * existed still hold after a reload take none.
 */
export function answerWant(
	id: string,
	given: GivenAnswer,
	wants: Wants = sessionWants(),
	raised?: number,
): boolean {
	return wants.answer?.(id, given, raised) ?? false;
}
