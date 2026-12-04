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

/**
 * bwrap's options taking two words, the binds and a few others
 * (bwrap 0.13.1's `--help`).
 */
export const TAKES_TWO: ReadonlySet<string> = new Set([
	...BINDS,
	"--bind-data",
	"--bind-fd",
	"--chmod",
	"--file",
	"--ro-bind-data",
	"--ro-bind-fd",
	"--setenv",
	"--symlink",
]);

/** bwrap's option taking three words: an overlay's upper, work and inside folders. */
export const TAKES_THREE: ReadonlySet<string> = new Set(["--overlay"]);

/**
 * bwrap's options showing a folder inside that only the shell can name:
 * one opened on a descriptor, as `--bind-fd 3 /src` does with `3<DIR`
 * (round 000008 on #2782, B).
 */
const UNKNOWN_MOUNTS: ReadonlySet<string> = new Set([
	"--bind-fd",
	"--ro-bind-fd",
]);

/**
 * The most links one folder is followed through before it is read as in
 * doubt, as a link onto itself would follow forever.
 */
const MOST_LINKS_FOLLOWED = 8;

/**
 * An inside reached through a link whose target only the shell can
 * name, which {@link standingAt} reads as in doubt.
 */
const THROUGH_A_LINK_IN_DOUBT = "$LINK";

/**
 * bwrap's option reading more of its options from a descriptor, which
 * may move it anywhere (round 000008 on #2782, F).
 */
const HIDDEN_OPTIONS = "--args";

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

/**
 * bwrap's options that take no value, beside every `--unshare-` one
 * (bwrap 0.13.1's `--help`).
 */
const TAKES_NONE: ReadonlySet<string> = new Set([
	"--as-pid-1",
	"--assert-userns-disabled",
	"--clearenv",
	"--die-with-parent",
	"--disable-userns",
	"--help",
	"--level-prefix",
	"--new-session",
	"--not-a-security-boundary",
	"--share-net",
	"--version",
]);

/** bwrap's options that take one value (bwrap 0.13.1's `--help`). */
const TAKES_ONE: ReadonlySet<string> = new Set([
	"--add-seccomp-fd",
	"--args",
	"--argv0",
	"--block-fd",
	"--cap-add",
	"--cap-drop",
	"--chdir",
	"--dev",
	"--dir",
	"--exec-label",
	"--file-label",
	"--gid",
	"--hostname",
	"--info-fd",
	"--json-status-fd",
	"--lock-file",
	"--mqueue",
	"--overlay-src",
	"--perms",
	"--pidns",
	"--proc",
	"--remount-ro",
	"--ro-overlay",
	"--seccomp",
	"--size",
	"--sync-fd",
	"--tmp-overlay",
	"--tmpfs",
	"--uid",
	"--unsetenv",
	"--userns",
	"--userns-block-fd",
	"--userns2",
]);

/** One of bwrap's options, with the values it took. */
interface BwrapOption {
	readonly name: string;
	readonly values: readonly (string | undefined)[];
}

/**
 * bwrap's options, from `words` past its name, and where the program it
 * runs starts, so an option of that program, as `env --chdir`'s, is
 * never read as bwrap's (round 000013 on #2779, B), nor an option's name
 * inside another's values (round 000005 on #2779, D). Past an option it
 * doesn't know, which may take any number of values, every option-like
 * word is read as bwrap's too, as main read them, and the program may
 * start anywhere after it (round 000005 on #2779, A). So the `readings`
 * there are one for each place the program may start: its options
 * before that one alone, and those up to each later option, every
 * option-like word as bwrap's the last of them (round 000008 on #2782,
 * A), since a program starting mid-way may make mounts of its own that
 * would hide bwrap's (round 000013 on #2787, E).
 */
export function bwrapWords(words: readonly string[]): {
	readonly options: readonly BwrapOption[];
	readonly readings: readonly (readonly BwrapOption[])[];
	readonly programAt: number;
} {
	const options: BwrapOption[] = [];
	let programAt: number | undefined;
	let sure: readonly BwrapOption[] | undefined;
	const later: (readonly BwrapOption[])[] = [];
	let index = 0;
	while (index < words.length) {
		const word = words[index] ?? "";
		const count = valuesOf(word);
		if (count !== undefined) {
			options.push({
				name: word,
				values: Array.from({ length: count }, (_, at) => words[index + 1 + at]),
			});
			if (sure !== undefined) later.push([...options]);
			index += 1 + count;
			continue;
		}
		if (programAt === undefined && !word.startsWith("-")) {
			programAt = index;
			break;
		}
		if (programAt === undefined && word === "--") {
			programAt = index + 1;
			break;
		}
		programAt ??= index + 1;
		sure ??= [...options];
		index += 1;
	}
	return {
		options,
		readings: sure === undefined ? [options] : [sure, ...later],
		programAt: programAt ?? words.length,
	};
}

/**
 * How many words bwrap's option `word` takes, if bwrap 0.13.1 is known
 * to take it.
 */
export function valuesOf(word: string): number | undefined {
	if (TAKES_THREE.has(word)) return 3;
	if (TAKES_TWO.has(word)) return 2;
	if (TAKES_ONE.has(word)) return 1;
	if (TAKES_NONE.has(word) || word.startsWith("--unshare-")) return 0;
	return undefined;
}

/**
 * A mount: the folders outside it shows at one folder inside; or a link
 * bwrap makes at `inside`, leading to `link`, a folder inside it, as
 * `--symlink /src /w` makes (round 000013 on #2787, A).
 */
interface Mount {
	readonly outsides: readonly string[];
	readonly inside: string;
	readonly link?: Standing;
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
 * relative inside or `--chdir` from its own root. With no `--chdir`,
 * where it can't go to where it was started, as where no mount holds it
 * or the folder isn't in the mount's source, it runs in its `HOME`, or at
 * its root where that isn't there; so the mounts holding its `HOME` are
 * always read too (round 000008 on #2776, D; round 000013 on #2779, D).
 * Its `HOME` is `homeInside`, as `HOME=/h bwrap` sets it, unless its own
 * `--setenv HOME` says another (E).
 */
export function bwrapFolder(
	words: readonly string[],
	standing: Standing | undefined,
	home: string | undefined,
	homeInside: string | undefined = home,
): readonly string[] {
	return [
		...new Set([
			...placesOf(words, standing, home, homeInside).flatMap(
				({ walk, at, callers }) => throughMounts(walk, at, callers),
			),
			...hiddenFolders(words),
		]),
	];
}

/**
 * The folder only the shell can name where bwrap, given `words` past its
 * name, reads options it isn't shown from a descriptor.
 */
function hiddenFolders(words: readonly string[]): readonly string[] {
	return bwrapWords(words).options.some(({ name }) => name === HIDDEN_OPTIONS)
		? [UNKNOWN_FOLDER]
		: [];
}

/**
 * Where a wrapper run inside bwrap, given `words` past bwrap's name,
 * moves its program to `folder`, outside: a relative folder from each
 * place bwrap may run it, read through bwrap's mounts (round 000005 on
 * #2775, E; round 000013 on #2779, B).
 */
export function bwrapInnerFolder(
	words: readonly string[],
	folder: string,
	standing: Standing | undefined,
	home: string | undefined,
	homeInside: string | undefined = home,
): readonly string[] {
	const places = placesOf(words, standing, home, homeInside);
	return [
		...new Set([
			...places.flatMap(({ walk, at }) =>
				throughMounts(walk, standingAt(folder, standing, home, at)),
			),
			...hiddenFolders(words),
		]),
	];
}

/** A place inside bwrap where it may run its program. */
interface Place {
	readonly walk: Walk;
	readonly at: Standing | undefined;
	/** Whether `at` is the caller's own folder, which `"$PWD"` names. */
	readonly callers: boolean;
}

/**
 * Each place inside bwrap, given `words` past its name, may run its
 * program: with its folder read from each reading of its options, seen
 * through the mounts of each, since past an option it doesn't know its
 * `--chdir` may be its program's and its mounts its own.
 */
function placesOf(
	words: readonly string[],
	standing: Standing | undefined,
	home: string | undefined,
	homeInside: string | undefined,
): readonly Place[] {
	const { readings } = bwrapWords(words);
	return readings.flatMap((own) =>
		readings.flatMap((mounting) =>
			runsIn(own, mounting, standing, home, homeInside),
		),
	);
}

/**
 * Each place inside bwrap, given its own options and those making its
 * mounts, may run its program: its `--chdir`, or else where it was
 * started and its `HOME`.
 */
function runsIn(
	own: readonly BwrapOption[],
	mounting: readonly BwrapOption[],
	standing: Standing | undefined,
	home: string | undefined,
	homeInside: string | undefined,
): readonly Place[] {
	const walk = {
		mounts: [...mountsOf(mounting, home)].reverse(),
		standing,
		home,
	};
	// A `--chdir` no mount holds runs there, which reading the option as
	// any wrapper's folder option already gives.
	const said = lastValue(own, "--chdir");
	if (said !== undefined)
		return [
			{
				walk,
				at: climbsPastLink(said, walk.mounts)
					? { doubt: true }
					: standingAt(said, standing, home, ROOT),
				callers: false,
			},
		];
	const homeSet = lastValue(own, "--setenv", "HOME") ?? homeInside;
	const homeAt =
		homeSet === undefined
			? undefined
			: standingAt(homeSet, standing, home, ROOT);
	return [
		{ walk, at: standing, callers: true },
		...(homeAt === undefined ? [] : [{ walk, at: homeAt, callers: false }]),
		// Where neither may be there inside, bwrap runs at its root (round
		// 000005 on #2779, D).
		...(surelyHeld(walk, standing, true) || surelyHeld(walk, homeAt)
			? []
			: [{ walk, at: ROOT, callers: false }]),
	];
}

/**
 * Whether a mount surely makes `at`, inside, so that bwrap can go there:
 * one read plainly, not a link, onto that very folder, since a folder
 * below a mount is there only if it is there outside.
 */
function surelyHeld(
	walk: Walk,
	at: Standing | undefined,
	callers = false,
): boolean {
	if (at === undefined || "doubt" in at) return false;
	return walk.mounts.some((mount) => {
		if (mount.link !== undefined) return false;
		if (callers && CALLERS_FOLDER.test(mount.inside)) return true;
		const inside = standingAt(mount.inside, walk.standing, walk.home, ROOT);
		return (
			inside !== undefined &&
			!("doubt" in inside) &&
			inside.folder === at.folder
		);
	});
}

/**
 * Whether `word` climbs with `..` where a link may be, which the kernel
 * follows first, so its folder isn't the one its spelling gives, as
 * `/l/..` past `--symlink /src/sub /l` is `/src` (round 000013 on #2787,
 * B).
 */
function climbsPastLink(word: string, mounts: readonly Mount[]): boolean {
	return (
		mounts.some((mount) => mount.link !== undefined) &&
		word.split("/").includes("..")
	);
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
 * doubt, down to the last mount that surely holds it. A mount onto the
 * caller's folder holds it wherever that is, when `callers` says `at` is
 * the caller's own folder. A folder below one only the shell can name is
 * one only the shell can name (round 000013 on #2779, A).
 */
function throughMounts(
	walk: Walk,
	at: Standing | undefined,
	callers = false,
	followed = 0,
): readonly string[] {
	const outside = (folder: string): string =>
		outsideFrom(folder, walk.standing);
	const below = (folder: string, rest: string): string => {
		const top = outside(folder);
		return top === UNKNOWN_FOLDER ? top : `${top}${rest}`;
	};
	const mayHold: string[] = [];
	for (const mount of walk.mounts) {
		if (callers && CALLERS_FOLDER.test(mount.inside))
			return [...mayHold, ...mount.outsides.map(outside)];
		const inside = standingAt(mount.inside, walk.standing, walk.home, ROOT);
		if (inside === undefined || at === undefined) continue;
		// A link in doubt may lead anywhere; a folder in doubt already
		// reads every mount's folders, so a link adds none of its own.
		if (mount.link && "doubt" in at) continue;
		if (mount.link && "doubt" in inside)
			return [...mayHold, ...throughMounts(walk, inside, false, followed)];
		if ("doubt" in inside || "doubt" in at) {
			mayHold.push(...mount.outsides.map(outside));
			continue;
		}
		const rest = within(inside.folder, at.folder);
		if (rest === undefined) continue;
		if (mount.link) {
			// Every mount, those made after the link too, holds where it
			// leads.
			if (followed >= MOST_LINKS_FOLLOWED) return [...mayHold, UNKNOWN_FOLDER];
			const led =
				"doubt" in mount.link
					? mount.link
					: { folder: posix.join(mount.link.folder, rest) };
			return [...mayHold, ...throughMounts(walk, led, false, followed + 1)];
		}
		return [...mayHold, ...mount.outsides.map((folder) => below(folder, rest))];
	}
	return mayHold;
}

/**
 * The value the last `name` option gives, past its first value `first`
 * where one is named, as `--setenv HOME /h` gives `/h`.
 */
function lastValue(
	options: readonly BwrapOption[],
	name: string,
	first?: string,
): string | undefined {
	for (const option of [...options].reverse()) {
		if (
			option.name === name &&
			(first === undefined || option.values[0] === first)
		)
			return option.values[first === undefined ? 0 : 1];
	}
	return undefined;
}

/**
 * A folder outside as bwrap, started at `standing`, opens it: a relative
 * one from there, and one only the shell can name where that is in
 * doubt.
 */
function outsideFrom(folder: string, standing: Standing | undefined): string {
	if (standing === undefined || folder === UNKNOWN_FOLDER) return folder;
	const bare = folder.replace(/^(["'])(.*)\1$/, "$2");
	if (/^[/~$`]/.test(bare)) return folder;
	if ("doubt" in standing) return UNKNOWN_FOLDER;
	return posix.resolve(standing.folder, bare);
}

/**
 * bwrap's mounts in the order it makes them, binds, overlays and links,
 * each inside read through the links made before it, as bwrap follows
 * them (round 000013 on #2787, C).
 */
function mountsOf(
	options: readonly BwrapOption[],
	home: string | undefined,
): readonly Mount[] {
	const mounts: Mount[] = [];
	const made = (mount: Mount): void => {
		mounts.push({ ...mount, inside: throughLinks(mount.inside, mounts, home) });
	};
	let sources: string[] = [];
	for (const { name: word, values } of options) {
		const [first, second, third] = values;
		if (BINDS.has(word) && first !== undefined && second !== undefined)
			made({ outsides: [first], inside: second });
		if (UNKNOWN_MOUNTS.has(word) && second !== undefined)
			made({ outsides: [UNKNOWN_FOLDER], inside: second });
		if (word === "--symlink" && first !== undefined && second !== undefined)
			made({
				outsides: [],
				inside: second,
				link: linkTarget(first, second, home),
			});
		if (word === "--overlay-src" && first !== undefined) sources.push(first);
		if (OVERLAYS_ONTO.has(word) && first !== undefined) {
			made({ outsides: sources, inside: first });
			sources = [];
		}
		if (TAKES_THREE.has(word) && first !== undefined && third !== undefined) {
			made({ outsides: [...sources, first], inside: third });
			sources = [];
		}
	}
	return mounts;
}

/**
 * Where a link bwrap makes at `inside` leads, inside it: `target`, a
 * relative one from the link's own folder, in doubt where only the shell
 * can name either.
 */
function linkTarget(
	target: string,
	inside: string,
	home: string | undefined,
): Standing {
	const at = insideFolder(inside, home);
	if (at === undefined) return { doubt: true };
	return (
		standingAt(target, undefined, home, { folder: posix.dirname(at) }) ?? {
			doubt: true,
		}
	);
}

/**
 * `inside`, read through the links among `made` that hold it, as bwrap
 * mounts onto where a link leads; past a link in doubt, in doubt itself.
 */
function throughLinks(
	inside: string,
	made: readonly Mount[],
	home: string | undefined,
): string {
	let word = inside;
	for (let followed = 0; followed < MOST_LINKS_FOLLOWED; followed++) {
		const folder = insideFolder(word, home);
		if (folder === undefined) return word;
		const led = linkHolding(folder, made, home);
		if (led === undefined) return word;
		if ("doubt" in led) return THROUGH_A_LINK_IN_DOUBT;
		word = led.folder;
	}
	return THROUGH_A_LINK_IN_DOUBT;
}

/**
 * Where the last of the links among `made` holding `folder` leads it,
 * or nothing where none holds it.
 */
function linkHolding(
	folder: string,
	made: readonly Mount[],
	home: string | undefined,
): Standing | undefined {
	for (const mount of [...made].reverse()) {
		if (mount.link === undefined) continue;
		const inside = insideFolder(mount.inside, home);
		const rest = inside === undefined ? undefined : within(inside, folder);
		if (rest === undefined) continue;
		return "doubt" in mount.link
			? mount.link
			: { folder: posix.join(mount.link.folder, rest) };
	}
	return undefined;
}

/** The folder inside bwrap the word names, unless only the shell can say. */
function insideFolder(
	word: string,
	home: string | undefined,
): string | undefined {
	const inside = standingAt(word, undefined, home, ROOT);
	return inside === undefined || "doubt" in inside ? undefined : inside.folder;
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
