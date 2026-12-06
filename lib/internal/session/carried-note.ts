/**
 * The note a hosted conversation leaves as its host closes it for a
 * carry, naming the machine it went to, so each window viewing it joins
 * it there rather than closing (host-holds.ts's viewingWords, then
 * scripts/carried-join.ts). A view's attach ends 0 however its host
 * closed the conversation, so the note is how the window tells a carry
 * from a close.
 *
 * It sits in this machine's runtime folder, the one the node's socket
 * sits in (paths.ts's runtimeDir), one file a session, where the host's
 * conversation and every window viewing it reach it alike. A host keeps
 * several views on one conversation, and their attaches end together, so
 * each reads the note and none takes it; a note stays good only while a
 * carry's close can still be landing ({@link CARRIED_NOTE_FRESH_MS}), so
 * a view of the same session hosted here again later, once it came back,
 * ends as it would have. A close that fails takes the note back.
 */

import {
	lstatSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeDir } from "../paths.ts";

/**
 * The carried join (scripts/carried-join.ts), beside this package's
 * scripts, in the version this process loaded.
 */
export const CARRIED_JOIN_SCRIPT = fileURLToPath(
	new URL("../../../scripts/carried-join.ts", import.meta.url),
);

/**
 * How long a carried note names where its session went: past the two
 * minutes a carry's close may take before it counts as failed, and the
 * moment its views take to read it once their attaches end.
 */
export const CARRIED_NOTE_FRESH_MS = 5 * 60_000;

/** Where `session`'s carried note sits on this machine. */
export function carriedNotePath(
	session: string,
	env: NodeJS.ProcessEnv = process.env,
): string {
	const base = runtimeDir(env) ?? tmpdir();
	return join(base, "pi-carried", `${encodeURIComponent(session)}.json`);
}

/**
 * Notes that `session` was carried to `to`; throws where it can't, or
 * where the note's folder is a link or another account's, as one planted
 * in a shared temporary folder would be.
 */
export function noteCarried(
	path: string,
	to: string,
	now: () => number = Date.now,
): void {
	const folder = dirname(path);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	const made = lstatSync(folder);
	if (!made.isDirectory() || made.uid !== (process.getuid?.() ?? made.uid)) {
		throw new Error(`${folder} isn't a folder of this account's own`);
	}
	writeFileSync(
		path,
		JSON.stringify({ to, at: new Date(now()).toISOString() }),
		{
			mode: 0o600,
		},
	);
}

/** Takes a carried note back, for a close that failed after it. */
export function unnoteCarried(path: string): void {
	try {
		rmSync(path, { force: true });
	} catch {
		// A note that couldn't be reached was never there for a view to read.
	}
}

/**
 * The machine a carried note names, while it is fresh, or nothing where
 * none is there, it names none or it is older than a carry's close; a
 * note past naming anything is taken away as it is read.
 */
export function carriedNoteTo(
	path: string,
	now: () => number = Date.now,
): string | undefined {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		// No note: the conversation closed for something other than a carry.
		return undefined;
	}
	const to = freshTo(text, now());
	if (to === undefined) unnoteCarried(path);
	return to;
}

/** The machine a note's `text` names, if it was written within the freshness. */
function freshTo(text: string, now: number): string | undefined {
	let note: unknown;
	try {
		note = JSON.parse(text);
	} catch {
		// Cut short as it was written, it names no machine to join.
		return undefined;
	}
	if (typeof note !== "object" || note === null) return undefined;
	const to = "to" in note && typeof note.to === "string" ? note.to : "";
	const at =
		"at" in note && typeof note.at === "string" ? Date.parse(note.at) : NaN;
	const age = now - at;
	return to !== "" && age >= 0 && age <= CARRIED_NOTE_FRESH_MS ? to : undefined;
}
