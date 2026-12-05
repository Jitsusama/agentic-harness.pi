/**
 * Ending plain pi's process with the code that says it parked, for
 * whatever holds it to start it again: the park watch, parking or
 * starting again in place, and a room's seat starting again on the
 * harness its node laid (reload-workflow's room.ts).
 */

/** What {@link exitWith} armed, while it may still be taken back. */
let exiting: (() => void) | undefined;

/**
 * Say to the process that, whatever pi exits with, it exits with this.
 * Answers how to take back this saying alone: what was said before it
 * stands again, and one said since is left as it is, so a seat that
 * armed its exit only while it asked its node takes back nothing a
 * park armed.
 */
export function exitWith(code: number): () => void {
	const before = exiting;
	takeBackExit();
	// pi ends a quit with process.exit(0); an exit listener's code wins.
	// The window stays with its holder, which says it parked, so this
	// writes nothing: a line of its own said it twice (KP0L6A, 11 November).
	const mine = () => {
		process.exitCode = code;
	};
	exiting = mine;
	process.once("exit", mine);
	return () => {
		if (exiting !== mine) return;
		takeBackExit();
		if (before === undefined) return;
		exiting = before;
		process.once("exit", before);
	};
}

/**
 * Takes back whatever code {@link exitWith} said, for a run that stays
 * up after all, so a later quit exits as a quit rather than a park.
 */
export function takeBackExit(): void {
	if (exiting !== undefined) process.removeListener("exit", exiting);
	exiting = undefined;
}

/**
 * Leave out pi's "To resume this session" hint as a pi its holder will
 * start again exits: the holder brings the session back itself, and says
 * so in the window, so the hint only pushed his last screen up. pi prints
 * it only while stdout is a terminal, and asks once its screen has stopped
 * and every session_shutdown handler has run, so nothing after reads it.
 */
export function hideResumeHint(): void {
	Object.defineProperty(process.stdout, "isTTY", {
		value: false,
		configurable: true,
	});
}
