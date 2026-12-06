/**
 * Keeping a file's content aside before a write replaces it unseen.
 *
 * A write over a file its conversation hadn't read used to be refused,
 * and in the week to 6 December 454 of 628 such refusals ended with the
 * same content written again, each costing a turn. Now the write goes,
 * and what the file held is copied first into the session's own state
 * folder, readable by its owner alone, so nothing is lost and nothing
 * is spent. The copies stay out of quest folders, which the mycelium
 * shares, and out of every tree.
 *
 * A session keeps its newest {@link KEPT_PER_SESSION} copies, and a
 * session's folder untouched for {@link KEPT_FOR_MS} goes, so the
 * folder never grows without end.
 */

import { randomBytes } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { tidyTree } from "./remove-tree.ts";

/** How many copies one session keeps, its newest. */
const KEPT_PER_SESSION = 32;

/** How long a session's folder of copies lasts once nothing is added. */
const KEPT_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/** Owner alone may enter the folders. */
const OWNER_FOLDER = 0o700;

/** Owner alone may read the copies. */
const OWNER_FILE = 0o600;

/** Bytes of noise in a copy's name, so two in one millisecond differ. */
const NAME_NOISE = 3;

/** Digits a copy's time is padded to, so its names sort by time. */
const TIME_DIGITS = 15;

/** A session's id as a folder name: nothing but safe characters. */
function folderNamed(session: string): string {
	const safe = session.replace(/[^A-Za-z0-9._-]/g, "_");
	return safe === "" || safe.startsWith(".") ? `_${safe}` : safe;
}

/**
 * Copy what `file` holds into `session`'s folder under `root`, and say
 * where, or nothing when it can't be kept (the file gone, the folder
 * unwritable), in which case the caller refuses as before.
 */
export function keepAside(
	file: string,
	root: string,
	session: string,
	now = Date.now(),
): string | undefined {
	try {
		const held = readFileSync(file);
		const own = join(root, folderNamed(session));
		mkdirSync(own, { recursive: true, mode: OWNER_FOLDER });
		const noise = randomBytes(NAME_NOISE).toString("hex");
		const at = String(now).padStart(TIME_DIGITS, "0");
		const kept = join(own, `${at}-${noise}-${basename(file)}`);
		writeFileSync(kept, held, { mode: OWNER_FILE, flag: "wx" });
		prune(root, own, now);
		return kept;
	} catch {
		// Nothing kept: the caller refuses the write, which loses nothing.
		return undefined;
	}
}

/** Drop a session's copies past its newest few, and stale sessions' folders. */
function prune(root: string, own: string, now: number): void {
	try {
		const copies = readdirSync(own).sort();
		for (const old of copies.slice(0, -KEPT_PER_SESSION)) {
			rmSync(join(own, old), { force: true });
		}
		for (const session of readdirSync(root)) {
			const folder = join(root, session);
			if (folder === own) continue;
			if (now - statSync(folder).mtimeMs > KEPT_FOR_MS) {
				// A folder left behind is tried again with the next copy.
				tidyTree(folder);
			}
		}
	} catch {
		// A prune that fails leaves more copies than it meant to, which costs
		// disk and nothing else; the next copy tries again.
	}
}
