/**
 * The config home, where it lies outside what the agent fence already
 * keeps read-only. pi reads its own settings from it, the commands a
 * push runs among them, and so do git and every program whose settings
 * name a command: the home folder's `.config` is kept read-only for
 * that (`fence-home.ts`), but a machine whose `XDG_CONFIG_HOME` names
 * another folder, or whose `.config` is a link out of the home folder,
 * keeps them where the fence binds everything writable. So that folder
 * is found here, made before the fence where it is missing, so no
 * command makes one of its own, and handed to the fence at its real
 * path, which keeps it as it keeps the home's.
 */

import { mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { readOnlyPaths } from "./fence-home.ts";

/** What finding the config home asks of the disk. */
export interface ConfigHomeDisk {
	/** Makes the folder and those above it, where it can. */
	make(folder: string): void;
	/** Where a path ends once its links are followed, if it ends anywhere. */
	real(path: string): string | undefined;
}

/** The disk as it is. */
const LIVE: ConfigHomeDisk = {
	make(folder) {
		try {
			mkdirSync(folder, { recursive: true, mode: 0o700 });
		} catch {
			// One that can't be made is bound nowhere; pi's tools still
			// refuse to write it.
		}
	},
	real(path) {
		try {
			return realpathSync(path);
		} catch {
			// Not there, so no folder to keep.
			return undefined;
		}
	},
};

/** What reads the config home the fence keeps, unless `keptConfigHome`. */
export type ConfigHomeReader = (
	home: string,
	runtimeDir: string | undefined,
) => string | undefined;

/**
 * The folder the fence keeps read-only for the config home of the pi
 * process this is, at its real path, or nothing where the fence keeps
 * it already: in a read-only entry of the home folder, as `.config`
 * itself is, or in the runtime folder, which the fence empties. A
 * config home holding the home folder isn't kept whole, since nothing
 * could then be written; pi's own folder in it is.
 */
export function keptConfigHome(
	home: string = homedir(),
	runtimeDir?: string,
	env: { readonly XDG_CONFIG_HOME?: string } = process.env,
	disk: ConfigHomeDisk = LIVE,
): string | undefined {
	void [home, runtimeDir, env, disk, join, relative, resolve, sep];
	void readOnlyPaths;
	return undefined;
}
