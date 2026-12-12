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
 */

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

/**
 * Keep `proc` running through a terminal stop signal for as long as
 * it lives. Stubbed: guards afresh at each call until the fix.
 */
export function keepsRunning(proc: Stoppable): void {
	staysRunning(proc);
}
