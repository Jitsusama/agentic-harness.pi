/**
 * The program a step runs, read past the programs that run a later word
 * here, word by word: `/usr/bin/nice tec build`, `env -C /x nix build`
 * and `jobs-broker run --quest X -- tec test` each run the build. A
 * wrapper's own options may take words, so past one every word naming a
 * program asked about is read as a program that may be run, whatever
 * comes between; that doubt reads as running it, since over-refusing is
 * the safe way for the home line's guards to fail (1OGSE7, 4 December).
 * A word names a program only bare or in a `bin` folder, so an option's
 * folder, as `env -C ~/src/nix tec build` gives, hides nothing after it
 * (round 000020 on #2764, A).
 */

/**
 * Programs known to run a later word here, whatever options of their own
 * they take. The list is closed: a program outside it, such as a script
 * of one's own, is read as the program run.
 */
const WRAPPERS: ReadonlySet<string> = new Set([
	"bwrap",
	"chronic",
	"chroot",
	"chrt",
	"command",
	"direnv",
	"doas",
	"entr",
	"env",
	"exec",
	"firejail",
	"flock",
	"ionice",
	"jobs-broker",
	"ltrace",
	"nice",
	"nohup",
	"numactl",
	"parallel",
	"perf",
	"prlimit",
	"runuser",
	"setpriv",
	"setsid",
	"stdbuf",
	"strace",
	"sudo",
	"systemd-cat",
	"systemd-inhibit",
	"systemd-run",
	"taskset",
	"time",
	"timeout",
	"unbuffer",
	"unshare",
	"watch",
	"xargs",
]);

/**
 * Options of the known wrappers that take no value, by wrapper, so the
 * word after one is a program: `env -i ssh room` sends away. An option
 * not listed may take one (1OGSE7, on round 000001's fix on #2765).
 */
const TAKES_NO_VALUE: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	[
		"env",
		new Set(["-0", "-i", "-v", "--debug", "--ignore-environment", "--null"]),
	],
	[
		"flock",
		new Set([
			"-e",
			"-n",
			"-o",
			"-s",
			"-u",
			"-x",
			"--close",
			"--exclusive",
			"--nb",
			"--nonblock",
			"--shared",
			"--unlock",
			"--verbose",
		]),
	],
	["setsid", new Set(["-c", "-f", "-w", "--ctty", "--fork", "--wait"])],
	[
		"sudo",
		new Set([
			"-A",
			"-b",
			"-E",
			"-H",
			"-i",
			"-k",
			"-n",
			"-P",
			"-S",
			"-s",
			"--askpass",
			"--background",
			"--login",
			"--non-interactive",
			"--preserve-env",
			"--preserve-groups",
			"--reset-timestamp",
			"--set-home",
			"--shell",
			"--stdin",
		]),
	],
	[
		"systemd-run",
		new Set([
			"-d",
			"-G",
			"-P",
			"-q",
			"-r",
			"-S",
			"-t",
			"--collect",
			"--no-ask-password",
			"--no-block",
			"--pipe",
			"--pty",
			"--quiet",
			"--remain-after-exit",
			"--same-dir",
			"--scope",
			"--shell",
			"--system",
			"--user",
			"--wait",
		]),
	],
	["time", new Set(["-p", "-v", "--portability", "--verbose"])],
	[
		"timeout",
		new Set(["-v", "--foreground", "--preserve-status", "--verbose"]),
	],
]);

/**
 * Long options of the known wrappers that run the program in another
 * folder, given as the next word or after `=`: env's, sudo's and bwrap's
 * `--chdir`, systemd-run's `--working-directory`, unshare's and
 * parallel's `--wd`, firejail's `--private-cwd`. Any prefix of one at
 * least {@link SHORTEST_LONG_PREFIX} long counts, as getopt_long takes
 * `--chd` (round 000015 on #2768, D).
 */
const MOVES_TO: readonly string[] = [
	"--chdir",
	"--private-cwd",
	"--wd",
	"--workdir",
	"--working-directory",
];

/** The fewest characters of a long option read as naming one. */
const SHORTEST_LONG_PREFIX = 4;

/**
 * Short options that run the program in another folder, env's and
 * bwrap's `-C`, sudo's `-D` and unshare's `-w`, alone or last of a group
 * (`-iC`), taking the next word (round 000015 on #2768, D).
 */
const MOVES_TO_GROUPED = /^-[A-Za-z]*[CDw]$/;

/**
 * A short option moving the program with its folder joined on, alone or
 * last of a group, as `-C/x` and `-vC/x` give (round 000019 on #2769, B).
 */
const MOVES_TO_JOINED = /^-[A-Za-z]*?[CDw](?<to>[^=].*)$/;

/**
 * systemd-run's property naming the program's folder, as
 * `-p WorkingDirectory=X`, `--property=WorkingDirectory=X` and a prefix
 * of `--property` give, quoted or not (round 000015 on #2768, A; round
 * 000019 on #2769, C).
 */
const WORKING_DIRECTORY =
	/^(?:-p|--pr[a-z]*=)?['"]?WorkingDirectory=(?<to>[^'"]+)['"]?$/;

/**
 * bwrap's options naming a folder outside and where it is seen inside,
 * as `--bind X /src` does.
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
const TAKES_TWO: ReadonlySet<string> = new Set([
	...BINDS,
	"--bind-data",
	"--file",
	"--ro-bind-data",
	"--setenv",
	"--symlink",
]);

/**
 * Wrappers whose first word past their options is their own, never a
 * program: the lock `flock` takes (round 000015 on #2768, C) and the
 * duration `timeout` takes, so `timeout --foreground ssh room tec build`
 * runs tec here (the same round's F6).
 */
const FIRST_WORD_THEIRS: ReadonlySet<string> = new Set(["flock", "timeout"]);

/** Programs that run a later word on another machine. */
const SENDS_AWAY: ReadonlySet<string> = new Set(["mosh", "nix-offload", "ssh"]);

/** A shell assignment before a program, as `FOO=1`. */
const ASSIGNMENT = /^[A-Za-z_]\w*=/;

/** A word's program name, past its folder. */
export function nameOf(word: string | undefined): string {
	return (word ?? "").slice((word ?? "").lastIndexOf("/") + 1);
}

/**
 * A folder programs are run from, as `/usr/bin`, `~/.nix-profile/bin`
 * and `~/.bin` are.
 */
const PROGRAM_FOLDER = /(?:^|\/)\.?s?bin$/;

/**
 * Whether a word may be an option's value: it follows an option given
 * alone that `wrapper` may take a value for, as `ssh` follows `-C` in
 * `env -C ssh tec build`. A group of short options takes none where
 * none of its letters does (`flock -xn`). Past `--` nothing is an
 * option's.
 */
function mayBeValue(before: string | undefined, wrapper: string): boolean {
	if (before === undefined || before === "--") return false;
	if (!before.startsWith("-") || before.includes("=")) return false;
	const alone = TAKES_NO_VALUE.get(wrapper);
	if (alone === undefined) return true;
	if (alone.has(before)) return false;
	const group = /^-(?<letters>[A-Za-z]{2,})$/.exec(before)?.groups?.letters;
	return (
		group === undefined || [...group].some((letter) => !alone.has(`-${letter}`))
	);
}

/**
 * The folders a wrapper's words move its program into, as `env -C X`,
 * `--working-directory=X` and `direnv exec X` give. Nothing else moves
 * it: an assignment naming a folder, or the lock file `flock` is given,
 * leaves it where the shell stands (round 000001 on #2765, G). `here`
 * is where the shell stands, which a bwrap with no `--chdir` keeps.
 */
export function movedFolders(
	words: readonly string[],
	here?: string,
): readonly string[] {
	const folders: string[] = [];
	for (const [index, word] of words.entries()) {
		const name = nameOf(word);
		if (name === "bwrap")
			folders.push(...bwrapFolder(words.slice(index + 1), here));
		if (name === "chroot")
			folders.push(...chrootFolder(words.slice(index + 1)));
		folders.push(...foldersAt(word, words[index - 1], words[index + 1]));
	}
	return folders;
}

/**
 * Where bwrap runs its program, outside: the folder its `--chdir` names,
 * through the bind that shows it inside, as `--bind X /src --chdir /src`
 * runs in X. A folder it only binds runs nothing there (round 000019 on
 * #2769, D). With no `--chdir` it runs at the caller's own path inside,
 * so a bind onto that path, as `--bind ~/world/x "$PWD"`, runs there
 * (1OGSE7 on #2769's fix).
 */
function bwrapFolder(
	words: readonly string[],
	here: string | undefined,
): readonly string[] {
	const binds: [outside: string, inside: string][] = [];
	let chdir: string | undefined;
	for (const [index, word] of words.entries()) {
		const outside = words[index + 1];
		const inside = words[index + 2];
		if (BINDS.has(word) && outside !== undefined && inside !== undefined) {
			binds.push([outside, inside]);
		}
		if (word === "--chdir") chdir = words[index + 1];
	}
	if (chdir === undefined) return callersThrough(binds, here);
	const at = chdir;
	const bind = binds
		.filter(([, inside]) => at === inside || at.startsWith(`${inside}/`))
		.at(-1);
	return bind === undefined ? [at] : [`${bind[0]}${at.slice(bind[1].length)}`];
}

/** A word naming the caller's own folder, as `"$PWD"` and `$(pwd)` do. */
const CALLERS_FOLDER = /^(["']?)(?:\$PWD|\$\{PWD\}|\$\(pwd\)|`pwd`)\1$/;

/**
 * Where a bwrap with no `--chdir` runs, outside: the caller's folder,
 * `here`, through the last bind whose inside holds it, or nowhere moved
 * where no bind does.
 */
function callersThrough(
	binds: readonly (readonly [outside: string, inside: string])[],
	here: string | undefined,
): readonly string[] {
	for (const [outside, inside] of [...binds].reverse()) {
		if (CALLERS_FOLDER.test(inside)) return [outside];
		if (here === undefined) continue;
		if (here === inside || here.startsWith(`${inside}/`))
			return [`${outside}${here.slice(inside.length)}`];
	}
	return [];
}

/**
 * Where chroot runs its program: the root it is given, past its options,
 * since it moves to that root's top first.
 */
function chrootFolder(words: readonly string[]): readonly string[] {
	const root = words.find((word) => !word.startsWith("-"));
	return root === undefined ? [] : [root];
}

/** The folders one word moves its program into, given the words beside it. */
function foldersAt(
	word: string,
	before: string | undefined,
	next: string | undefined,
): readonly string[] {
	const property = WORKING_DIRECTORY.exec(word)?.groups?.to;
	if (property !== undefined) return [property];
	const equals = word.indexOf("=");
	if (word.startsWith("--") && equals > 0) {
		return namesMove(word.slice(0, equals)) ? [word.slice(equals + 1)] : [];
	}
	const takesNext =
		namesMove(word) ||
		MOVES_TO_GROUPED.test(word) ||
		(word === "exec" && nameOf(before) === "direnv");
	if (takesNext) return next === undefined ? [] : [next];
	const joined = MOVES_TO_JOINED.exec(word)?.groups?.to;
	return joined === undefined ? [] : [joined];
}

/** Whether a long option is one of {@link MOVES_TO}, or a long enough prefix of one. */
function namesMove(option: string): boolean {
	return (
		option.startsWith("--") &&
		option.length >= SHORTEST_LONG_PREFIX &&
		MOVES_TO.some((moves) => moves.startsWith(option))
	);
}

/**
 * The program a word past a wrapper names: bare, or in a `bin` folder.
 * Any other path is an option's value, not a program run.
 */
function programNamed(word: string): string | undefined {
	const slash = word.lastIndexOf("/");
	if (slash < 0) return word;
	return PROGRAM_FOLDER.test(word.slice(0, slash)) ? nameOf(word) : undefined;
}

/**
 * The words of `program` from each program it may run: its first word
 * past assignments and a lone `--`, or, past a wrapper, each word that
 * `names` holds by its name, in order. None after a program sending
 * work away, and none at all where a wrapper runs none of them. A
 * sender's name that may be an option's value ends nothing, since
 * reading it as a sender would let a build here go unrefused (round
 * 000001 on #2765, C).
 */
export function wrappedPrograms(
	program: string,
	names: ReadonlySet<string>,
): readonly (readonly string[])[] {
	const words = program.trim().split(/\s+/);
	const first = words.findIndex(
		(word) => word !== "--" && !ASSIGNMENT.test(word),
	);
	if (first < 0) return [];
	if (!WRAPPERS.has(nameOf(words[first]))) return [words.slice(first)];
	const runs: string[][] = [];
	// The wrapper whose options are being read, the last one run, and
	// its own first word, as flock's lock file: still to come, or maybe
	// the word just read, when that word may have been an option's value
	// instead (round 000019 on #2769, A).
	let wrapper = nameOf(words[first]);
	let own: "owed" | "maybe-read" | "read" = ownWordOf(wrapper);
	for (let index = first + 1; index < words.length; index += 1) {
		const word = words[index] ?? "";
		const value =
			mayBeValue(words[index - 1], wrapper) ||
			TAKES_TWO.has(words[index - 2] ?? "");
		const bare = !word.startsWith("-");
		if (own === "owed" && bare) {
			own = value ? "maybe-read" : "read";
			continue;
		}
		// Past a word that may have been the wrapper's own, the next may be
		// its own or the program: read as maybe the program, never as a
		// sender.
		const mayBeOwn = own === "maybe-read" && bare;
		if (mayBeOwn) own = "read";
		const name = programNamed(word);
		if (name === undefined) continue;
		if (SENDS_AWAY.has(name) && !value && !mayBeOwn) break;
		if (names.has(name)) runs.push(words.slice(index));
		if (WRAPPERS.has(name) && !value && !mayBeOwn) {
			wrapper = name;
			own = ownWordOf(name);
		}
	}
	return runs;
}

/** Whether `wrapper` is still owed a first word of its own, as flock's lock. */
function ownWordOf(wrapper: string): "owed" | "read" {
	return FIRST_WORD_THEIRS.has(wrapper) ? "owed" : "read";
}
