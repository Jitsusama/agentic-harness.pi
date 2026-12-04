/**
 * The shell a command runs in here, found without starting a child.
 *
 * pi takes its shell from /bin/bash, and where there is none it asks
 * `which` for bash on PATH: a child it waits on with the loop held. A
 * cloud room has no /bin/bash, so there a command's start held the
 * loop twice, once for the spawner and once for a kept call, and the
 * engine's own case that a turn starts no such child failed on every
 * room (4 December). Reading PATH takes no child and finds the file
 * `which` would: the first folder on it holding a bash this user may
 * run.
 *
 * Only where pi would ask: a shell the settings name, or a /bin/bash
 * that is there, is pi's to take as it always has. Where PATH holds no
 * bash either, pi is left to look and to fall back to sh as it does.
 */

import { accessSync, constants, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { getShellConfig } from "@earendil-works/pi-coding-agent";

/** Where pi looks for bash first, on every machine but Windows. */
const BASH = "/bin/bash";

/** What finding the shell reads, for tests to stand in for. */
export interface ShellLook {
	readonly platform: NodeJS.Platform;
	/** The folders programs are found in, as PATH says them now. */
	readonly path: () => string | undefined;
	/** Whether a file is there. */
	readonly exists: (path: string) => boolean;
	/** Whether a file is there that this user may run. */
	readonly runnable: (path: string) => boolean;
}

const HERE: ShellLook = {
	platform: process.platform,
	path: () => process.env.PATH,
	exists: (path) => allows(path, constants.F_OK),
	runnable: (path) =>
		allows(path, constants.X_OK) &&
		statSync(path, { throwIfNoEntry: false })?.isFile() === true,
};

/** Whether this user may reach `path` in the way `mode` says. */
function allows(path: string, mode: number): boolean {
	try {
		accessSync(path, mode);
		return true;
	} catch {
		// Not there, or not this user's to reach so.
		return false;
	}
}

/**
 * The bash pi would find by asking `which`, or nothing where pi finds
 * its shell without asking: on Windows, which it searches its own way,
 * where /bin/bash is there, and where PATH holds none. A folder PATH
 * names by a relative path is passed over, since the folder a command
 * runs in is no place to take a shell from.
 */
export function bashOnPath(look: ShellLook = HERE): string | undefined {
	if (look.platform === "win32" || look.exists(BASH)) return undefined;
	return (look.path() ?? "")
		.split(delimiter)
		.filter((folder) => isAbsolute(folder))
		.map((folder) => join(folder, "bash"))
		.find((bash) => look.runnable(bash));
}

/**
 * How a command's shell is started here: the one at `shellPath` where
 * the settings name one, else the one pi would find, with no child
 * started to find it. Throws, as pi does, where a named shell is gone.
 */
export function shellHere(
	shellPath?: string,
	look: ShellLook = HERE,
): ReturnType<typeof getShellConfig> {
	return getShellConfig(shellPath || bashOnPath(look));
}
