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

import {
	chmodSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

/** Where pasted pictures lie, a folder for each session beneath it. */
const PASTED_DIR = "/tmp/pi-pasted";

/** The variable that names another folder, which is how the tests do. */
const PASTED_VARIABLE = "PI_PASTED_DIR";

/** The file in a session's folder that says which process holds it. */
const HELD = ".held";

/** What a pasted picture's file is named, as pi's own paste names one. */
const PASTED = /^pi-clipboard-[A-Za-z0-9._-]+$/;

/** How long a folder nobody holds is left after its last write. */
export const UNHELD_MS = 60 * 60_000;

/** A session's id as a folder's name: one plain name, never a path. */
const SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/** The folder pasted pictures lie under, as `env` names it. */
export function pastedRoot(env: NodeJS.ProcessEnv = process.env): string {
	return env[PASTED_VARIABLE] || PASTED_DIR;
}

/**
 * The folder of `session` under `root`, or nothing where its id is no
 * plain name, which would lead out of `root`.
 */
export function pastedFolder(
	root: string,
	session: string,
): string | undefined {
	return SESSION.test(session) ? join(root, session) : undefined;
}

/** Whether a folder, and no link to one, stands at `path`. */
function isFolder(path: string): boolean {
	return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

/**
 * Make the folder of `session` under `root`, for this user alone, and
 * mark it held by the process `pid`. Never throws: a folder that can't
 * be made takes no paste, which whoever writes there says.
 */
export function holdPasted(
	root: string,
	session: string,
	pid: number = process.pid,
): void {
	const folder = pastedFolder(root, session);
	if (folder === undefined) return;
	try {
		mkdirSync(root, { recursive: true, mode: 0o700 });
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		// Written only into a folder, never through a link standing there.
		if (!isFolder(folder)) return;
		// One made before this by whoever pastes may stand open to others.
		chmodSync(folder, 0o700);
		writeFileSync(join(folder, HELD), `${pid}\n`, { mode: 0o600 });
	} catch {
		// Nothing held: a start removes it as it would any unheld folder.
	}
}

/**
 * Remove the folder of `session` under `root` and each pasted picture
 * in it, and answer how many pictures went. A link is removed as itself
 * and never followed. A file of any other name and a folder within are
 * left, with the folder that holds them: nothing pasted makes one.
 * Never throws.
 */
export function dropPasted(root: string, session: string): number {
	const folder = pastedFolder(root, session);
	if (folder === undefined) return 0;
	let gone = 0;
	try {
		if (!isFolder(folder)) return 0;
		// In one order on every machine, so what is left is the same.
		for (const name of readdirSync(folder).sort()) {
			const path = join(folder, name);
			// Only what a paste made, and the mark: a root named by mistake
			// holds other folders, whose files are nobody's to remove here.
			if (name !== HELD && !PASTED.test(name)) continue;
			if (isFolder(path)) continue;
			unlinkSync(path);
			if (name !== HELD) gone += 1;
		}
		rmdirSync(folder);
	} catch {
		// What could not go is left for the next start to try.
	}
	return gone;
}

/** Whether a process with this id runs here, as far as a signal can tell. */
function runs(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// Another user's process is there all the same.
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

/** The process a folder says holds it, or none where it says none. */
function holderOf(folder: string): number | undefined {
	try {
		const pid = Number(readFileSync(join(folder, HELD), "utf8").trim());
		return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined;
	} catch {
		return undefined;
	}
}

/** When anything in `folder`, or the folder itself, was last written. */
function lastWritten(folder: string): number {
	let last = lstatSync(folder).mtimeMs;
	for (const name of readdirSync(folder)) {
		const stat = lstatSync(join(folder, name), { throwIfNoEntry: false });
		if (stat !== undefined && stat.mtimeMs > last) last = stat.mtimeMs;
	}
	return last;
}

/**
 * Remove every session's folder under `root` that nobody holds, but
 * for that of `own`, and answer how many folders went. A folder is
 * held while the process it names runs, and one written within the
 * last {@link UNHELD_MS} is left whoever holds it. Never throws.
 */
export function dropUnheld(
	root: string,
	own: string,
	now: number = Date.now(),
	alive: (pid: number) => boolean = runs,
): number {
	let gone = 0;
	let names: string[];
	try {
		if (!isFolder(root)) return 0;
		names = readdirSync(root);
	} catch {
		return 0;
	}
	for (const name of names) {
		if (name === own) continue;
		const folder = pastedFolder(root, name);
		if (folder === undefined) continue;
		try {
			if (!isFolder(folder)) continue;
			const holder = holderOf(folder);
			if (holder !== undefined && alive(holder)) continue;
			if (now - lastWritten(folder) < UNHELD_MS) continue;
		} catch {
			continue;
		}
		dropPasted(root, name);
		if (!isFolder(folder)) gone += 1;
	}
	return gone;
}
