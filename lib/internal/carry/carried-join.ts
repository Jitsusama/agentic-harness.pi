/**
 * Finding where a carried session arrived, so the window it left can
 * join it there: the node's row for the same session on the machine it
 * was carried to, with the words that join it from this machine, as a
 * room's lane is joined over its provider's ssh (scripts/carried-join.ts).
 *
 * A carry writes its done file and closes; mycelium starts the session
 * on the other machine after, which may wait on its quest's share, so
 * the row is looked for again and again, each wait longer than the
 * last, for as long as its window is told to: {@link ARRIVAL_WAIT_MS},
 * and longer by what the carry sent (crossing.ts). A row on another machine than
 * the one it went to is a stale copy of this end's and never joined;
 * nor is a row with no words, as one not yet held there.
 *
 * The carry may also fail after it closed the session and before
 * anything started there, which its node says in a word beside the
 * done file (carry-failed.ts). No row ever comes of that, so the look
 * that finds the word ends the wait, and the window ends: the node
 * starts the session here again once no hold names it, under the fence
 * it kept for it ({@link failedSays}).
 */

import type { NodeSession } from "../../mesh/node.ts";
import { count } from "../../ui/count.ts";
import type { ArrivalSaid } from "./arrival-home.ts";
import { type FailedWord, stepSaid } from "./carry-failed.ts";

/**
 * How long a carried session may take to arrive before the window gives
 * up, where nothing says how much its carry sent.
 */
export const ARRIVAL_WAIT_MS = 20 * 60_000;

/** The first wait between looks; each after is twice the last. */
const FIRST_PAUSE_MS = 1000;

/** The longest wait between looks. */
const LONGEST_PAUSE_MS = 15_000;

/**
 * How long a node waits, once it said a carry failed, for no hold to
 * name the session before it starts it here again; past that it starts
 * nothing. A window that waits on the carry holds the session until it
 * ends, so it must end well inside this: its longest wait between
 * looks, and the time its node may take to answer one, come to under
 * half of it.
 */
export const NODE_STARTS_WITHIN_MS = 60_000;

/** The most files an arrival lacked that the window names; the rest it counts. */
const MOST_LACKING_NAMED = 5;

/**
 * Up to five of `names` as one phrase, each in quotes, since they are
 * another machine's words and not this window's, and the rest counted.
 */
function namedFew(names: readonly string[]): string {
	const shown = names.slice(0, MOST_LACKING_NAMED).map((name) => `"${name}"`);
	const more = names.length - shown.length;
	const all = more > 0 ? [...shown, `${more} more`] : shown;
	const last = all[all.length - 1] ?? "";
	return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${last}` : last;
}

/** What looking for a carried session's arrival needs. */
export interface ArrivalLooking {
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly sessions: () => Promise<readonly NodeSession[] | undefined>;
	/** Say one line in the window. */
	readonly say: (line: string) => void;
	/** Now, in epoch milliseconds. */
	readonly now: () => number;
	/** Wait `ms` before looking again. */
	readonly pause: (ms: number) => Promise<void>;
	/**
	 * What the machine it went to said home of how its arrival ended
	 * since this carry, where it said anything that counts.
	 */
	readonly ended?: () => ArrivalSaid | undefined;
	/**
	 * The step this carry failed at and when its node said so, where it
	 * said the carry failed before anything started on the machine it
	 * was for.
	 */
	readonly failed?: () => FailedWord | undefined;
}

/**
 * Where looking for an arrival came to: its words, why it gave up, or
 * the step its carry failed at before it left.
 */
export type Arrival =
	| { readonly attach: readonly string[] }
	| { readonly gaveUp: string }
	| { readonly failed: FailedWord };

/**
 * Looks for `session` arrived on `to` until it has words to join it by,
 * saying once that the window waits for it, and giving up, saying why,
 * after `waitMs`, or at the look that finds the machine it went to
 * said its arrival didn't come whole: no row comes of that arrival, and
 * on 7 December a window waited its twenty minutes on one. What that
 * machine said is quoted as its claim. A row with words is joined
 * whatever was said, and a word that it came whole changes nothing.
 * It ends too at the look that finds this machine's node said the
 * carry failed before anything started there, answering its word.
 */
export async function arrivalOf(
	looking: ArrivalLooking,
	session: string,
	to: string,
	waitMs: number = ARRIVAL_WAIT_MS,
): Promise<Arrival> {
	const began = looking.now();
	let pause = FIRST_PAUSE_MS;
	let said = false;
	for (;;) {
		const rows = await looking.sessions();
		const there = rows?.find(
			(row) =>
				row.id === session &&
				row.machine !== undefined &&
				sameMachine(row.machine, to) &&
				row.attach !== undefined,
		);
		if (there?.attach !== undefined) return { attach: there.attach };
		const failed = looking.failed?.();
		if (failed !== undefined) return { failed };
		const ended = looking.ended?.();
		if (ended !== undefined && !ended.whole) {
			const lacked =
				ended.lacking.length > 0
					? ` It said it still lacked ${namedFew(ended.lacking)}.`
					: "";
			return {
				gaveUp: `${to} says the session arrived there and didn't come whole: "${ended.why}"${lacked} So this window can't join it; \`mycelium sessions\` says where it is.`,
			};
		}
		if (looking.now() - began >= waitMs) {
			const minutes = Math.max(1, Math.round(waitMs / 60_000));
			return {
				gaveUp: `It hadn't arrived on ${to} after ${count(minutes, "minute")}, so this window can't join it; \`mycelium sessions\` says where it is.`,
			};
		}
		if (!said) {
			said = true;
			looking.say(
				`Carried to ${to}; this window joins it there once it arrives.`,
			);
		}
		await looking.pause(pause);
		pause = Math.min(pause * 2, LONGEST_PAUSE_MS);
	}
}

/**
 * What a window whose look gave up, saying `gaveUp`, says after it.
 * Where its holder `parks` it, the window stays and the join is what
 * a wake starts, so it looks again: an arrival may take longer than one
 * look, and a hold nobody watches gets no key. Its holder says what
 * wakes it; a Ctrl-C stops a look, which is how such a window is
 * closed. Where none does, a key closes it, once the person has read
 * why.
 */
export function gaveUpSays(gaveUp: string, parks: boolean): string {
	return parks
		? `${gaveUp} This window looks for it again once it is woken; Ctrl-C while it looks closes it.`
		: `${gaveUp} Press any key to close this window.`;
}

/**
 * What a window says at `now` of a carry of `session` to `to` that
 * `failed` before anything started there, as it ends. It starts
 * nothing itself: a holder runs what it is named in its own
 * environment, and a window's pi would run in the window's, neither
 * under the fence the session was started with, which its node kept
 * and starts it under. Its node starts it only within
 * {@link NODE_STARTS_WITHIN_MS} of saying so, so a window that finds
 * the word later, as one woken again or a join typed by hand does,
 * or finds one that doesn't say when it was said, promises no start:
 * it says what opens the session here. Nor does one whose word is
 * stamped ahead of `now` by more than {@link STAMPED_AHEAD_MS}: its
 * node writes the word by this machine's own clock, so such a word
 * was said before that clock was set back, or by something else, and
 * would read as fresh for good. Where the
 * window `stays` for a key, which it may only once no start is
 * coming, the line says so.
 */
export function failedSays(
	to: string,
	failed: FailedWord,
	session: string,
	now: number,
	stays = false,
): string {
	const minutes = Math.round(NODE_STARTS_WITHIN_MS / 60_000);
	const within = count(minutes, "minute");
	const still = `Its carry to ${to} failed at the ${stepSaid(failed.step)}, before anything started there, so the session is still this machine's.`;
	if (nodeStartsStill(failed, now)) {
		return `${still} Its node starts it here again within ${within}; \`mycelium sessions\` says where it is.`;
	}
	const age = failed.said === undefined ? undefined : now - failed.said;
	const long = (past: number) => {
		const ago = Math.round(past / 60_000);
		// Rounded down to the wait itself, it would read as inside it.
		return ago > minutes ? count(ago, "minute") : `over ${within}`;
	};
	const when =
		age === undefined
			? "its word doesn't say when that was"
			: age < 0
				? "its word is stamped ahead of this machine's clock"
				: `it said so ${long(age)} ago`;
	const key = stays ? " Press any key to close this window." : "";
	return `${still} Its node starts it here again only within ${within} of saying so, and ${when}: \`mycelium sessions\` says whether it runs, and where it runs nowhere, \`pi --session ${session}\` opens it here, under the fence of the shell it is typed in and not the one its node kept for it.${key}`;
}

/**
 * Whether its node may still start a session whose carry it said
 * `failed`, at `now`: only within {@link NODE_STARTS_WITHIN_MS} of
 * saying so, by a word that says when and isn't stamped ahead by
 * more than {@link STAMPED_AHEAD_MS}. While it may, a window that
 * holds the session keeps that start back, so it ends at once; past
 * it, the window may stay to be read.
 */
export function nodeStartsStill(failed: FailedWord, now: number): boolean {
	if (failed.said === undefined) return false;
	const age = now - failed.said;
	return age >= -STAMPED_AHEAD_MS && age <= NODE_STARTS_WITHIN_MS;
}

/**
 * How far ahead of this machine's clock a word may be stamped and
 * still read as just said: a stamp rounded up to its second, or a
 * clock stepped back a moment between the write and the look, would
 * otherwise have a window stay for a key through the very minute its
 * node starts the session in, and so keep that start back. A word
 * this little ahead stops reading as fresh moments later than it
 * should, and no longer.
 */
export const STAMPED_AHEAD_MS = 2_000;

/**
 * Whether two names name one machine: mycelium may say `kestrel.local`
 * where a carry was asked for `kestrel`, so each is read by its name
 * before the first dot, in any case.
 */
export function sameMachine(one: string, other: string): boolean {
	const short = (name: string) => name.split(".")[0]?.toLowerCase() ?? "";
	return short(one) !== "" && short(one) === short(other);
}

/**
 * What a terminal in raw mode reads for a Ctrl-C and a Ctrl-\, each of
 * which stopped the wait before its keyboard was taken.
 */
const STOPPING_KEYS = ["\u0003", "\u001c"];

/** The window's keyboard, as a terminal's stdin gives it. */
export interface KeyInput {
	/** Whether it is in raw mode now, where a terminal says. */
	readonly isRaw?: boolean;
	setRawMode?(raw: boolean): unknown;
	resume(): unknown;
	pause(): unknown;
	on(event: "data", listener: (chunk: unknown) => void): unknown;
	off(event: "data", listener: (chunk: unknown) => void): unknown;
}

/** The keys a window takes while it waits for an arrival. */
export interface WaitingKeys {
	/** The first key typed from now on, after any typed while it waited. */
	readonly next: () => Promise<void>;
	/** Gives the keyboard back as it was, for what the window runs next. */
	readonly release: () => void;
}

/**
 * Takes every key typed into `input` while the window waits, so none
 * typed in that wait closes the give-up line before it is read: only a
 * key typed once `next` is asked answers it. A Ctrl-C or a Ctrl-\ still
 * stops the wait (`interrupt`), as each did before the keyboard was
 * taken. Released, the keyboard is left in the mode it was found in, for
 * the join the window runs.
 */
export function keysWhileWaiting(
	input: KeyInput,
	interrupt: () => void,
): WaitingKeys {
	// Any other key typed before the give-up line is shown answers nothing.
	const swallow = (chunk: unknown) => {
		const typed = String(chunk);
		if (STOPPING_KEYS.some((key) => typed.includes(key))) interrupt();
	};
	const wasRaw = input.isRaw === true;
	input.setRawMode?.(true);
	input.on("data", swallow);
	input.resume();
	const release = () => {
		input.off("data", swallow);
		input.pause();
		input.setRawMode?.(wasRaw);
	};
	return {
		next: () => {
			input.off("data", swallow);
			return new Promise<void>((pressed) => {
				const once = () => {
					input.off("data", once);
					pressed();
				};
				input.on("data", once);
			});
		},
		release,
	};
}
