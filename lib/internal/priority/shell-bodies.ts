/**
 * The commands a shell is given as one quoted word, as `bash -c 'tec
 * build //a:b'` gives them, read where the shell is the program its
 * step runs. The queue reads their kind and the World-build refusal
 * their builders, so this reading changes apart from either: each fix
 * to it once changed the queue's own file (CADENCE, 4 December).
 */

import { programRun } from "./programs-run.ts";
import { programPart, runSteps, withoutComments } from "./steps.ts";
import { wrappedPrograms } from "./wrapped-program.ts";

/**
 * A shell given its commands as one quoted word after `-c`, as `bash -c
 * 'tec build //a:b'`, `sh -ec "nix build"`, `sh -ce 'make'`, `bash -O
 * globstar -c 'x'` and `bash -c $'x'` are, or any other quoted string or
 * escape, read past whole, so a shell named inside one, as `echo "bash
 * -c 'x y'"` names it, is never taken for one run. An option read one way
 * that the next word refutes ends there, so no reading backtracks far
 * (lean 000004 on #2715, C); an option's word never opens with `-`, or
 * each `-o -o` reads two ways and twenty take seconds. `watch` and
 * `flock` hand their quoted words to a shell too, as `watch -n 60 'tec
 * build'` and `flock /tmp/l -c 'tec build'` do (round 000001 on #2765,
 * D).
 */
const SHELL_BODIES =
	/(?<![^\s;&|(`])(?<shell>(?:[^\s'"`]*\/)?(?:(?:ba|da|z|k)?sh(?:\s+[-+][oO]\s+\w[\w-]*|\s+--[\w-]+|\s+[-+][a-zA-Z]+)*?\s+-[a-zA-Z]*c[a-zA-Z]*|(?:watch|flock)(?:\s+[^\s'"`]+)*?)\s+)(?<body>'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\$'(?:[^'\\]|\\[\s\S])*')|\$'(?:[^'\\]|\\[\s\S])*'|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]/g;

/** What stands for a shell's quoted word, to ask whether the shell runs it. */
const BODY_MARK = "PI_SHELL_BODY";

/** A step that runs a shell on {@link BODY_MARK}. */
const RUNS_BODY = new RegExp(
	String.raw`^\s*(?:\S*\/)?(?:(?:ba|da|z|k)?sh|watch|flock)\s(?:[^\n]*\s)?${BODY_MARK}\s*$`,
);

/** The shells {@link RUNS_BODY} names, as a wrapper may run them. */
const SHELLS: ReadonlySet<string> = new Set([
	"bash",
	"dash",
	"flock",
	"ksh",
	"sh",
	"watch",
	"zsh",
]);

/**
 * Whether `step` runs a shell on {@link BODY_MARK}: as its program, or
 * past a wrapper the queue doesn't strip, as `jobs-broker run -- bash
 * -c` and `/usr/bin/nice sh -c` do (round 000020 on #2764, B).
 */
function runsBody(step: string): boolean {
	const run = programRun(step);
	// The step as written too, since stripping a bare `env` leaves its
	// `-C /x` before the shell.
	return (
		RUNS_BODY.test(run) ||
		RUNS_BODY.test(programPart(step)) ||
		[step, run].some((typed) =>
			wrappedPrograms(typed, SHELLS).some((words) =>
				RUNS_BODY.test(words.join(" ")),
			),
		)
	);
}

/**
 * The most shells' words asked about in one command, each costing a read
 * of the command up to it, and the most shells deep.
 */
const MOST_BODIES = 8;
export const MOST_SHELLS_DEEP = 3;

/** The escapes `$'...'` reads that the queue cares for; any other stands for itself. */
const ANSI_ESCAPES: Readonly<Record<string, string>> = { n: "\n", t: "\t" };

/** A shell's quoted word as the shell reads it. */
function unquoted(body: string): string {
	if (body.startsWith("'")) return body.slice(1, -1);
	if (body.startsWith("$'"))
		return body
			.slice(2, -1)
			.replace(/\\([\s\S])/g, (_, one: string) => ANSI_ESCAPES[one] ?? one);
	return body.slice(1, -1).replace(/\\([\\"$`\n])/g, "$1");
}

/**
 * The commands `command` runs through a shell given them as one quoted
 * word, as `timeout 600 bash -c 'tec build //a:b'` does, unquoted as the
 * shell reads them. A shell counts only where it is the program its
 * step runs, as the shell reads the command up to it: one under
 * `nix-offload there` or `ssh` runs elsewhere, one after `echo` is
 * printed, and one in a comment or a heredoc runs nowhere. A quoted
 * word is otherwise prose (the queue's `kindOf`), so `bash -c 'tec
 * build'` waited for no turn at all (lean 000039 on #2709).
 */
export function shellBodies(command: string): string[] {
	const text = withoutComments(command);
	const bodies: string[] = [];
	let asked = 0;
	for (const found of text.matchAll(SHELL_BODIES)) {
		const body = found.groups?.body;
		if (body === undefined) continue;
		if (asked >= MOST_BODIES) break;
		asked += 1;
		const before = text.slice(0, found.index + found[0].length - body.length);
		const step = runSteps(`${before}${BODY_MARK}`).at(-1);
		if (step === undefined || !runsBody(step)) continue;
		bodies.push(unquoted(body));
	}
	return bodies;
}
