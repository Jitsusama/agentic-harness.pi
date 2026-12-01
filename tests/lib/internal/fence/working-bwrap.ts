/**
 * Whether a real bubblewrap can make a namespace here, for the fence's
 * tests that run one and skip only where none can, as inside another
 * sandbox.
 */

import { spawnSync } from "node:child_process";

/** A bubblewrap on `PATH` that can make a namespace here, or nothing. */
export function workingBwrap(): string | undefined {
	const found = spawnSync("bash", ["-c", "command -v bwrap"], {
		encoding: "utf8",
	}).stdout.trim();
	if (!found) return undefined;
	const tried = spawnSync(found, [
		"--unshare-user",
		"--ro-bind",
		"/",
		"/",
		"true",
	]);
	return tried.status === 0 ? found : undefined;
}
