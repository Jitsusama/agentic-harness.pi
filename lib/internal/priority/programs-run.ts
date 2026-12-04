/**
 * The programs a step runs, read past the words that run a later one:
 * the shell's own, such as `do` and `then`, and the programs that run
 * the next word as theirs, such as `sudo`, `nice` and `flock`. The queue
 * reads a step's kind from them, and the World-build refusal its
 * builders, so this reading changes apart from either.
 */

import { programPart } from "./steps.ts";

/**
 * A word a step's program comes after that {@link programPart} doesn't
 * take off: the shell's words opening a part of a compound command, a
 * case's arm and a backquote, and the programs that run the next word
 * as theirs, each with its options and the words those take. sudo's
 * long options that take a word read it apart as well as joined by
 * `=`. A Nix shell runs what follows its `-c`, while `nix-offload`
 * runs it on another machine, so it isn't one (1OGSE7 on #2702). Of
 * flock's options only `-w` and `-E` take a word, and long options
 * read as words of their own (lean 000026 on #2707, A and D). A long
 * option's name ends where its word starts, so `--class` isn't read in
 * `--classdata` (lean 000039 on #2709, B).
 */
const RUNS_NEXT =
	/^\s*(?:do|then|else|if|elif|while|until|!|\{|`|case\s+\S+\s+in|\(?[^\s()|;&`$]+\)|sudo(?:\s+-[ugCDhprtTU]\s+\S+|\s+--(?:user|group|host|prompt|chdir|chroot|role|type|other-user|close-from|command-timeout)\s+\S+|\s+-[A-Za-z]+|\s+--[\w-]+(?:=\S+)?)*|command|nohup|exec|setsid(?:\s+-[\w-]+)*|nice(?:\s+-n\s*-?\d+|\s+-\d+)?|time(?:\s+-p)?|xargs(?:\s+-[adEILnPs]\s*\S+|\s+-[0rtpxoi]+|\s+--[\w-]+(?:=\S+)?)*|stdbuf(?:\s+-[ioe]\s*\S+)*|ionice(?:\s+-[cnpPu]\s*\S+|\s+--(?:class|classdata|pid|pgid|uid)(?:\s+|=)\S+|\s+-t|\s+--ignore)*|taskset(?:\s+-[\w-]+)*\s+\S+|chrt(?:\s+-[\w-]+)*\s+\d+|flock(?:\s+-[wE]\s*\S+|\s+--(?:timeout|wait|conflict-exit-code)(?:\s+|=)\S+|\s+-[\w-]+(?:=\S+)?)*\s+\S+|systemd-run(?:\s+(?:-[pEuMH]|--(?:unit|property|setenv|uid|gid|nice|slice|description|working-directory|machine|host|on-[\w-]+|timer-property|path-property|socket-property|service-type))\s+\S+|\s+-[\w-]+(?:=\S+)?)*|nix\s+(?:shell|develop)(?:\s+(?!-c\b|--command\b)\S+)*\s+(?:-c|--command))\s+/;

/**
 * Where a step runs a command within its own, past its program: what
 * find runs on each file it finds, and a substitution's command.
 */
const RUNS_WITHIN = /(?<found>\s-(?:exec|execdir|ok|okdir)\s+)|\$\(\s*|`\s*/g;

/**
 * A step whose program is find, the one whose `-exec` runs a command
 * here: `nix-offload there --run -- find . -exec` runs it on another
 * machine (lean 000026 on #2707, B).
 */
const FINDS = /^(?:\S*\/)?find(?=\s)/;

/**
 * The most commands read within one step, as {@link MOST_PREFIXES} is
 * of prefixes: past it a step's later ones read light.
 */
const MOST_WITHIN = 32;

/**
 * The most prefixes read off one step: more than anyone writes, and few
 * enough that a step of thousands of `do` words is read in a moment.
 * Past it a step reads light, even one that builds: that fails open,
 * but only for a step nobody writes.
 */
const MOST_PREFIXES = 32;

/**
 * The program a step runs, past every prefix in whatever order they
 * come: `do timeout 3000 tec build` and `nice timeout 60 tec build`
 * mix the two kinds, and reading each kind once left both light (lean
 * 000027 on #2702).
 */
export function programRun(step: string): string {
	let bare = step;
	for (let read = 0; read < MOST_PREFIXES; read += 1) {
		const next = programPart(bare).replace(RUNS_NEXT, "");
		if (next === bare) break;
		bare = next;
	}
	return bare;
}

/**
 * The programs a step runs: its own, and each it runs within
 * ({@link RUNS_WITHIN}), as `find . -exec tec build {} +` and
 * `cp $(tec build //a:b) out` do. An `-exec` is read once the step or
 * a substitution before it runs find, as `cp $(find . -exec tec build
 * {} +) out` does (lean 000039 on #2709, A).
 */
export function programsRun(step: string): string[] {
	const own = programRun(step);
	const programs = [own];
	let finds = FINDS.test(own);
	for (const within of step.matchAll(RUNS_WITHIN)) {
		if (programs.length > MOST_WITHIN) break;
		if (within.groups?.found !== undefined && !finds) continue;
		const program = programRun(step.slice(within.index + within[0].length));
		finds ||= FINDS.test(program);
		programs.push(program);
	}
	return programs;
}
