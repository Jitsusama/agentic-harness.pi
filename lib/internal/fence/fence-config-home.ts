/**
 * The config home, where it lies outside what the agent fence already
 * keeps read-only. pi reads its own settings from it, the commands a
 * push runs among them, the git pi runs outside the fence reads its
 * own there, and nix the plugins it loads: the home folder's `.config`
 * is kept read-only for that (`fence-home.ts`), but a machine whose
 * `XDG_CONFIG_HOME` names another folder, whose `.config` is a link
 * out of the home folder, or whose folder in it is a link a dotfiles
 * manager made, keeps them where the fence binds everything writable.
 * So pi's folder, git's and nix's are found here, made before the
 * fence where they are missing, so no command makes its own, and
 * handed to the fence at their real paths, which keeps them as it
 * keeps the home's. The rest of such a config home stays writable, as
 * it was: a project's own, named by its shell, is where its programs
 * write their settings.
 *
 * What this does not reach: a name that isn't absolute is read from
 * the folder pi runs in, as pi's own settings are, but git reads one
 * from the folder it runs in, so git's settings under such a name are
 * not kept; and what is kept is this pi's config home, so a pi started
 * with another keeps another.
 */

import { mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
	sep,
} from "node:path";
import type { Disk } from "./fence-disk.ts";
import type { mountsOf } from "./fence-pins.ts";

/** What finding the config home asks of the disk. */
export interface ConfigHomeDisk {
	/** Makes the folder and those above it, where it can. */
	make(folder: string): void;
	/** Where a path ends once its links are followed, if it ends anywhere. */
	real(path: string): string | undefined;
}

/** Where a path ends once its links are followed, on the disk as it is. */
function realOf(path: string): string | undefined {
	try {
		return realpathSync(path);
	} catch {
		// Not there, so it is kept as it is named.
		return undefined;
	}
}

/** The disk as it is. */
const LIVE: ConfigHomeDisk = {
	make(folder) {
		try {
			mkdirSync(folder, { recursive: true, mode: 0o700 });
		} catch {
			// One that can't be made is still named to the fence, which
			// binds no folder that isn't there and says so once, and pi's
			// tools refuse to write it by its name.
		}
	},
	real: realOf,
};

/** The disk as it is, with nothing made on it. */
const LOOKED: ConfigHomeDisk = {
	make() {
		// Judging a file tool's call changes nothing on the disk.
	},
	real: realOf,
};

/**
 * The folders in a config home whose settings run a command outside the
 * fence: pi's own, git's, which pi's own git reads, and nix's, whose
 * settings name plugins nix loads.
 */
const KEPT_WITHIN = ["pi", "git", "nix"] as const;

/** What reads the config home's folders the fence keeps, unless `keptConfigHome`. */
export type ConfigHomeReader = (
	home: string,
	runtimeDir: string | undefined,
) => readonly string[];

/**
 * The folders the fence keeps read-only in the config home of the pi
 * process this is, each at its real path, or as it is named where it
 * can't be made. None is kept where the fence keeps it already: in the
 * home folder's own `.config`, which is read-only whole and holds
 * nothing bound back writable, or where the config home is the home
 * folder itself, whose entries no command makes. Any other read-only
 * entry of the home may hold a tree bound back writable, so a config
 * home there is kept as one elsewhere is. And none is kept that holds
 * the home folder or the runtime folder, or lies in the runtime
 * folder: a link in a config home a command can write may lead
 * anywhere, and bound last, such a folder would show again what the
 * fence emptied.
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
	// none.
	const whole = led(named ? resolve(named) : join(home, ".config"), disk);
	const homeReal = disk.real(home) ?? home;
	if (whole === homeReal) return [];
	const runtime = runtimeDir && (disk.real(runtimeDir) ?? runtimeDir);
	const homes = join(homeReal, ".config");
	const laidOver = (path: string) =>
		within(homeReal, path) ||
		(runtime ? within(path, runtime) || within(runtime, path) : false);
	const kept = KEPT_WITHIN.flatMap((name) => {
		const own = led(join(whole, name), disk);
		if (within(own, homes) || laidOver(own)) return [];
		// Made only once it is known to be kept, so nothing is made in
		// the home's own, which no command could make either.
		disk.make(own);
		return [disk.real(own) ?? own];
	});
	return [...new Set(kept)];
}

/**
 * The same folders found for pi's own file tools, which judge a write
 * by them and make nothing on the disk: one not there yet is refused
 * by its name, and made when a fence is next laid.
 */
export function judgedConfigHome(
	home: string = homedir(),
	runtimeDir?: string,
	env: { readonly XDG_CONFIG_HOME?: string } = process.env,
): string[] {
	return keptConfigHome(home, runtimeDir, env, LOOKED);
}

/** A kept folder the fence binds nowhere, and why, in words for a warning. */
export interface LeftUnbound {
	readonly path: string;
	readonly why: string;
}

/**
 * Which of the kept folders the fence binds read-only, after the
 * mounts `before`, and which it leaves, with why. One is bound only
 * where it is a folder, nothing laid before lies on it or in it, and
 * it lies in no place emptied or stood in for: the reader may be led
 * by a link a command planted, and a bind laid last over `~/.ssh` or
 * a folder of sockets would show again what was emptied there. One
 * left is still refused to pi's own file tools.
 */
export function boundConfigHome(
	kept: readonly string[],
	before: ReturnType<typeof mountsOf>,
	disk: Disk,
): { bound: string[]; left: LeftUnbound[] } {
	const bound: string[] = [];
	const left: LeftUnbound[] = [];
	const laid = before.flatMap(({ option, from, to }) => {
		if (to === undefined || to === sep || NO_PLACE.has(option)) return [];
		const real = disk.real?.(to);
		const stoodIn = EMPTIES.has(option) || (from !== undefined && from !== to);
		return [to, ...(real === undefined || real === to ? [] : [real])].map(
			(at) => ({ at, stoodIn }),
		);
	});
	for (const path of kept) {
		const over = laid.find(({ at }) => within(at, path));
		const inside = laid.find(({ at, stoodIn }) => stoodIn && within(path, at));
		if (disk.kind(path) !== "folder") {
			left.push({ path, why: "it is no folder there" });
		} else if (over) {
			left.push({ path, why: `the fence lays ${over.at} on it or in it` });
		} else if (inside) {
			left.push({
				path,
				why: `the fence empties ${inside.at}, which holds it`,
			});
		} else {
			bound.push(path);
		}
	}
	return { bound, left };
}

/** Options that mount nothing at the path they take: a mode, a remount. */
const NO_PLACE = new Set(["--perms", "--remount-ro", "--symlink"]);

/** Options that lay a filesystem of bubblewrap's own over the path. */
const EMPTIES = new Set(["--tmpfs", "--tmp-overlay", "--dev", "--proc"]);

/**
 * Where `path` leads: its real path, or where it isn't there, the real
 * path of the nearest folder above that is, with the rest as named.
 */
function led(path: string, disk: ConfigHomeDisk): string {
	const rest: string[] = [];
	for (let at = path; ; at = dirname(at)) {
		const real = disk.real(at);
		if (real !== undefined) return join(real, ...rest);
		if (dirname(at) === at) return path;
		rest.unshift(basename(at));
	}
}

/** Whether `path` is `folder` or lies in it. */
export function within(path: string, folder: string): boolean {
	const at = relative(folder, path);
	return at !== ".." && !at.startsWith(`..${sep}`) && !isAbsolute(at);
}
