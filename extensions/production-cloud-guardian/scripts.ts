/**
 * Fetches the script files a command runs, for the production cloud
 * guard to read (`lib/core/internal/guardian/cloud-scripts.ts`).
 *
 * A path is read as the command's shell would find it: against the
 * conversation's folder, with a leading `~` or `$HOME` as the home
 * folder and a leading `$PWD` as the conversation's. What can't be
 * read as a script is nothing: a file that is missing, isn't a regular
 * file, is larger than a script is, or opens as a compiled program
 * does. A NUL is dropped, as a shell drops it and runs the rest: bash
 * runs no file with one in its first line, but `sh` is not always
 * bash. The guard then judges the command by its own words alone.
 *
 * No more than the limit is ever read, whatever size the file says it
 * is: a file under `/proc` says none and holds megabytes.
 */

import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readSync,
	statSync,
} from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { ReadScript } from "../../lib/core/internal/guardian/cloud-scripts.ts";

/** The largest file read as a script. */
export const MOST_SCRIPT_BYTES = 256 * 1024;

/** What a compiled program's file opens with. */
const COMPILED = Buffer.from("\u007fELF", "latin1");

/** A reader of script files for a command run in `cwd`. */
export function scriptReader(cwd: string): ReadScript {
	return (path) => {
		const held = bytesOf(resolve(cwd, placed(path, cwd)));
		if (held === undefined) return undefined;
		if (held.subarray(0, COMPILED.length).equals(COMPILED)) return undefined;
		return held.toString("utf8").replaceAll("\0", "");
	};
}

/** `path` with what stands for the home or the conversation's folder. */
function placed(path: string, cwd: string): string {
	return path
		.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, homedir())
		.replace(/^(\$PWD|\$\{PWD\})(?=\/|$)/, cwd);
}

/**
 * A regular file's bytes, or nothing where it is no regular file, is
 * past the limit or can't be opened. What it is is looked at before
 * it is opened, since opening a pipe is seen by whoever writes to it,
 * and it is opened without waiting, so a pipe put in a file's place
 * between the look and the read can't hold the session.
 */
function bytesOf(full: string): Buffer | undefined {
	let file: number | undefined;
	try {
		if (!statSync(full).isFile()) return undefined;
		file = openSync(full, constants.O_RDONLY | constants.O_NONBLOCK);
		if (!fstatSync(file).isFile()) return undefined;
		const held = Buffer.alloc(MOST_SCRIPT_BYTES + 1);
		let at = 0;
		for (;;) {
			const got = readSync(file, held, at, held.length - at, null);
			if (got === 0) return held.subarray(0, at);
			at += got;
			if (at > MOST_SCRIPT_BYTES) return undefined;
		}
	} catch {
		return undefined;
	} finally {
		if (file !== undefined) closeSync(file);
	}
}
