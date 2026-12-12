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
 * This is that folder's life. A session makes its folder and marks it
 * held while it runs, and removes it at its end, so nothing pasted is
 * kept past the session. One that ended without its end being run (a
 * crash, a machine that stopped) leaves a folder nobody holds; each
 * session's start removes those, once an hour has passed since
 * anything was written in one, so a picture written just before its
 * session began is not taken.
 */

/** Where pasted pictures lie, a folder for each session beneath it. */
const PASTED_DIR = "/tmp/pi-pasted";

/** How long a folder nobody holds is left after its last write. */
export const UNHELD_MS = 60 * 60_000;

/** The folder pasted pictures lie under, as `env` names it. */
export function pastedRoot(_env: NodeJS.ProcessEnv = process.env): string {
	return PASTED_DIR;
}

/** The folder of `session` under `root`: not yet written. */
export function pastedFolder(
	_root: string,
	_session: string,
): string | undefined {
	return undefined;
}

/** Make and hold the folder of `session`: not yet written. */
export function holdPasted(
	_root: string,
	_session: string,
	_pid: number = process.pid,
): void {}

/** Remove the folder of `session`: not yet written. */
export function dropPasted(_root: string, _session: string): number {
	return 0;
}

/** Remove the folders nobody holds: not yet written. */
export function dropUnheld(
	_root: string,
	_own: string,
	_now: number = Date.now(),
	_alive: (pid: number) => boolean = () => true,
): number {
	return 0;
}
