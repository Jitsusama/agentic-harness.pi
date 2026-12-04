/**
 * Where bwrap runs its program, read from its mounts: the folder its
 * `--chdir` names, or with none the caller's own path inside, each seen
 * through the last mount that shows it. The World-build refusal asks
 * whether that folder, outside, is in World. bwrap's mounts change for
 * their own reasons, so they are read here, apart from the other
 * wrappers' folder options.
 */

import { posix } from "node:path";

/**
 * Where a program stands before bwrap runs it: a folder, or in doubt,
 * as `env -C "$T"` leaves it, where any mount may hold it.
 */
export type Standing = { readonly folder: string } | { readonly doubt: true };

/**
 * bwrap's options mounting a folder outside where it is seen inside, as
 * `--bind X /src` does.
 */
const BINDS: ReadonlySet<string> = new Set([
	"--bind",
	"--bind-try",
	"--dev-bind",
	"--dev-bind-try",
	"--ro-bind",
	"--ro-bind-try",
]);

/** bwrap's options taking two words, the binds and a few others. */
export const TAKES_TWO: ReadonlySet<string> = new Set([
	...BINDS,
	"--bind-data",
	"--file",
	"--ro-bind-data",
	"--setenv",
	"--symlink",
]);

/** bwrap's option taking three words: an overlay's upper, work and inside folders. */
export const TAKES_THREE: ReadonlySet<string> = new Set(["--overlay"]);

/**
 * bwrap's overlays onto one folder inside, of every `--overlay-src`
 * before them (bwrap 0.10's manual; no bwrap is vendored here to check).
 */
const OVERLAYS_ONTO: ReadonlySet<string> = new Set([
	"--ro-overlay",
	"--tmp-overlay",
]);

/** A word naming the caller's own folder, as `"$PWD"` and `$(pwd)` do. */
const CALLERS_FOLDER = /^(["']?)(?:\$PWD|\$\{PWD\}|\$\(pwd\)|`pwd`)\1$/;

/** A word that names the caller's folder some other way, as `"$PWD"/` or `$(pwd -P)`. */
const NAMES_CALLERS = /\$\{?PWD\b|\bpwd\b|^~\+/;

/** A mount: the folders outside it shows at one folder inside. */
interface Mount {
	readonly outsides: readonly string[];
	readonly inside: string;
}

/**
 * Where bwrap, given `words` past its name, runs its program, outside,
 * from where it was started, `standing`: through the last mount whose
 * inside holds that folder, or the folder itself where none does. With
 * no `--chdir` and no mount holding where it stands, it moves nothing.
 * A folder bwrap only mounts runs nothing there (round 000019 on #2769,
 * D). A mount onto a folder named in a way this can't read, or onto any
 * folder when where it stands is in doubt, may hold it, and is read as
 * holding it, since over-refusing is the safe way to fail (round 000001
 * on #2772, A and C). Such a mount never ends the walk: the mounts
 * before it are read too, down to the last one that surely holds it, and
 * every folder they show is given (round 000005 on #2775, A). A relative
 * folder outside is read from where bwrap was started (C).
 */
export function bwrapFolder(
	words: readonly string[],
	standing: Standing | undefined,
	home: string | undefined,
): readonly string[] {
	const said = words.includes("--chdir")
		? words[words.lastIndexOf("--chdir") + 1]
		: undefined;
	const at = said === undefined ? standing : standingAt(said, standing, home);
	const outside = (folder: string): string => outsideFrom(folder, standing);
	const mayHold: string[] = [];
	for (const mount of [...mountsOf(words)].reverse()) {
		// A mount onto the caller's folder holds where a bwrap with no
		// `--chdir` runs, wherever that is.
		if (said === undefined && CALLERS_FOLDER.test(mount.inside))
			return [...mayHold, ...mount.outsides.map(outside)];
		const inside = standingAt(mount.inside, standing, home);
		if (inside === undefined || at === undefined) continue;
		if ("doubt" in inside || "doubt" in at) {
			mayHold.push(...mount.outsides.map(outside));
			continue;
		}
		const rest = within(inside.folder, at.folder);
		if (rest !== undefined)
			return [
				...mayHold,
				...mount.outsides.map((folder) => `${outside(folder)}${rest}`),
			];
	}
	// A `--chdir` no mount holds runs there, which reading the option as
	// any wrapper's folder option already gives.
	return mayHold;
}

/**
 * A folder outside as bwrap, started at `standing`, opens it: a relative
 * one from there, and as it is written where that is in doubt, for the
 * refusal to judge by its words.
 */
function outsideFrom(folder: string, standing: Standing | undefined): string {
	if (standing === undefined || "doubt" in standing) return folder;
	const bare = folder.replace(/^(["'])(.*)\1$/, "$2");
	if (/^[/~$`]/.test(bare)) return folder;
	return posix.resolve(standing.folder, bare);
}

/** bwrap's mounts in the order it makes them, binds and overlays both. */
function mountsOf(words: readonly string[]): readonly Mount[] {
	const mounts: Mount[] = [];
	let sources: string[] = [];
	for (const [index, word] of words.entries()) {
		const [first, second, third] = words.slice(index + 1, index + 4);
		if (BINDS.has(word) && first !== undefined && second !== undefined)
			mounts.push({ outsides: [first], inside: second });
		if (word === "--overlay-src" && first !== undefined) sources.push(first);
		if (OVERLAYS_ONTO.has(word) && first !== undefined) {
			mounts.push({ outsides: sources, inside: first });
			sources = [];
		}
		if (TAKES_THREE.has(word) && first !== undefined && third !== undefined) {
			mounts.push({ outsides: [...sources, first], inside: third });
			sources = [];
		}
	}
	return mounts;
}

/**
 * The folder `word` names from `standing`, with `~` and `$HOME` read
 * from `home` and trailing slashes dropped; in doubt where the shell
 * alone could say, as `"$PWD"/` and `~/$T` leave it.
 */
export function standingAt(
	word: string,
	standing: Standing | undefined,
	home: string | undefined,
): Standing | undefined {
	const bare = word.replace(/^(["'])(.*)\1$/, "$2");
	if (CALLERS_FOLDER.test(word)) return standing ?? { doubt: true };
	const homed =
		home === undefined
			? bare
			: bare.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, home);
	// A quote left inside, as `"/home/j/src"/x` leaves one, is the
	// shell's to join (round 000005 on #2775, D).
	if (NAMES_CALLERS.test(homed) || /[$`~"']/.test(homed))
		return { doubt: true };
	if (homed.startsWith("/")) return { folder: posix.resolve(homed) };
	if (standing === undefined) return undefined;
	if ("doubt" in standing) return standing;
	return { folder: posix.resolve(standing.folder, homed) };
}

/**
 * What follows `inside` in `folder`, from its slash, when `inside` holds
 * it: `""` for the folder itself, the rest for one below, every path for
 * the root.
 */
function within(inside: string, folder: string): string | undefined {
	const top = inside.replace(/\/+$/, "");
	if (top === "") return folder === "/" ? "" : folder;
	if (folder === top) return "";
	return folder.startsWith(`${top}/`) ? folder.slice(top.length) : undefined;
}
