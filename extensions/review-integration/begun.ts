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
 * from a run another session's words began until the person's next
 * line, a change first read is theirs only where a program can say
 * so without that reading: its host puts it in the stack of a change
 * the line had already read, or an answer to a read of the link the
 * line points at names it (lib/core/review/posting/pointed.ts). Any
 * other is beyond the line, and is said so, never as one to read
 * again; their next line ends that, and a read after it takes the
 * change in as any read in a run of theirs does.
 *
 * Whose words: a peer's message that starts a run, a peer's or the
 * machine's steer that starts one, and the words a session was
 * started with where nobody's ask. A turn the harness starts itself,
 * a round reporting or a context compacted, continues whatever came
 * before it, as does a run that follows one with no words between.
 * Not held: a peer's message read into a run the person's line
 * began. It began nothing, and messages reach a busy session every
 * minute, so holding it would put most of a review they asked for
 * back to a second word. Nor is the host's word on a stack more than
 * the host's: whoever may open a change there on the branch of one
 * the line had read has put it in that stack.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../../lib/core/session/index.ts";

/** The most changes kept as named by what one line points at. */
const NAMED_MOST = 200;

/** Whose words a session follows, and what its pointing lines hold. */
interface Begun {
	/** Set from a run another's words began until the person's next line. */
	byOthers?: true;
	/** For each pointing line, the changes that what it points at names. */
	named: WeakMap<object, Set<string>>;
	/** For each pointing line, the changes read beyond it. */
	beyond: WeakMap<object, Set<string>>;
}

/** What `session` holds of this, kept for its life in this process. */
function begun(session: ExtensionContext): Begun {
	return sessionSlot<Begun>("pi:review-begun", session, () => ({
		named: new WeakMap(),
		beyond: new WeakMap(),
	}));
}

/** Words reached `session` that begin a run, or a line of the person's did. */
export function noteBegun(
	session: ExtensionContext,
	by: "theirs" | "others",
): void {
	const state = begun(session);
	if (by === "others") {
		state.byOthers = true;
		return;
	}
	delete state.byOthers;
	state.beyond = new WeakMap();
}

/** Whether the run `session` is in follows words that are not the person's. */
export function begunByOthers(session: ExtensionContext): boolean {
	return begun(session).byOthers === true;
}

/** An answer to a read of what `line` points at named these changes. */
export function noteNamed(
	session: ExtensionContext,
	line: object,
	keys: readonly string[],
): void {
	const state = begun(session);
	const named = state.named.get(line) ?? new Set<string>();
	state.named.set(line, named);
	for (const key of keys) {
		if (named.size >= NAMED_MOST) return;
		named.add(key);
	}
}

/**
 * Whether `line` takes in the change of this key, read now: always in
 * a run of the person's; in another's, only where one of its stack's
 * changes, `mates`, is among those the line had `read`, or what the
 * line points at names it. One passed over is kept as beyond the line
 * until a read takes it in or the person's next line.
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
	else beyond.add(key);
	return theirs;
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
}
