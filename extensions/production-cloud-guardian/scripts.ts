/**
 * Fetches the script files a command runs, for the production cloud
 * guard to read (`lib/core/internal/guardian/cloud-scripts.ts`).
 *
 * A path is read as the command's shell would find it: against the
 * conversation's folder, `~` as the home folder. What can't be read as
 * a script is nothing: a file that is missing, isn't a regular file,
 * is larger than a script is, or holds a NUL as a compiled program
 * does. The guard then judges the command by its own words alone.
 */

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { ReadScript } from "../../lib/core/internal/guardian/cloud-scripts.ts";

/** The largest file read as a script. */
export const MOST_SCRIPT_BYTES = 256 * 1024;

/** A reader of script files for a command run in `cwd`. */
export function scriptReader(cwd: string): ReadScript {
	return (path) => {
		try {
			const full = resolve(cwd, path.replace(/^~(?=\/|$)/, homedir()));
			const found = statSync(full);
			if (!found.isFile() || found.size > MOST_SCRIPT_BYTES) return undefined;
			const text = readFileSync(full, "utf8");
			return text.includes("\0") ? undefined : text;
		} catch {
			return undefined;
		}
	};
}
