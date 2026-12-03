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
 * So a panel left untouched for {@link TAKEN_BACK_AFTER_MS} comes off
 * the screen, and so does one standing when its session goes away. The
 * call is refused with a reason that says why and to carry on, as a call
 * held for an absence is. Each key pressed in the panel starts the time
 * again, so one being read, scrolled or written in is never taken from
 * under its reader (85PKB2 000f47a8). Nothing is approved by it: a panel
 * taken back answers as Escape does, and the call made again asks again.
 * The ask tool parks its questions the same way (ask-workflow's
 * parking.ts); a taken-back approval goes on no list, since it leaves
 * nothing to pick.
 */

import { onRoom, ROOM_HELD } from "../internal/away/room.ts";
import { onAwayChange } from "../internal/away/state.ts";
import { OUTCOME_GLYPH } from "../ui/outcome-glyphs.ts";
import type { PromptCloser } from "../ui/types.ts";
import { reportGuard } from "./report.ts";

/** How long an approval panel stands untouched before it is taken back. */
export const TAKEN_BACK_AFTER_MS = 10 * 60 * 1000;

/** What asking came to: the panel's answer, or why the call is held. */
export type Asked<T> = { readonly answer: T } | { readonly held: string };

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

type Cause = "unanswered" | "away";

/** What the panel's record says of each. */
const VERDICT: Record<Cause, string> = {
	unanswered: "taken back, unanswered for ten minutes",
	away: "taken back, the person away",
};

/** What the guard's report adds to the title for each. */
const REPORTED: Record<Cause, string> = {
	unanswered: "unanswered",
	away: "the person away",
};

/** What the model is told happened, for each. */
const HAPPENED: Record<Cause, string> = {
	unanswered: "nobody answered its panel in ten minutes",
	away: "the person went away while its panel stood",
};

/**
 * An asker for `asking`: its panel is taken back once it has stood
 * untouched for ten minutes, or its session goes away, and the call is
 * then held, never approved.
 */
export function askInTime(asking: Asking): AskInTime {
	return async (show) => {
		const closing = new AbortController();
		const taken: { cause?: Cause } = {};
		const takeBack = (cause: Cause): void => {
			if (taken.cause !== undefined) return;
			taken.cause = cause;
			closing.abort();
		};
		let timer: ReturnType<typeof setTimeout> | undefined;
		const startWaiting = (): void => {
			clearTimeout(timer);
			timer = setTimeout(() => takeBack("unanswered"), TAKEN_BACK_AFTER_MS);
			timer.unref?.();
		};
		const stopListening = onAwayChange((now) => {
			if (now.since !== undefined) takeBack("away");
		});
		startWaiting();
		try {
			const answer = await show({
				signal: closing.signal,
				get verdict() {
					return `${OUTCOME_GLYPH.cancelled} ${VERDICT[taken.cause ?? "unanswered"]}`;
				},
				touched: () => {
					if (taken.cause === undefined) startWaiting();
				},
			});
			// An answer that crossed the taking back is not taken: nobody
			// saw which came first, and a refusal can be asked again.
			if (taken.cause === undefined) return { answer };
		} finally {
			clearTimeout(timer);
			stopListening();
		}
		return { held: heldFor(asking, taken.cause) };
	};
}

/** Why the call is held, with the report that it was. */
function heldFor(asking: Asking, cause: Cause): string {
	if (cause === "away") {
		const held = asking.heldAway();
		if (held !== undefined) return held;
	}
	if (asking.guard !== undefined) {
		const markdown = asking.body?.();
		reportGuard({
			guard: asking.guard,
			kind: "held",
			title: `${asking.title}, ${REPORTED[cause]}`,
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
		`Not done (${asking.title}): ${asker} asked the person, and ${HAPPENED[cause]}, so it was taken back. Nothing was sent.`,
		"Carry on with work that does not depend on it, and do not try another way round the gate.",
		"Do not make the call again until the person shows they are here, as a line they type does; if it is still wanted then, make it again and they will be asked.",
		...(onRoom() ? [ROOM_HELD] : []),
	].join(" ");
}
