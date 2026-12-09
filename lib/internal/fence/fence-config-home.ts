/**
 * The config home, where it lies outside what the agent fence already
 * keeps read-only. pi reads its own settings from it, the commands a
 * push runs among them, and the git pi runs outside the fence reads its
 * own there: the home folder's `.config` is kept read-only for that
 * (`fence-home.ts`), but a machine whose `XDG_CONFIG_HOME` names
 * another folder, or whose `.config` is a link out of the home folder,
 * keeps them where the fence binds everything writable. So pi's folder
 * and git's in it are found here, made before the fence where they are
 * missing, so no command makes its own, and handed to the fence at
 * their real paths, which keeps them as it keeps the home's. The rest
 * of such a config home stays writable, as it was: a project's own,
 * named by its shell, is where its programs write their settings.
 */

import { mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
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

/**
 * The folders in a config home whose settings run a command outside the
 * fence: pi's own, and git's, which pi's own git reads.
 */
const KEPT_WITHIN = ["pi", "git"] as const;

/** What reads the config home's folders the fence keeps, unless `keptConfigHome`. */
export type ConfigHomeReader = (
	home: string,
	runtimeDir: string | undefined,
) => readonly string[];

/**
 * The folders the fence keeps read-only in the config home of the pi
 * process this is, each at its real path, and none where the fence
 * keeps the config home already: in a read-only entry of the home
 * folder, as `.config` itself is, the home folder itself, whose
 * entries no command makes, or the runtime folder, which the fence
 * empties.
 */
export function keptConfigHome(
	home: string = homedir(),
	runtimeDir?: string,
	env: { readonly XDG_CONFIG_HOME?: string } = process.env,
	disk: ConfigHomeDisk = LIVE,
): string[] {
	const named = env.XDG_CONFIG_HOME;
	// As pi's own readers take it: any name at all, one that isn't
	// absolute from the folder pi runs in, and the home's where there is
	// none. The home's own is never made: the home folder is read-only
	// inside, so no command could make it either.
	const spelled = named ? resolve(named) : join(home, ".config");
	if (named) disk.make(spelled);
	const whole = disk.real(spelled);
	const homeReal = disk.real(home) ?? home;
	const runtime = runtimeDir && (disk.real(runtimeDir) ?? runtimeDir);
	const already = (path: string) =>
		path === homeReal ||
		(runtime ? within(path, runtime) : false) ||
		readOnlyPaths(homeReal).some((kept) => within(path, kept));
	if (whole === undefined || already(whole)) return [];
	const kept = KEPT_WITHIN.flatMap((name) => {
		const own = join(whole, name);
		disk.make(own);
		const real = disk.real(own);
		return real === undefined || already(real) ? [] : [real];
	});
	return [...new Set(kept)];
}

/**
 * The same folders found for pi's own file tools, which judge a write
 * by them and make nothing on the disk.
 */
export function judgedConfigHome(
	home: string = homedir(),
	runtimeDir?: string,
	env: { readonly XDG_CONFIG_HOME?: string } = process.env,
): string[] {
	return keptConfigHome(home, runtimeDir, env);
}

/** Whether `path` is `folder` or lies in it. */
function within(path: string, folder: string): boolean {
	const at = relative(folder, path);
	return at !== ".." && !at.startsWith(`..${sep}`) && !isAbsolute(at);
}
