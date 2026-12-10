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
 * So a panel that stands for {@link TAKEN_BACK_AFTER_MS} with nobody
 * seen comes off the screen, and so does one standing when its session
 * goes away. The call is refused with a reason that says why and to
 * carry on, as a call held for an absence is. Nothing is approved by
 * it: a panel taken back answers as Escape does, and the call made again
 * asks again (85PKB2 000f47a8).
 *
 * The time is counted for the person, not for the panel:
 *
 * - It starts when the panel has the screen. One that waits behind
 *   another hasn't been seen, so its wait there counts for nothing.
 * - Anything that shows the person is here starts it again: a key
 *   pressed in the panel; on a terminal a key, a click, a scroll or the
 *   window gaining focus, since somebody reading a panel presses
 *   nothing; a line they say to the session; and their return from an
 *   absence, wherever they said it.
 * - Once a panel has gone unanswered, the session takes it that nobody
 *   is there until one of those is seen. Until then a call that would
 *   ask is refused at once, panels waiting their turn included, so a
 *   session nobody is at waits ten minutes once and not once for every
 *   call. A session that neither watches its window nor listens for a
 *   line could never see them, so there each call asks.
 *
 * `PI_TAKE_BACK=off` turns the ten minutes off, so a panel waits for as
 * long as it takes, as every panel did before; one standing when its
 * session goes away is taken back all the same.
 *
 * The ask tool parks its questions the same way (ask-workflow's
 * parking.ts); an approval nobody answered goes on no list, since it
 * leaves nothing to pick.
 */

import { sessionEnv, sessionSlot } from "../core/session/index.ts";
import {
	isAway,
	linesHeard,
	onAwayChange,
	onTyping,
	saidHereAt,
} from "../internal/away/state.ts";
import { sessionWants } from "../internal/session/wants.ts";
import { keysWatched, lastSeenAt } from "../ui/dock.ts";
import { OUTCOME_GLYPH } from "../ui/outcome-glyphs.ts";
import type { PromptCloser } from "../ui/types.ts";
import { reportGuard } from "./report.ts";

/** How long an approval panel stands with nobody seen before it is taken back. */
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
 * went away while it stood, the session was away already, or nobody has
 * been here since another went unanswered.
 */
type Cause = "unanswered" | "away" | "gone" | "nobody";

/** What the panel's record says of each. */
const VERDICT: Record<Cause, string> = {
	unanswered: "taken back, unanswered for ten minutes",
	away: "taken back, the person away",
	gone: "not shown, the person away",
	nobody: "taken back, nobody here since the last went unanswered",
};

/** What the guard's report adds to the title for each, where anything. */
const REPORTED: Record<Cause, string> = {
	unanswered: "",
	away: ", the person away",
	gone: ", not shown: the person away",
	nobody: ", not shown: nobody here since the last went unanswered",
};

/** What the model is told happened, for each. */
const HAPPENED: Record<Cause, string> = {
	unanswered:
		"asked the person, and nobody answered its panel in ten minutes, so it was taken back",
	away: "asked the person, and they went away while its panel stood, so it was taken back",
	gone: "didn't ask: the person is away, and it keeps nothing for their return",
	nobody:
		"didn't ask: a panel here went unanswered for ten minutes, and the person hasn't been seen here since",
};

/** What a session knows of whether anybody answers its panels. */
interface Quiet {
	/** When a panel here last went unanswered. */
	since?: number;
	/**
	 * Lowers the want that stands while calls are refused for it. The
	 * panel's own want ends with the panel, and a person at work in
	 * another window would lose the one mark that this session needs
	 * them just as it starts refusing.
	 */
	lower?: () => void;
}

function quiet(): Quiet {
	return sessionSlot<Quiet>("pi:approval-unanswered", undefined, () => ({}));
}

/** Forgets that a panel went unanswered here, for tests. */
export function resetUnanswered(): void {
	forget(quiet());
}

/** Forgets that a panel went unanswered, and lowers the want that said so. */
function forget(known: Quiet): void {
	known.since = undefined;
	known.lower?.();
	known.lower = undefined;
}

/** What the launcher says of a session whose panel went unanswered. */
const UNANSWERED_WANT =
	"A panel here went unanswered, so calls that need a yes are refused until you are seen here";

/**
 * Ends what a panel left unanswered began, once the person has been
 * seen: whatever sees them says so here, so the want that marks the
 * session comes down when they are back and not at its next call.
 */
export function settleUnanswered(): void {
	const known = quiet();
	if (known.since !== undefined) nobodySince(known);
}

/** Whether `PI_TAKE_BACK=off` has panels wait for as long as it takes. */
function waitsForGood(): boolean {
	return sessionEnv().get("PI_TAKE_BACK") === "off";
}

/**
 * When the person last showed they were here, or undefined for never:
 * in the window, by a line they said, or by ending an absence. A time
 * ahead of now, as a clock set back leaves it, is none: it would say
 * somebody is here for as long as the clock was moved.
 */
function lastHere(): number | undefined {
	const now = Date.now();
	const said = saidHereAt();
	let latest: number | undefined;
	for (const at of [lastSeenAt(), said && Date.parse(said)]) {
		if (typeof at !== "number" || at > now) continue;
		if (latest === undefined || at > latest) latest = at;
	}
	return latest;
}

/**
 * Whether a panel here went unanswered and the person hasn't been seen
 * since. Seeing them forgets it, and so does a clock set back past it,
 * which would otherwise refuse somebody plainly here until it caught
 * up: the cost of forgetting is one more panel shown. So does a
 * session where nothing watches the window or listens for a line: the
 * person could never be seen there, and its calls would be refused for
 * good, so each asks and waits its own ten minutes.
 */
function nobodySince(known: Quiet): boolean {
	if (known.since === undefined) return false;
	const here = lastHere();
	const seen = here !== undefined && here >= known.since;
	const told = keysWatched() || linesHeard();
	if (told && known.since <= Date.now() && !seen) return true;
	forget(known);
	return false;
}

/**
 * An asker for `asking`: its panel is taken back once it has stood ten
 * minutes with nobody seen, or its session goes away, and the call is
 * then refused, never approved.
 */
export function askInTime(asking: Asking): AskInTime {
	return async (show) => {
		const known = quiet();
		// Read here, since the timer runs with no conversation around it.
		const wants = sessionWants();
		const told = keysWatched() || linesHeard();
		const timed = !waitsForGood();
		if (isAway()) return { takenBack: refusalFor(asking, "gone") };
		if (timed && nobodySince(known))
			return { takenBack: refusalFor(asking, "nobody") };
		const closing = new AbortController();
		const taken: { cause?: Cause } = {};
		let settled = false;
		const takeBack = (cause: Cause): void => {
			if (settled || taken.cause !== undefined) return;
			taken.cause = cause;
			closing.abort();
		};
		let timer: ReturnType<typeof setTimeout> | undefined;
		const waitFor = (ms: number): void => {
			clearTimeout(timer);
			// A panel that has answered or been taken back waits for nobody.
			if (!timed || settled || taken.cause !== undefined) return;
			timer = setTimeout(due, ms);
			timer.unref?.();
		};
		const due = (): void => {
			if (settled || taken.cause !== undefined) return;
			// Somebody seen beside the panel is the person too.
			const here = seenFromTimer();
			const left =
				here === undefined ? 0 : here + TAKEN_BACK_AFTER_MS - Date.now();
			if (left > 0) {
				waitFor(left);
				return;
			}
			known.since = Date.now();
			// Where nobody could be seen the next call asks, so nothing is marked.
			if (told && known.lower === undefined) {
				// Beneath what stands, so a look's choices stay answerable; a
				// look that only shows something waits beneath the mark.
				const lower =
					wants.raiseBeneath?.("approval", UNANSWERED_WANT) ??
					wants.raise("approval", UNANSWERED_WANT);
				const unlisten = settleOnReturn;
				settleOnReturn = undefined;
				known.lower = () => {
					unlisten?.();
					lower();
				};
			}
			takeBack("unanswered");
		};
		const stopListening = onAwayChange((now) => {
			if (now.since !== undefined) takeBack("away");
		});
		// A line typed here, or a return said in another window with no
		// key or line here, is the person seen: neither waits for a call.
		const unlistenTyping = onTyping(() => {
			if (known.since !== undefined) nobodySince(known);
		});
		const unlistenReturn = onAwayChange((now) => {
			if (now.since === undefined && known.since !== undefined)
				nobodySince(known);
		});
		let settleOnReturn: (() => void) | undefined = () => {
			unlistenTyping();
			unlistenReturn();
		};
		try {
			const answer = await show({
				signal: closing.signal,
				get verdict() {
					return `${OUTCOME_GLYPH.cancelled} ${VERDICT[taken.cause ?? "unanswered"]}`;
				},
				shown: () => {
					if (timed && nobodySince(known)) takeBack("nobody");
					else waitFor(TAKEN_BACK_AFTER_MS);
				},
				touched: () => waitFor(TAKEN_BACK_AFTER_MS),
			});
			// An answer that crossed the taking back is not taken: nobody
			// saw which came first, and a refusal can be asked again.
			if (taken.cause === undefined) return { answer };
		} finally {
			settled = true;
			clearTimeout(timer);
			stopListening();
			settleOnReturn?.();
		}
		return { takenBack: refusalFor(asking, taken.cause) };
	};
}

/**
 * {@link lastHere} for a timer, which a host may run with no
 * conversation around it: what can't be read there is nobody seen, so
 * the panel comes down rather than the timer throwing where nothing
 * catches it.
 */
function seenFromTimer(): number | undefined {
	try {
		return lastHere();
	} catch {
		return undefined;
	}
}

/** Why the call is refused, with the report that it was. */
function refusalFor(asking: Asking, cause: Cause): string {
	if (cause === "away" || cause === "gone") {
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

/** The longest a gate's title is said at in a refusal. */
const TITLE_CHARS = 120;

/**
 * A gate's title as a refusal says it: on one line and cut to
 * {@link TITLE_CHARS}, since a title can carry words a stranger wrote, an event's
 * name or a channel's, and the refusal is the harness speaking.
 */
export function titleSaid(title: string): string {
	const line = title.replace(/\s+/g, " ").trim();
	return line.length <= TITLE_CHARS
		? line
		: `${line.slice(0, TITLE_CHARS - 1).trimEnd()}\u2026`;
}

/**
 * What the model is told when its call's panel was taken back, on a
 * room as at a desk. Where a gate names no guard, or nobody could be
 * seen, nothing is kept and no want stands, at either.
 */
function takenBackReason(asking: Asking, cause: Cause): string {
	const asker =
		asking.guard === undefined ? "its gate" : `the ${asking.guard} guard`;
	return [
		`Not done (${titleSaid(asking.title)}): ${asker} ${HAPPENED[cause]}. Nothing was sent.`,
		"Carry on with work that does not depend on it, and do not try another way round the gate.",
		cause === "gone"
			? "When the person is back, make the call again if it is still wanted and they will be asked."
			: "Do not make the call again until the person shows they are here, as a line they type does; if it is still wanted then, make it again and they will be asked.",
	].join(" ");
}
