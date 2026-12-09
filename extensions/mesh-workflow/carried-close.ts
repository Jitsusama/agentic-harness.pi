/**
 * Closing a session whose work was carried elsewhere, as the person's
 * Carry (pausing.ts) and an ordered one (ordered-carry.ts) both close
 * it, and saying where that close failed.
 *
 * A host's close lands, or fails, after it is asked; one that does
 * neither would leave the session closing for good, every run it then
 * stops ended without a word. So a close that hasn't landed within its
 * deadline counts as failed. A failure is said once, whichever comes
 * first, a failure told, a throw or the deadline, and from then each
 * run the session stops says why: its work runs elsewhere. A close that
 * lands past its deadline says so, so what was said of it isn't left
 * standing, and one that fails past it says its own reason once, which
 * the deadline's couldn't.
 *
 * A close whose session is then said never to have left, as where its
 * node said the carry failed before anything started elsewhere, says
 * nothing more: its deadline is put down and its window's hand-over
 * taken back, since a line that the session's runs are stopped, said
 * once it takes them again, is the newest one its journal's reader
 * believes. The close itself was asked and may still land.
 *
 * Nothing here asks a person to end the session: a host's later close
 * joins the one that hangs (SessionHost.finish), so it couldn't.
 *
 * A window its holder keeps is handed to the carried join before the
 * close (carried-window.ts), so the close ends as a park and the window
 * joins the session where it went; a close that fails takes the telling
 * back, so the window never joins a twin of a session still here. One
 * whose holder can't be told says why before it closes, and that it
 * closes rather than joining, so it never closes without a word.
 */

import { messageOf } from "../../lib/internal/carry/message.ts";
import type { HandOver } from "./in-place.ts";

/** How long a carried session's close may take before it counts as failed. */
export const CLOSE_WAIT_MS = 2 * 60_000;

/** A carried session's close, asked. */
export interface CarriedClose {
	/** The machine its work went to, once its close failed; else nothing. */
	readonly goneTo: () => string | undefined;
	/**
	 * The session never left: this close says nothing more of failing,
	 * and a window handed to the join is taken back.
	 */
	readonly neverLeft: () => void;
}

/** What closing a carried session needs. */
export interface ClosingCarried {
	/** The machine its work was carried to. */
	readonly to: string;
	/**
	 * Ask the close, telling `failed` where it fails after this returns
	 * and `closed` where it lands; one that fails at once may throw.
	 */
	readonly close: (
		failed: (error: unknown) => void,
		closed: () => void,
	) => void;
	/** Say that it couldn't close, with `why`; never throws. */
	readonly unclosed: (why: string) => void;
	/** Say that it closed after all, once `unclosed` was said; never throws. */
	readonly closedLate: () => void;
	/**
	 * Say that its window closes rather than joining the session where it
	 * went, with `why` its holder couldn't be told; never throws.
	 */
	readonly unhanded: (why: string) => void;
	/** How long the close may take; {@link CLOSE_WAIT_MS} unless a test names less. */
	readonly closeMs?: number;
	/**
	 * How the window hands itself to the carried join, where its holder
	 * keeps it; with none, or one whose holder can't be told, the close
	 * ends the window as before.
	 */
	readonly handOver?: HandOver;
}

/** Closes a carried session as `closing` says, failing it past its deadline. */
export function closeCarried(closing: ClosingCarried): CarriedClose {
	const closeMs = closing.closeMs ?? CLOSE_WAIT_MS;
	let settled = false;
	let saidLate = false;
	let timedOut = false;
	let saidWhyLate = false;
	let stoodDown = false;
	let goneTo: string | undefined;
	// Told before the close, so the quit it ends in is a park its holder
	// answers with the join; untold, the close ends the window as before.
	const untold = closing.handOver?.tell();
	const handedOver = closing.handOver !== undefined && untold === undefined;
	if (untold !== undefined) closing.unhanded(untold);
	const settle = (): boolean => {
		if (settled) return false;
		settled = true;
		clearTimeout(deadline);
		return true;
	};
	const failed = (error: unknown): void => {
		// The session takes runs here again: nothing says they are stopped.
		if (stoodDown) return;
		if (!settle()) {
			// Only the deadline's failure lacks a reason, and a close that
			// landed since has nothing left to fail.
			if (!timedOut || saidLate || saidWhyLate) return;
			saidWhyLate = true;
			closing.unclosed(`it failed after its deadline: ${messageOf(error)}`);
			return;
		}
		goneTo = closing.to;
		if (handedOver) closing.handOver?.untell();
		closing.unclosed(messageOf(error));
	};
	const deadline = setTimeout(() => {
		failed(new Error(`it hadn't closed after ${closeMs / 1000} s`));
		timedOut = true;
	}, closeMs);
	// A close that lands ends the process; the deadline mustn't hold it.
	deadline.unref?.();
	if (handedOver) closing.handOver?.quiet();
	try {
		closing.close(failed, () => {
			// Said never to have left, it takes runs here again: a close that
			// lands after is told to nobody, and its window joins nothing.
			if (stoodDown) return;
			if (settle() || goneTo === undefined || saidLate) return;
			saidLate = true;
			// The deadline took the hand-over back; the session went all the
			// same, so the window is handed to where it went after all.
			const again = handedOver ? closing.handOver?.tell() : undefined;
			closing.closedLate();
			if (!handedOver) return;
			if (again === undefined) closing.handOver?.quiet();
			else closing.unhanded(again);
		});
	} catch (error) {
		failed(error);
	}
	return {
		goneTo: () => goneTo,
		neverLeft: () => {
			stoodDown = true;
			// One that failed already took its hand-over back as it said so.
			if (settle() && handedOver) closing.handOver?.untell();
		},
	};
}

/**
 * The hand-over a carried close takes, as a field to spread: the one
 * `of` gives for `to`, or none where there is none.
 */
export function handingOver(
	of: ((to: string) => HandOver | undefined) | undefined,
	to: string,
): { readonly handOver?: HandOver } {
	const handOver = of?.(to);
	return handOver === undefined ? {} : { handOver };
}

/**
 * What a carried session says when its window closes rather than joining
 * it on `to`, since its holder couldn't be told the join (`why`).
 */
export function unhandedWindow(to: string, why: string): string {
	return `This window closes rather than joining the session on ${to}, since ${why}. Reach it there with mycelium's attach.`;
}

/** What a run stopped once its session's close failed says. */
export function stoppedRun(goneTo: string): string {
	return `This run is stopped: the session was carried to ${goneTo} and runs there.`;
}
