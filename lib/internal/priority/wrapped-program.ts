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
 * Whether `word` may be an option's value: it follows an option given
 * alone, as `ssh` follows `-C` in `env -C ssh tec build`. Past `--`
 * nothing is an option's.
 */
function mayBeValue(words: readonly string[], index: number): boolean {
	const before = words[index - 1] ?? "";
	return before.startsWith("-") && before !== "--" && !before.includes("=");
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
	for (let index = first + 1; index < words.length; index += 1) {
		const name = programNamed(words[index] ?? "");
		if (name === undefined) continue;
		if (SENDS_AWAY.has(name) && !mayBeValue(words, index)) break;
		if (names.has(name)) runs.push(words.slice(index));
	}
	return runs;
}
