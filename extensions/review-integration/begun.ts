/**
 * Whose words began the run a session is in, and what a pointing line
 * takes in while they are another's.
 *
 * A line of the person's that points at a message stands over several
 * runs (asked.ts), and a run among them may be begun by a peer's
 * message. Whatever that message speaks of, the session may read; so
 * a change it led to was posted on in the person's name, though they
 * pointed at something else. Which change a message means is the
 * session's reading, and here the reading follows another's words. So
 * from a run another session's words began until the next line the
 * person types in the session's window, a change first read is
 * theirs only where a program can say so without that reading: its
 * host puts it in the stack of a change the line had already read,
 * or an answer to a read of the link the line points at names it
 * (lib/core/review/posting/pointed.ts). Any other is beyond the
 * line, and is said so, never as one to read again, until such an
 * answer names it; their next line ends that, and a read after it
 * takes the change in as any read in a run of theirs does. Where
 * the host couldn't say the stack, the change is neither: a later
 * read asks again.
 *
 * Whose words: a peer's message that starts a run, or a run the mesh
 * starts to read what peers had sent; a peer's or the machine's
 * steer that starts one, or that waited for the run going and is
 * now read, since what follows it in that run follows it; and the
 * words a session was started with where nobody's ask. A turn the
 * harness starts itself continues whatever came before it: a round
 * reporting, a context compacted, a hold the session waited on
 * ending, what it raised for the person settling; so does a run
 * that follows one with no words between, and the person's words
 * from outside the window, which neither end another's run nor
 * begin one, since whoever writes a steer says who it is from.
 *
 * Not held: a peer's message read into a run the person's line
 * began, or handed over while idle and first read in a turn the
 * harness then starts. It began nothing, and messages reach a
 * session every minute, so holding it would put most of a review
 * they asked for back to a second word. Nor does a line of theirs
 * have to speak of the review to end another's run: what a line
 * means is the session's reading, and one that had to name the
 * change would be the second word this spares them. Nor is the
 * host's word on a stack more than the host's: whoever may open a
 * change there on the branch of one the line had read has put it in
 * that stack.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type SessionRef, sessionSlot } from "../../lib/core/session/index.ts";

/** The most changes kept as named by what one line points at. */
const NAMED_MOST = 200;

/** The most of another's words kept as waiting for a run to end. */
const WAITING_MOST = 20;

/** Whose words a session follows, and what its pointing lines hold. */
interface Begun {
	/** Set from a run another's words began until the person's next line. */
	byOthers?: true;
	/** For each pointing line, the changes that what it points at names. */
	named: WeakMap<object, Set<string>>;
	/** For each pointing line, the changes read beyond it. */
	beyond: WeakMap<object, Set<string>>;
	/** Another's words queued behind the run going, until pi reads them. */
	waiting: string[];
	/** Told each time whose words the session follows may have changed. */
	told?: () => void;
}

/** What `session` holds of this, kept for its life in this process. */
function begun(session: SessionRef): Begun {
	return sessionSlot<Begun>("pi:review-begun", session, () => ({
		named: new WeakMap(),
		beyond: new WeakMap(),
		waiting: [],
	}));
}

/** Words reached `session` that begin a run, or a line of the person's did. */
export function noteBegun(session: SessionRef, by: "theirs" | "others"): void {
	const state = begun(session);
	if (by === "others") {
		state.byOthers = true;
	} else {
		delete state.byOthers;
		state.beyond = new WeakMap();
	}
	state.told?.();
}

/**
 * Have `told` called each time whose words `session` follows may have
 * changed: a seat's log keeps it, so a pi that starts again on a run
 * another's words began still follows them (asked.ts).
 */
export function tellBegun(session: SessionRef, told: () => void): void {
	begun(session).told = told;
}

/** Another's `words` reached `session` to wait for the run going to end. */
export function noteWaiting(session: ExtensionContext, words: string): void {
	const { waiting } = begun(session);
	waiting.push(words);
	if (waiting.length > WAITING_MOST) waiting.shift();
}

/**
 * pi read `words` into `session`: where they are another's that
 * waited for the run going, what follows them follows another's
 * words.
 */
export function noteTaken(session: ExtensionContext, words: string): void {
	const state = begun(session);
	const at = state.waiting.indexOf(words);
	if (at < 0) return;
	state.waiting.splice(at, 1);
	state.byOthers = true;
	state.told?.();
}

/**
 * A run of `session` ended. Words of another's that still wait were
 * read in it unseen, or begin the next: either way another's words
 * are what the session follows now.
 */
export function noteRunOver(session: ExtensionContext): void {
	const state = begun(session);
	if (state.waiting.length === 0) return;
	state.waiting = [];
	state.byOthers = true;
	state.told?.();
}

/** Whether the run `session` is in follows words that are not the person's. */
export function begunByOthers(session: SessionRef): boolean {
	return begun(session).byOthers === true;
}

/**
 * An answer to a read of what `line` points at named these changes.
 * One passed over as beyond the line is so no longer: its next read
 * takes it in.
 */
export function noteNamed(
	session: ExtensionContext,
	line: object,
	keys: readonly string[],
): void {
	const state = begun(session);
	const named = state.named.get(line) ?? new Set<string>();
	state.named.set(line, named);
	const beyond = state.beyond.get(line);
	for (const key of keys) {
		if (named.size >= NAMED_MOST) return;
		named.add(key);
		beyond?.delete(key);
	}
}

/**
 * Whether `line` takes in the change of this key, read now: always in
 * a run of the person's; in another's, only where one of its stack's
 * changes, `mates`, is among those the line had `read`, or what the
 * line points at names it. One passed over is kept as beyond the line
 * until a read takes it in or the person's next line; with no
 * `mates` told, since its host couldn't say its stack, it is passed
 * over and not kept, so a later read asks the host again.
 */
export function takesIn(
	session: ExtensionContext,
	line: object,
	key: string,
	read: ReadonlySet<string>,
	mates: readonly string[] | undefined,
): boolean {
	const state = begun(session);
	const theirs =
		state.byOthers !== true ||
		state.named.get(line)?.has(key) === true ||
		mates?.some((mate) => read.has(mate)) === true;
	const beyond = state.beyond.get(line) ?? new Set<string>();
	state.beyond.set(line, beyond);
	if (theirs) beyond.delete(key);
	else if (mates !== undefined) beyond.add(key);
	return theirs;
}

/**
 * Whether `line` would take in the change of this key were its diff
 * read now, as far as can be said before its host is asked for its
 * stack: in a run of the person's, or where what the line points at
 * names it. A stack-mate of a change the line had read is taken in
 * as well, which only that read can tell. Nothing is kept by asking.
 */
export function wouldTakeIn(
	session: ExtensionContext,
	line: object,
	key: string,
): boolean {
	const state = begun(session);
	return state.byOthers !== true || state.named.get(line)?.has(key) === true;
}

/** Whether the change of this key was read beyond `line`, and not taken in since. */
export function isBeyond(
	session: ExtensionContext,
	line: object,
	key: string,
): boolean {
	return begun(session).beyond.get(line)?.has(key) === true;
}

/** Forget whose words `session` follows, as it becomes another session. */
export function forgetBegun(session: ExtensionContext): void {
	const state = begun(session);
	delete state.byOthers;
	state.named = new WeakMap();
	state.beyond = new WeakMap();
	state.waiting = [];
}
