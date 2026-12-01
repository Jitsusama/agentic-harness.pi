/**
 * Where a command reads the commands it runs from its stdin: a shell
 * given no line or script, a `source` of stdin, or ssh given no command
 * or a shell there that reads its own. The write guard (writes.ts) judges
 * what is piped into such a command as the command it runs. Which
 * program runs at last is followed past wrappers and launchers as
 * runs.ts reads them.
 */

import { tokenize } from "../../command/index.ts";
import { unquote } from "../../shell/index.ts";
import {
	ansiUnquoted,
	flatten,
	inlined,
	OPENER_LINES,
	uncommented,
} from "./flatten.ts";
import { optionsEnd } from "./options.ts";
import {
	type Runs,
	runs,
	SHELLS,
	SSH,
	shellOptions,
	unwrapped,
} from "./runs.ts";

/** Scripts that are stdin under another name. */
const STDIN = new Set(["/dev/stdin", "/dev/fd/0", "/proc/self/fd/0"]);

/** Builtins that run a script in the shell they are given in. */
const SOURCES = new Set(["source", "."]);

/**
 * Whether a command runs stdin as script in the shell it is given in, as
 * `source /dev/stdin` does.
 */
export function sourcesStdin(name: string, args: string[]): boolean {
	return SOURCES.has(name) && STDIN.has(args[0] ?? "");
}

/**
 * Whether a shell given `args` reads its commands on stdin: given no `-c`
 * line and no script but stdin itself, or told to with `-s`, whatever
 * words follow.
 */
export function readsStdin(args: string[]): boolean {
	const { end, line, stdin } = shellOptions(args);
	if (line) return false;
	const script = args[end];
	return stdin || script === undefined || STDIN.has(script);
}

/** How many launchers deep `ranAtLast` looks before it gives up. */
const LAUNCHED_DEPTH = 8;

/**
 * The words of the program a command runs at last, past every wrapper
 * and every launcher that hands its words on, such as `nice`, `setsid`
 * or `flock`; an opaque runner is where it stops. A line handed on, as
 * `su -c` or `script -c` hands one, gives each of its commands, as any
 * of them may read the stdin the line was given. A launcher whose words
 * read more than one way gives each reading's program, as any of them
 * may be the one that runs.
 */
export function ranAtLast(argv: string[]): string[][] {
	return ranAtLastFrom(unwrapped(argv), 0, new Map());
}

/**
 * What each walk from some words, so many launchers in, ran at last, for
 * one `ranAtLast`. A launcher's readings meet again on the words it hands
 * on, so each is walked once, rather than once for every way there.
 */
type Walked = Map<string, string[][]>;

/** `ranAtLast` from `words`, `depth` launchers in. */
function ranAtLastFrom(
	words: string[],
	depth: number,
	walked: Walked,
): string[][] {
	const key = JSON.stringify([words, depth]);
	const known = walked.get(key);
	if (known !== undefined) return known;
	const [program, ...args] = words;
	const ran =
		program === undefined || depth >= LAUNCHED_DEPTH
			? undefined
			: runs(program.split("/").at(-1) ?? "", args);
	const last =
		ran === undefined ? [words] : eachOnce(handedOn(ran, words, depth, walked));
	walked.set(key, last);
	return last;
}

/**
 * `programs` with each said once, since readings that meet again would
 * else multiply what each launcher gives by every way there.
 */
function eachOnce(programs: string[][]): string[][] {
	const seen = new Set<string>();
	return programs.filter((words) => {
		const key = JSON.stringify(words);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** What each reading of `ran`, launched by `words`, runs at last. */
function handedOn(
	ran: Runs,
	words: string[],
	depth: number,
	walked: Walked,
): string[][] {
	if (ran.opaque !== undefined) return [words];
	if ("either" in ran)
		return ran.either.flatMap((one) => handedOn(one, words, depth, walked));
	if ("line" in ran) {
		// Read as writes.ts reads a line: its $'...' strings made plain and
		// flattened, so a shell in a group, a subshell or a loop is one of
		// its commands, with its heredocs' opener lines ending either way.
		// Each flattened line once, when both readings give it.
		const flattened = new Set(
			OPENER_LINES.map((lines) => {
				const plain = ansiUnquoted(uncommented(ran.line, lines), lines);
				return flatten(inlined(plain, lines), lines).line;
			}),
		);
		const commands = [...flattened].flatMap((line) => tokenize(line).commands);
		if (commands.length === 0) return [words];
		return commands.flatMap((simple) =>
			ranAtLastFrom(
				unwrapped(simple.argv.map((word) => unquote(word.text))),
				depth + 1,
				walked,
			),
		);
	}
	// A program read again its own way, every word kept, is the same
	// launcher, so it spends no level of the depth.
	const again = ran.argv.length === words.length;
	return ranAtLastFrom(unwrapped(ran.argv), again ? depth : depth + 1, walked);
}

/**
 * Where ssh reads the commands it runs on stdin: given a host and no
 * command, or a shell there that reads its own on stdin.
 */
export function sshReadsStdin(args: string[]): boolean {
	const host = optionsEnd(args, SSH);
	if (host >= args.length) return false;
	const there = args.slice(optionsEnd(args, SSH, host + 1)).join(" ");
	const command = there.split(/\s+/).filter(Boolean);
	if (command.length === 0) return true;
	return ranAtLast(command).some(
		([program, ...rest]) =>
			program !== undefined &&
			SHELLS.has(program.split("/").at(-1) ?? "") &&
			readsStdin(rest),
	);
}
