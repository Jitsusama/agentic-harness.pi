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

/**
 * What bwrap gives as a folder outside where the shell's folder is in
 * doubt and the folder is relative: one only the shell could name, which
 * the refusal reads as in World (round 000008 on #2776, C).
 */
export const UNKNOWN_FOLDER = "<a folder only the shell can name>";

/** bwrap's own root, which it reads a relative inside and `--chdir` from. */
const ROOT: Standing = { folder: "/" };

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
 * every folder they show is given (round 000005 on #2775, A).
 *
 * bwrap 0.13.1, run on optimus on 4 December, reads a relative folder
 * outside from where it was started (round 000005 on #2775, C), and a
 * relative inside or `--chdir` from its own root. With no `--chdir` and
 * no mount surely holding where it was started, it runs in its `HOME`,
 * or at its root where that isn't there, so the mounts holding its
 * `HOME` are read too (round 000008 on #2776, D).
 */
export function bwrapFolder(
	words: readonly string[],
	standing: Standing | undefined,
	home: string | undefined,
): readonly string[] {
	const said = lastAfter(words, ["--chdir"]);
	const walk = {
		mounts: [...mountsOf(words)].reverse(),
		standing,
		home,
	};
	// A `--chdir` no mount holds runs there, which reading the option as
	// any wrapper's folder option already gives.
	if (said !== undefined)
		return throughMounts(walk, standingAt(said, standing, home, ROOT)).folders;
	const here = throughMounts(walk, standing, true);
	const homeInside = lastAfter(words, ["--setenv", "HOME"]) ?? home;
	if (here.sure || homeInside === undefined) return here.folders;
	const there = throughMounts(
		walk,
		standingAt(homeInside, standing, home, ROOT),
	);
	return [...new Set([...here.folders, ...there.folders])];
}

/** What a walk over bwrap's mounts reads them against. */
interface Walk {
	/** The mounts, last first. */
	readonly mounts: readonly Mount[];
	/** Where bwrap was started. */
	readonly standing: Standing | undefined;
	readonly home: string | undefined;
}

/**
 * The folders outside that `at`, inside, may be: those of each mount in
 * doubt, down to the last mount that surely holds it, and whether one
 * did. A mount onto the caller's folder holds it wherever that is, when
 * `callers` says `at` is the caller's own folder.
 */
function throughMounts(
	walk: Walk,
	at: Standing | undefined,
	callers = false,
): { readonly folders: readonly string[]; readonly sure: boolean } {
	const outside = (folder: string): string =>
		outsideFrom(folder, walk.standing);
	const mayHold: string[] = [];
	for (const mount of walk.mounts) {
		if (callers && CALLERS_FOLDER.test(mount.inside))
			return {
				folders: [...mayHold, ...mount.outsides.map(outside)],
				sure: true,
			};
		const inside = standingAt(mount.inside, walk.standing, walk.home, ROOT);
		if (inside === undefined || at === undefined) continue;
		if ("doubt" in inside || "doubt" in at) {
			mayHold.push(...mount.outsides.map(outside));
			continue;
		}
		const rest = within(inside.folder, at.folder);
		if (rest !== undefined)
			return {
				folders: [
					...mayHold,
					...mount.outsides.map((folder) => `${outside(folder)}${rest}`),
				],
				sure: true,
			};
	}
	return { folders: mayHold, sure: false };
}

/** The word after the last run of `option`'s words, if any. */
function lastAfter(
	words: readonly string[],
	option: readonly string[],
): string | undefined {
	for (let index = words.length - option.length - 1; index >= 0; index--) {
		if (option.every((word, at) => words[index + at] === word))
			return words[index + option.length];
	}
	return undefined;
}

/**
 * A folder outside as bwrap, started at `standing`, opens it: a relative
 * one from there, and one only the shell can name where that is in
 * doubt.
 */
function outsideFrom(folder: string, standing: Standing | undefined): string {
	if (standing === undefined) return folder;
	const bare = folder.replace(/^(["'])(.*)\1$/, "$2");
	if (/^[/~$`]/.test(bare)) return folder;
	if ("doubt" in standing) return UNKNOWN_FOLDER;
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
 * The folder `word` names, a relative one from `from` and the caller's
 * own as `standing`, with `~` and `$HOME` read from `home` and trailing
 * slashes dropped; in doubt where the shell alone could say, as `"$PWD"/`
 * and `~/$T` leave it, and where nothing is left once unquoted, as a
 * quoted word with a space in it reaches here (round 000008 on #2776, B).
 */
export function standingAt(
	word: string,
	standing: Standing | undefined,
	home: string | undefined,
	from: Standing | undefined = standing,
): Standing | undefined {
	const bare = word.replace(/^(["'])(.*)\1$/, "$2");
	if (CALLERS_FOLDER.test(word)) return standing ?? { doubt: true };
	if (bare === "") return { doubt: true };
	const homed =
		home === undefined
			? bare
			: bare.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, home);
	// A quote left inside, as `"/home/j/src"/x` leaves one, is the
	// shell's to join (round 000005 on #2775, D).
	if (NAMES_CALLERS.test(homed) || /[$`~"']/.test(homed))
		return { doubt: true };
	if (homed.startsWith("/")) return { folder: posix.resolve(homed) };
	if (from === undefined) return undefined;
	if ("doubt" in from) return from;
	return { folder: posix.resolve(from.folder, homed) };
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
