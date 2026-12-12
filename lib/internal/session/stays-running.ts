/**
 * A pi nothing would wake is never left stopped.
 *
 * pi's suspend key stops pi the way a shell's job control expects: it
 * gives the terminal back and sends its own process group the terminal
 * stop signal, to be continued by the shell's `fg`. A session a holder
 * keeps has no such shell above it, so nothing ever continues it: on
 * 12 December a held session Joel was typing into stood stopped, its
 * window blank, until somebody continued it by hand.
 *
 * Hearing the stop signal is what keeps a process from stopping at
 * it, so a held pi hears it and continues its whole group at once: pi
 * itself, which draws its screen again when continued, and anything
 * in the group the signal did stop.
 *
 * The guard is its process's, not a session's or a load's: a reload
 * evaluates this module afresh, and a guard that came off at a
 * session's end left a held pi stoppable until the next one started.
 *
 * Known wrong: a stop taken while pi waits synchronously on a child
 * in its group, as on the person's editor, is not undone until that
 * child ends, since the wake runs only when pi's event loop turns.
 */

import { processGlobal } from "../process/process-global.ts";

/** The part of a process this needs. */
export interface Stoppable {
	on(signal: "SIGTSTP", heard: () => void): unknown;
	off(signal: "SIGTSTP", heard: () => void): unknown;
	kill(pid: number, signal: "SIGCONT"): unknown;
}

/** What a held session says when its suspend key is pressed. */
export const SUSPEND_SAID =
	"Suspend is off in a held session: nothing above it would wake it once stopped, so it keeps running.";

/**
 * Keep `proc` running through a terminal stop signal, however it was
 * sent, and continue the rest of its group. Answers what ends that.
 */
export function staysRunning(proc: Stoppable): () => void {
	const wake = () => {
		try {
			proc.kill(0, "SIGCONT");
		} catch {
			// A group that can't be signalled is one this can't wake; the
			// process itself heard the signal and so never stopped.
		}
	};
	proc.on("SIGTSTP", wake);
	return () => {
		proc.off("SIGTSTP", wake);
	};
}

/** Where a process's guards are kept, whichever load made them. */
const GUARDS = "agentic-harness.session.stays-running";

/**
 * Keep `proc` running through a terminal stop signal for as long as
 * it lives, whichever load of this module asks. The asking load's
 * listener goes on before the earlier load's comes off, so the
 * process is never unheard, and the earlier load's code is let go.
 */
export function keepsRunning(proc: Stoppable): void {
	const guards = processGlobal(
		GUARDS,
		() => new WeakMap<Stoppable, () => void>(),
	);
	const endEarlier = guards.get(proc);
	guards.set(proc, staysRunning(proc));
	endEarlier?.();
}
