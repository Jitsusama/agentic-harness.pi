/**
 * Pictures pasted into a session from another machine.
 *
 * A window on one machine can show a session that runs on another, and
 * Ctrl+V there reads the clipboard of the machine the person sits at.
 * What shows the session puts a pasted picture on the session's
 * machine as a file and pastes its path, as pi's own paste leaves one.
 * A writer on another machine can't know a session's own temporary
 * folder, so the file goes in a folder named the same everywhere:
 * `/tmp/pi-pasted/SESSION/`.
 *
 * This is how long such a picture is kept: a day, by its age alone.
 */

/** Where pasted pictures lie, a folder for each session beneath it. */
const PASTED_DIR = "/tmp/pi-pasted";

/** The variable that names another folder, which is how the tests do. */
const PASTED_VARIABLE = "PI_PASTED_DIR";

/** How long a pasted picture is kept after it was written. */
export const KEPT_MS = 24 * 60 * 60_000;

/** The folder pasted pictures lie under, as `env` names it. */
export function pastedRoot(env: NodeJS.ProcessEnv = process.env): string {
	return env[PASTED_VARIABLE] || PASTED_DIR;
}

/** What one pass took away. */
export interface Left {
	/** Pictures, and pieces of pictures that never arrived whole. */
	readonly files: number;
	/** Folders left empty. */
	readonly folders: number;
}

/** Takes away what is past its day under `root`: nothing, until the mend. */
export function leavePasted(_root: string, _now: number = Date.now()): Left {
	return { files: 0, folders: 0 };
}
