/**
 * The program a step runs, read past the programs that run a later word
 * here, word by word: `/usr/bin/nice tec build`, `env -C /x nix build`
 * and `jobs-broker run --quest X -- tec test` each run the build. A
 * wrapper's own options may take words, so past one the first word
 * naming a program asked about is read as the program run, whatever
 * comes between; that doubt reads as running it, since over-refusing is
 * the safe way for the home line's guards to fail (1OGSE7, 4 December).
 */

/** Programs that run a later word here, whatever options of their own they take. */
const WRAPPERS: ReadonlySet<string> = new Set([
	"chrt",
	"command",
	"direnv",
	"doas",
	"env",
	"exec",
	"flock",
	"ionice",
	"jobs-broker",
	"nice",
	"nohup",
	"setsid",
	"stdbuf",
	"sudo",
	"systemd-run",
	"taskset",
	"time",
	"timeout",
	"unbuffer",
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
 * The words of `program` from the program it runs on: its first word
 * past assignments and a lone `--`, or, past a wrapper, the first word
 * that `names` holds by its name. Nothing where a wrapper runs none of
 * them, or a program sending work away comes first.
 */
export function wrappedProgram(
	program: string,
	names: ReadonlySet<string>,
): readonly string[] | undefined {
	const words = program.trim().split(/\s+/);
	const first = words.findIndex(
		(word) => word !== "--" && !ASSIGNMENT.test(word),
	);
	if (first < 0) return undefined;
	if (!WRAPPERS.has(nameOf(words[first]))) return words.slice(first);
	const run = words.findIndex(
		(word, index) =>
			index > first &&
			(names.has(nameOf(word)) || SENDS_AWAY.has(nameOf(word))),
	);
	if (run < 0 || SENDS_AWAY.has(nameOf(words[run]))) return undefined;
	return words.slice(run);
}
