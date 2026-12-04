/**
 * An approval panel nobody answers is taken back.
 *
 * A panel waits for a person, and a session waits for its panel. On
 * 3 December a guard's panel on a room, where nobody sits, held its
 * session for 90 minutes: its peers' questions waited on it, and so did
 * the work it had promised (PUR3W9 bd983db9). Away mode holds a call
 * rather than ask, but only where somebody said they were leaving, and a
 * person who walks off mid-run has said nothing.
 *
 * So a panel that stands for {@link TAKEN_BACK_AFTER_MS} with no key
 * pressed comes off the screen, and so does one standing when its
 * session goes away. The call is refused with a reason that says why and
 * to carry on, as a call held for an absence is. Nothing is approved by
 * it: a panel taken back answers as Escape does, and the call made again
 * asks again (85PKB2 000f47a8).
 *
 * The time is counted for the person, not for the panel:
 *
 * - It starts when the panel has the screen. One that waits behind
 *   another hasn't been seen, so its wait there counts for nothing.
 * - Any key starts it again: one pressed in the panel, and on a
 *   terminal one pressed anywhere in the window, since a person who
 *   hopped out to the editor beside a docked panel is still there.
 * - Once a panel has gone unanswered, the session takes it that nobody
 *   is there until a key is pressed or a line typed. Until then a call
 *   that would ask is refused at once, panels waiting their turn
 *   included, so a session nobody is at waits ten minutes once and not
 *   once for every call.
 *
 * The ask tool parks its questions the same way (ask-workflow's
 * parking.ts); an approval nobody answered goes on no list, since it
 * leaves nothing to pick.
 */

import { sessionSlot } from "../core/session/index.ts";
import { onRoom, ROOM_HELD } from "../internal/away/room.ts";
import { isAway, onAwayChange, typedSince } from "../internal/away/state.ts";
import { lastKeyAt } from "../ui/dock.ts";
import { OUTCOME_GLYPH } from "../ui/outcome-glyphs.ts";
import type { PromptCloser } from "../ui/types.ts";
import { reportGuard } from "./report.ts";

/** How long an approval panel stands untouched before it is taken back. */
export const TAKEN_BACK_AFTER_MS = 10 * 60 * 1000;

/** What asking came to: the panel's answer, or why the call is refused. */
export type Asked<T> = { readonly answer: T } | { readonly takenBack: string };

/**
 * Shows an approval panel through `show`, which gives it the closer it
 * is handed, and answers what it came to.
 */
export type AskInTime = <T>(
	show: (closer: PromptCloser) => Promise<T>,
) => Promise<Asked<T>>;

/** The approval a panel asks for. */
export interface Asking {
	/** The guard that asks; a gate that names none reports nothing. */
	readonly guard?: string;
	readonly title: string;
	/** What the panel shows, as markdown, made only when it is said. */
	readonly body?: () => string;
	/**
	 * The refusal for a call held because the session went away, which
	 * also keeps it for the person's return; nothing while they are here.
	 */
	readonly heldAway: () => string | undefined;
}

/**
 * Why a call's panel isn't answered: it stood unanswered, the session
 * went away, or nobody has been here since another went unanswered.
 */
type Cause = "unanswered" | "away" | "nobody";

/** What the panel's record says of each. */
const VERDICT: Record<Cause, string> = {
	unanswered: "taken back, unanswered for ten minutes",
	away: "taken back, the person away",
	nobody: "taken back, nobody here since the last went unanswered",
};

/** What the guard's report adds to the title for each, where anything. */
const REPORTED: Record<Cause, string> = {
	unanswered: "",
	away: ", the person away",
	nobody: ", not shown: nobody here since the last went unanswered",
};

/** What the model is told happened, for each. */
const HAPPENED: Record<Cause, string> = {
	unanswered:
		"asked the person, and nobody answered its panel in ten minutes, so it was taken back",
	away: "asked the person, and they went away while its panel stood, so it was taken back",
	nobody:
		"didn't ask: a panel here went unanswered for ten minutes, and nobody has pressed a key or typed a line since",
};

/** What a session knows of whether anybody answers its panels. */
interface Quiet {
	/** When a panel here went unanswered, until somebody shows up. */
	since?: number;
}

function quiet(): Quiet {
	return sessionSlot<Quiet>("pi:approval-unanswered", undefined, () => ({}));
}

/** Forgets that a panel went unanswered here, for tests. */
export function resetUnanswered(): void {
	quiet().since = undefined;
}

/**
 * When a key was last pressed in the window, or undefined for none. One
 * stamped ahead of now, as a clock set back leaves it, is no key: it
 * would say somebody is here for as long as the clock was moved.
 */
function lastKey(): number | undefined {
	const key = lastKeyAt();
	return key === undefined || key > Date.now() ? undefined : key;
}

/**
 * Whether a panel here went unanswered and nobody has pressed a key in
 * the window or typed a line since.
 */
function nobodySince(known: Quiet): boolean {
	if (known.since === undefined) return false;
	const key = lastKey();
	const here =
		(key !== undefined && key > known.since) ||
		typedSince(new Date(known.since).toISOString());
	if (here) known.since = undefined;
	return !here;
}

/**
 * An asker for `asking`: its panel is taken back once it has stood ten
 * minutes with no key pressed, or its session goes away, and the call
 * is then refused, never approved.
 */
export function askInTime(asking: Asking): AskInTime {
	return async (show) => {
		const known = quiet();
		if (isAway()) return { takenBack: refusalFor(asking, "away") };
		if (nobodySince(known)) return { takenBack: refusalFor(asking, "nobody") };
		const closing = new AbortController();
		const taken: { cause?: Cause } = {};
		const takeBack = (cause: Cause): void => {
			if (taken.cause !== undefined) return;
			taken.cause = cause;
			closing.abort();
		};
		let timer: ReturnType<typeof setTimeout> | undefined;
		const waitFor = (ms: number): void => {
			clearTimeout(timer);
			timer = setTimeout(due, ms);
			timer.unref?.();
		};
		const due = (): void => {
			// A key pressed beside the panel is the person too.
			const key = lastKey();
			const left =
				key === undefined ? 0 : key + TAKEN_BACK_AFTER_MS - Date.now();
			if (left > 0) {
				waitFor(left);
				return;
			}
			known.since = Date.now();
			takeBack("unanswered");
		};
		const stopListening = onAwayChange((now) => {
			if (now.since !== undefined) takeBack("away");
		});
		try {
			const answer = await show({
				signal: closing.signal,
				get verdict() {
					return `${OUTCOME_GLYPH.cancelled} ${VERDICT[taken.cause ?? "unanswered"]}`;
				},
				shown: () => {
					if (taken.cause !== undefined) return;
					if (nobodySince(known)) takeBack("nobody");
					else waitFor(TAKEN_BACK_AFTER_MS);
				},
				touched: () => {
					if (taken.cause === undefined) waitFor(TAKEN_BACK_AFTER_MS);
				},
			});
			// An answer that crossed the taking back is not taken: nobody
			// saw which came first, and a refusal can be asked again.
			if (taken.cause === undefined) return { answer };
		} finally {
			clearTimeout(timer);
			stopListening();
		}
		return { takenBack: refusalFor(asking, taken.cause) };
	};
}

/** Why the call is refused, with the report that it was. */
function refusalFor(asking: Asking, cause: Cause): string {
	if (cause === "away") {
		const held = asking.heldAway();
		if (held !== undefined) return held;
	}
	if (asking.guard !== undefined) {
		const markdown = asking.body?.();
		reportGuard({
			guard: asking.guard,
			kind: "unanswered",
			title: `${asking.title}${REPORTED[cause]}`,
			...(markdown ? { body: markdown } : {}),
		});
	}
	return takenBackReason(asking, cause);
}

/** What the model is told when its call's panel was taken back. */
function takenBackReason(asking: Asking, cause: Cause): string {
	const asker =
		asking.guard === undefined ? "its gate" : `the ${asking.guard} guard`;
	return [
		`Not done (${asking.title}): ${asker} ${HAPPENED[cause]}. Nothing was sent.`,
		"Carry on with work that does not depend on it, and do not try another way round the gate.",
		"Do not make the call again until the person shows they are here, as a line they type does; if it is still wanted then, make it again and they will be asked.",
		...(onRoom() ? [ROOM_HELD] : []),
	].join(" ");
}
