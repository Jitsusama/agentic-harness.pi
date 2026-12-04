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

/** A short option moving the program with its folder joined on, as `-C/x`. */
const MOVES_TO_JOINED = /^-[CDw](?<to>[^=].*)$/;

/**
 * systemd-run's property naming the program's folder, as
 * `-p WorkingDirectory=X` and `--property=WorkingDirectory=X` give
 * (round 000015 on #2768, A).
 */
const WORKING_DIRECTORY = /^(?:-p|--property=)?WorkingDirectory=(?<to>.+)$/;

/**
 * Wrappers that run their program inside a tree they are given, as
 * `chroot X` and `bwrap --bind X /src` do, so each word of theirs may be
 * where it runs (round 000015 on #2768, E).
 */
const RUNS_INSIDE: ReadonlySet<string> = new Set(["bwrap", "chroot"]);

/**
 * Wrappers whose first word past their options is a file of theirs, as
 * the lock `flock` takes, never a program (round 000015 on #2768, C).
 */
const TAKES_A_FILE: ReadonlySet<string> = new Set(["flock"]);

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
 * `env -C ssh tec build`. Past `--` nothing is an option's.
 */
function mayBeValue(before: string | undefined, wrapper: string): boolean {
	if (before === undefined || before === "--") return false;
	if (!before.startsWith("-") || before.includes("=")) return false;
	return !(TAKES_NO_VALUE.get(wrapper)?.has(before) ?? false);
}

/**
 * The folders a wrapper's words move its program into, as `env -C X`,
 * `--working-directory=X` and `direnv exec X` give. Nothing else moves
 * it: an assignment naming a folder, or the lock file `flock` is given,
 * leaves it where the shell stands (round 000001 on #2765, G).
 */
export function movedFolders(words: readonly string[]): readonly string[] {
	const folders: string[] = [];
	// The wrapper whose words are being read, the last one named.
	let wrapper = "";
	for (const [index, word] of words.entries()) {
		if (WRAPPERS.has(nameOf(word))) wrapper = nameOf(word);
		folders.push(
			...foldersAt(word, words[index - 1], words[index + 1], wrapper),
		);
	}
	return folders;
}

/**
 * The folders one word of `wrapper`'s moves its program into, given the
 * words beside it.
 */
function foldersAt(
	word: string,
	before: string | undefined,
	next: string | undefined,
	wrapper: string,
): readonly string[] {
	if (RUNS_INSIDE.has(wrapper)) return [word];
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
	// whether its file is still to come.
	let wrapper = nameOf(words[first]);
	let fileOwed = TAKES_A_FILE.has(wrapper);
	for (let index = first + 1; index < words.length; index += 1) {
		const word = words[index] ?? "";
		const value = mayBeValue(words[index - 1], wrapper);
		if (fileOwed && !value && !word.startsWith("-")) {
			fileOwed = false;
			continue;
		}
		const name = programNamed(word);
		if (name === undefined) continue;
		if (SENDS_AWAY.has(name) && !value) break;
		if (names.has(name)) runs.push(words.slice(index));
		if (WRAPPERS.has(name) && !value) {
			wrapper = name;
			fileOwed = TAKES_A_FILE.has(name);
		}
	}
	return runs;
}
