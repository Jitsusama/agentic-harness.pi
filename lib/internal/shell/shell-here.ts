/**
 * The shell a command runs in here, found without starting a child.
 *
 * pi takes its shell from /bin/bash, and where there is none it asks
 * `which` for bash on PATH: a child it waits on with the loop held. A
 * cloud room has no /bin/bash, so there a command's start held the
 * loop twice, once for the spawner and once for a kept call, and the
 * engine's own case that a turn starts no such child failed on every
 * room (4 December). Looking takes no child.
 *
 * The system's profile is looked in first, for a bash only root can
 * change (system-program.ts): this shell is what lays a command's
 * fence, and PATH holds folders a fenced command can write, so one
 * planted there would run the next command's fence line unfenced.
 * `which` took whatever PATH held first. Only where the profile has
 * none is PATH read, for the file `which` would find: the first
 * folder on it holding a bash this user may run.
 *
 * The profile's bash is named by its link there, as `which` named it,
 * never by the store path the link leads to: a session lives through
 * switches of the system, and a path named once at its start is gone
 * after the next collection, where the link follows the system
 * (council 000017, F19, F27, F32).
 *
 * Only where pi would ask: a shell the settings name, or a /bin/bash
 * that is there, is pi's to take as it always has. Where neither place
 * holds a bash, pi is left to look and to fall back to sh as it does.
 */

import { accessSync, constants, statSync } from "node:fs";
import { delimiter, isAbsolute } from "node:path";
import { getShellConfig } from "@earendil-works/pi-coding-agent";
import { systemFolders, systemProgram } from "../sandbox/system-program.ts";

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
	/** The bash in the system's profile that only root can change, if any. */
	readonly system: () => string | undefined;
}

const HERE: ShellLook = {
	platform: process.platform,
	path: () => process.env.PATH,
	exists: (path) => allows(path, constants.F_OK),
	runnable: (path) =>
		allows(path, constants.X_OK) &&
		statSync(path, { throwIfNoEntry: false })?.isFile() === true,
	system: () => profileBash(),
};

/**
 * The bash in the first of the system profile's `folders` that holds
 * one only root can change, by its name there; nothing where none
 * does, or where the profile can't be read, when pi looks as it did.
 */
export function profileBash(
	folders: () => readonly string[] = systemFolders,
	sealed: (folder: string) => boolean = (folder) =>
		systemProgram("bash", [folder]) !== undefined,
): string | undefined {
	try {
		const folder = folders().find((one) => sealed(one));
		return folder === undefined ? undefined : `${folder}/bash`;
	} catch {
		// A profile that can't be read holds no bash to take on trust.
		return undefined;
	}
}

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
 * The bash to hand pi where it would ask `which` for one, or nothing
 * where pi finds its shell without asking: on Windows, which it
 * searches its own way, where /bin/bash is there, and where neither the
 * system's profile nor PATH holds one. A folder PATH names by a
 * relative path is passed over, since the folder a command runs in is
 * no place to take a shell from, and each folder is looked in as PATH
 * spells it, as `which` does.
 */
export function bashHere(look: ShellLook = HERE): string | undefined {
	if (look.platform === "win32" || look.exists(BASH)) return undefined;
	return (
		look.system() ??
		(look.path() ?? "")
			.split(delimiter)
			.filter((folder) => isAbsolute(folder))
			.map((folder) => `${folder}/bash`)
			.find((bash) => look.runnable(bash))
	);
}

/**
 * The shell to name to pi: the one the settings name at `shellPath`,
 * else the bash found here, else none, and pi looks for itself.
 */
export function shellPathHere(
	shellPath?: string,
	look: ShellLook = HERE,
): string | undefined {
	return shellPath || bashHere(look);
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
	return getShellConfig(shellPathHere(shellPath, look));
}
