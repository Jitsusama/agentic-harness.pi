/**
 * The note a hosted conversation leaves as its host closes it for a
 * carry, naming the machine it went to, so a window viewing it joins it
 * there rather than closing (host-holds.ts's viewingWords, then
 * scripts/carried-join.ts). A view's attach ends 0 however its host
 * closed the conversation, so the note is how the window tells a carry
 * from a close.
 *
 * It sits in this machine's runtime folder, one file a session, where
 * the host's conversation and the window's join both reach it. The join
 * takes it as it reads it, so a later view never takes a carry long
 * done for one of its own; a close that fails takes it back.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The carried join (scripts/carried-join.ts), beside this package's
 * scripts, in the version this process loaded.
 */
export const CARRIED_JOIN_SCRIPT = fileURLToPath(
	new URL("../../../scripts/carried-join.ts", import.meta.url),
);

/** Where `session`'s carried note sits on this machine. */
export function carriedNotePath(
	session: string,
	env: NodeJS.ProcessEnv = process.env,
): string {
	const base = env.XDG_RUNTIME_DIR || env.TMPDIR || tmpdir();
	return join(base, "pi-carried", `${encodeURIComponent(session)}.json`);
}

/** Notes that `session` was carried to `to`; throws where it can't. */
export function noteCarried(path: string, to: string): void {
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	writeFileSync(path, JSON.stringify({ to, at: new Date().toISOString() }), {
		mode: 0o600,
	});
}

/** Takes a carried note back, for a close that failed after it. */
export function unnoteCarried(path: string): void {
	try {
		rmSync(path, { force: true });
	} catch {
		// A note that couldn't be reached was never there for a view to take.
	}
}

/**
 * The machine a carried note names, taking the note, or nothing where
 * none is there or it names none.
 */
export function takeCarriedNote(path: string): string | undefined {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		// No note: the conversation closed for something other than a carry.
		return undefined;
	}
	unnoteCarried(path);
	try {
		const note: unknown = JSON.parse(text);
		return typeof note === "object" &&
			note !== null &&
			"to" in note &&
			typeof note.to === "string" &&
			note.to !== ""
			? note.to
			: undefined;
	} catch {
		// Cut short as it was written, it names no machine to join.
		return undefined;
	}
}
