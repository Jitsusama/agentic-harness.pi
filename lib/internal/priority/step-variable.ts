/**
 * A variable as each step of a shell command sees it: set for that step
 * alone, exported by an earlier step, or inherited from the shell the
 * command runs in. The queue reads what a command tells it this way,
 * World's push gate class (push-class.ts) and when its work is due to
 * start (due-to-start.ts), so both read a command alike.
 */

import { markedRunSteps, type RunStep, throughSubshells } from "./steps.ts";

/**
 * A backslash ending a line, which joins the next line to it as one, as
 * the shell reads `WORLD_PUSH_CLASS=0 \` over `git push`.
 */
const CONTINUED = /\\\n/g;

/** A variable set as one word, as `WORLD_PUSH_CLASS=0`. */
const ASSIGNED = /^([A-Za-z_]\w*)=(\S*)$/;

/**
 * What the shell knows of a variable between steps: its value, and
 * whether it is exported, so the commands it runs see it.
 */
interface Variable {
	readonly value: string | undefined;
	readonly exported: boolean;
}

/**
 * Whether a branch of an `if`, `while` or `until` runs: as its
 * condition says when that is `true`, `:` or `false` alone, perhaps
 * negated with `!`, else maybe, as for a `for` or `select` loop.
 */
type Taken = "yes" | "no" | "maybe";

/**
 * A branch the shell is in: whether it runs, and whether one before it
 * in its `if` did, which an `elif` or `else` runs only without.
 */
interface Branch {
	readonly taken: Taken;
	readonly ran: Taken;
}

/**
 * What the shell knows between steps: the variable, the branches it is
 * in, innermost last, and the condition the last `if`, `elif`,
 * `while`, `until`, `for` or `select` opened, which its `then` or
 * `do` takes, and whether an `elif` opened it.
 */
interface Shell {
	readonly variable: Variable;
	readonly branches: readonly Branch[];
	readonly condition: Taken;
	readonly elif: boolean;
}

/**
 * The value a variable reads as when a branch that may not run set it:
 * no reader takes it, so the queue reads it as given none (as push
 * class 2), rather than crediting what only some branches set.
 */
const UNKNOWN = "?";

/** A `case ... in` that opens a step, as its first arm may follow. */
const CASE_OPENS = /^\s*case\s+\S+\s+in(\s+|$)/;

/** A case pattern that opens an arm's step, up to its `)`. */
const PATTERN = /^\s*\(?[^()]*\)\s*/;

/** A `case`'s arm, which may run or not. */
const ARM: Branch = { taken: "maybe", ran: "maybe" };

/**
 * A command's steps, with each line its backslash continues joined on,
 * each marked whether a lone `&` sends it to the background.
 */
export function markedStepsOf(command: string): RunStep[] {
	return markedRunSteps(command.replace(CONTINUED, " "));
}

/**
 * The value `name` has for each of `steps`' own commands: as the step
 * sets it before its command, or through `env`, past what the command
 * runs under (see `ownAssignment`); else as an earlier step exported it,
 * or assigned it once exported; else `inherited`, the value the shell
 * runs with, until a step unsets it or takes its export with
 * `export -n`, or the step's own `env -i` or `env -u` keeps it from the
 * command. Nothing for a step that sees none. A value is read as
 * written, so one set through another variable reads as its text, such
 * as `$C`, which no reader takes; one exported in a subshell is seen
 * only within it, as steps.ts's `RunStep` says: a list a lone `&`
 * sends to the background, a part of a pipe, or a `( ... )`. One
 * set in a branch that never runs, as `if false; then` opens, changes
 * nothing; one set in a branch that may not run reads as unknown
 * ({@link UNKNOWN}), but where `true`, `:` or `false` decides it.
 * `sudo` resets what its command is given, unless `readBy` is the
 * harness, which reads the words, not the command's environment, as
 * for a time a job asks to start by (F86 on #2506).
 */
export function valuesAtSteps(
	steps: readonly RunStep[],
	name: string,
	inherited?: string,
	readBy: "command" | "harness" = "command",
): (string | undefined)[] {
	const start: Shell = {
		variable: { value: inherited, exported: inherited !== undefined },
		branches: [],
		condition: "maybe",
		elif: false,
	};
	return throughSubshells(
		steps,
		start,
		({ step: whole, closes, inArray, inCase: within }, shell) => {
			const { variable } = shell;
			const opens = CASE_OPENS.test(whole);
			const inCase = within || opens;
			// An arm's command follows its pattern, and the first arm's its
			// `case ... in` too, on the same line.
			const step = inCase
				? whole.replace(CASE_OPENS, "").replace(PATTERN, "")
				: whole;
			const own = ownAssignment(step, name, readBy === "command");
			const shells =
				variable.exported && !own.cleared ? variable.value : undefined;
			// An array's line holds words, not a command, so its `then` or
			// `fi` opens or closes no branch, and its `export` sets nothing
			// (F1, F4, F8 of 8ba236c1's round).
			const branched = inArray ? shell : branchesAfter(step, closes, shell);
			const after = inArray ? variable : afterStep(step, name, variable);
			// A case's arm may run or not, as a branch on a condition no
			// word decides (F81, F93 on #2506).
			const reach = inCase ? [...branched.branches, ARM] : branched.branches;
			return [
				own.given ?? shells,
				{ ...branched, variable: setIn(reach, variable, after) },
			] as const;
		},
		// A subshell's end puts back the variable alone: the branches it
		// opened or closed are the command's words, read on past it, as a
		// `then a | b` keeps its `then` (F48, F65 on #2506).
		(within, began) => ({ ...within, variable: began.variable }),
	);
}

/**
 * The variable after a step that changed it from `before` to `after`
 * within `branches`: unchanged where one never runs, unknown where one
 * may not ({@link UNKNOWN}), else as the step left it.
 */
function setIn(
	branches: readonly Branch[],
	before: Variable,
	after: Variable,
): Variable {
	if (branches.some(({ taken }) => taken === "no")) return before;
	const changed =
		after.value !== before.value || after.exported !== before.exported;
	if (!changed || branches.every(({ taken }) => taken === "yes")) {
		return after;
	}
	return { value: UNKNOWN, exported: before.exported || after.exported };
}

/**
 * The branches the shell is in once a step's leading words are read:
 * `then` and `do` open one on the condition before them, `else`
 * turns it, `fi` and `done` close it, and `if`, `elif`, `while`,
 * `until`, `for` and `select` set the condition the rest reads as,
 * which any command after the condition's first makes maybe.
 * A `case` opens none here: its arms are read as branches that may
 * not run, from what steps.ts says of the step.
 * `closes` names the closing words that closed a compound command.
 */
function branchesAfter(
	step: string,
	closes: readonly string[],
	shell: Shell,
): Shell {
	const words = step.trim().split(/\s+/).filter(Boolean);
	let { branches, condition, elif } = shell;
	for (const [at, raw] of words.entries()) {
		const word = raw.replace(/^\(+/, "");
		const top = branches.at(-1);
		const inner = branches.slice(0, -1);
		if (word === "" || word === "{" || word === "!") continue;
		if (CONDITIONS.has(word)) {
			const read = conditionOf(words.slice(at + 1));
			condition = word === "until" ? not(read) : read;
			elif = word === "elif";
			break;
		}
		if (word === "for" || word === "select") {
			condition = "maybe";
			elif = false;
			break;
		}
		if (word === "then" || word === "do") {
			branches =
				elif && top !== undefined
					? [
							...inner,
							{
								taken: and(not(top.ran), condition),
								ran: or(top.ran, condition),
							},
						]
					: [...branches, { taken: condition, ran: condition }];
			condition = "maybe";
			elif = false;
			continue;
		}
		if (word === "else" && top !== undefined) {
			branches = [...inner, { taken: not(top.ran), ran: "yes" }];
			continue;
		}
		// A closer glued to a redirection, as `done<f` and `fi&>log` are,
		// still closes (F49, F19 on #2506), and one closes only where the
		// step's shape says it closed a compound command: a case pattern
		// spelled `done)`, `done )` or `done|b)` closes none, and popping a
		// branch there would credit an export the shell may never run (F1,
		// F16, F8, F11).
		const closer = /^[^)<>&]*/.exec(word)?.[0] ?? word;
		if ((closer === "fi" || closer === "done") && closes.includes(closer)) {
			branches = inner;
			continue;
		}
		// A command: one that follows a condition's first, as `&&`, `||`,
		// `;` or a pipe joins it, decides it instead, so the condition is
		// maybe (F75, F92, F85 on #2506; F50). Past a `then` or `do` it
		// already is.
		condition = "maybe";
		break;
	}
	return { variable: shell.variable, branches, condition, elif };
}

/** The words that open a condition its `then` or `do` takes. */
const CONDITIONS = new Set(["if", "elif", "while", "until"]);

/**
 * Whether a condition holds, from its words: `true` or `:` alone
 * holds and `false` does not, each perhaps after `!`, which turns it;
 * anything else may or may not.
 */
function conditionOf(words: readonly string[]): Taken {
	const negated = words[0] === "!";
	const rest = (negated ? words.slice(1) : words).join(" ");
	const read: Taken =
		rest === "true" || rest === ":" ? "yes" : rest === "false" ? "no" : "maybe";
	return negated ? not(read) : read;
}

/** The other way: what runs when `taken` does not. */
function not(taken: Taken): Taken {
	return taken === "yes" ? "no" : taken === "no" ? "yes" : "maybe";
}

/** Both: whether a branch runs that needs `one` and `other`. */
function and(one: Taken, other: Taken): Taken {
	if (one === "no" || other === "no") return "no";
	return one === "yes" && other === "yes" ? "yes" : "maybe";
}

/** Either: whether one of two branches ran. */
function or(one: Taken, other: Taken): Taken {
	if (one === "yes" || other === "yes") return "yes";
	return one === "no" && other === "no" ? "no" : "maybe";
}

/**
 * What a step's own words give a variable for its command alone: a
 * value, and whether the value the shell holds is kept from it, as
 * `env -i` and `env -u` keep it.
 */
interface Own {
	readonly given: string | undefined;
	readonly cleared: boolean;
}

/**
 * The words that open a group, a branch or a test of the shell's own,
 * which the command after them runs in the same shell, with the
 * variables set before it as its own: `{`, `then`, `do`, `else`, `!`,
 * and the `if`, `elif`, `while` and `until` whose command it tests. A
 * subshell's `(` is read off the word it opens.
 */
const OPENS = new Set([
	"{",
	"then",
	"do",
	"else",
	"!",
	"if",
	"elif",
	"while",
	"until",
]);

/**
 * A program that runs the command after it with the environment it was
 * given: the options it reads, those of them that take the next word as
 * their value, the words it reads after them before the command (as
 * `timeout`'s duration), and whether a variable may be set after it, as
 * `env` reads `NAME=value` as one where `nice` would run it.
 */
interface Wrapper {
	readonly valued: ReadonlySet<string>;
	readonly operands: number;
	readonly assigns: boolean;
}

/**
 * The programs {@link ownAssignment} reads through, by {@link Wrapper}.
 * `sudo` is not one: under its default `env_reset` it runs its command
 * with a fresh environment that keeps only what `env_keep` names, so a
 * variable exported before it, or one the shell inherited, is not its
 * command's, and {@link ownAssignment} clears it. `sudo VAR=value cmd`
 * may still pass `VAR` where the policy grants `SETENV` (as `ALL`
 * does), so reading it as unknown is a conservative choice, as is
 * reading `sudo -E` the same way.
 */
/**
 * `sudo` by any path, and `doas` and `run0`, which reset the
 * environment the same way by default (F89, F94 on #2506).
 */
const SUDO = /^(?:\S*\/)?(?:sudo|doas|run0)$/u;

const WRAPPERS: ReadonlyMap<string, Wrapper> = new Map([
	[
		"timeout",
		{
			valued: new Set(["-s", "-k", "--signal", "--kill-after"]),
			operands: 1,
			assigns: false,
		},
	],
	[
		"nice",
		{ valued: new Set(["-n", "--adjustment"]), operands: 0, assigns: false },
	],
	[
		"env",
		{
			valued: new Set([
				"-u",
				"--unset",
				"-C",
				"--chdir",
				"-S",
				"--split-string",
			]),
			operands: 0,
			assigns: true,
		},
	],
	["command", { valued: new Set(), operands: 0, assigns: false }],
	["exec", { valued: new Set(["-a"]), operands: 0, assigns: false }],
	["nohup", { valued: new Set(), operands: 0, assigns: false }],
	["time", { valued: new Set(), operands: 0, assigns: true }],
	// Its subcommand and the folder whose environment it loads.
	["direnv", { valued: new Set(), operands: 2, assigns: false }],
]);

/**
 * The value a step gives `name` for its own command alone: assigned
 * before it, or after `env`, past what it runs under: a subshell, a
 * group or a branch it opens (see {@link OPENS}), and the programs that
 * run a command as they were given it (see {@link WRAPPERS}), as
 * `timeout 600 env WORLD_PUSH_CLASS=0 git push` gives 0. Nothing for a
 * step that gives none, or one that only assigns, which sets the
 * shell's own. An `env` that empties the environment or takes the
 * variable out of it, or an `exec -c`, which runs its command with an
 * empty one, clears what came before it and keeps the shell's own from
 * the command, as `sudo` does (see {@link WRAPPERS}).
 */
function ownAssignment(step: string, name: string, sudoResets: boolean): Own {
	const words = step.trim().split(/\s+/).filter(Boolean);
	let given: string | undefined;
	let cleared = false;
	let assigns = true;
	let at = 0;
	while (at < words.length) {
		const word = (words[at] ?? "").replace(/^\(+/, "");
		if (word === "" || OPENS.has(word)) {
			assigns = true;
			at += 1;
			continue;
		}
		const set = ASSIGNED.exec(word);
		if (set !== null) {
			// Past a program that runs its next word, this is that word.
			if (!assigns) return { given: undefined, cleared };
			if (set[1] === name) given = set[2];
			at += 1;
			continue;
		}
		if (SUDO.test(word)) {
			return sudoResets
				? { given: undefined, cleared: true }
				: { given, cleared };
		}
		const wrapper = WRAPPERS.get(word);
		if (wrapper === undefined) return { given, cleared };
		if (word === "direnv" && words[at + 1] !== "exec") {
			return { given, cleared };
		}
		const options = pastOptions(words, at + 1, wrapper.valued);
		const read = words.slice(at + 1, options);
		if (
			(word === "env" && envClears(read, name)) ||
			(word === "exec" && execClears(read))
		) {
			given = undefined;
			cleared = true;
		}
		at = options + wrapper.operands;
		assigns = wrapper.assigns;
	}
	return { given: undefined, cleared };
}

/**
 * Whether `env`'s options take `name` out of the environment it runs
 * its command with: `-i`, `-` or `--ignore-environment` empty it, and
 * `-u` or `--unset` naming the variable takes it out. It runs them
 * before the variables it sets.
 */
function envClears(options: readonly string[], name: string): boolean {
	return options.some(
		(option, at) =>
			EMPTIES.has(option) ||
			option === `-u${name}` ||
			option === `--unset=${name}` ||
			((option === "-u" || option === "--unset") && options[at + 1] === name),
	);
}

/**
 * Whether `exec`'s options hold `-c`, which runs its command with an
 * empty environment, alone or among others, as `-lc`: read up to an `a`,
 * whose name is the rest of its word or the word after it.
 */
function execClears(options: readonly string[]): boolean {
	let named = false;
	for (const option of options) {
		if (named) {
			named = false;
			continue;
		}
		if (option === "--" || !option.startsWith("-")) continue;
		const letters = option.slice(1);
		const name = letters.indexOf("a");
		const read = name === -1 ? letters : letters.slice(0, name);
		if (read.includes("c")) return true;
		named = name === letters.length - 1;
	}
	return false;
}

/** `env`'s options that run its command with an empty environment. */
const EMPTIES = new Set(["-i", "-", "--ignore-environment"]);

/**
 * Where a program's options end among `words`, from `at`: past each word
 * starting with `-`, and the value after each of `valued`, up to `--`,
 * which ends them and is read with them. Short options run together, as
 * getopt reads them: the first of `valued` among them takes the rest of
 * the word as its value, or the next word when it ends it, so
 * `exec -la name` names the command `name` and `exec -ac` names it `c`.
 */
function pastOptions(
	words: readonly string[],
	at: number,
	valued: ReadonlySet<string>,
): number {
	let next = at;
	while (next < words.length) {
		const word = words[next] ?? "";
		if (word === "--") return next + 1;
		if (!word.startsWith("-")) return next;
		next += takesNextWord(word, valued) ? 2 : 1;
	}
	return next;
}

/**
 * Whether an option word takes the next word as its value: one of
 * `valued`, or short options run together whose first of `valued` ends
 * the word, as `-la` does where `-a` is valued.
 */
function takesNextWord(word: string, valued: ReadonlySet<string>): boolean {
	if (valued.has(word)) return true;
	if (word.startsWith("--")) return false;
	const letters = [...word.slice(1)];
	const first = letters.findIndex((letter) => valued.has(`-${letter}`));
	return first !== -1 && first === letters.length - 1;
}

/**
 * What the shell knows of `name` after a step: an `export` sets and
 * exports it, an `export -n` keeps it from the commands the shell runs,
 * an `unset` clears it, and a step of assignments alone sets it,
 * exported only if it was. Each is read past the words of
 * {@link OPENS}, which run it in the same shell, as
 * `then export WORLD_PUSH_CLASS=0` does, and past a subshell's `(`,
 * whose end steps.ts's `RunStep` marks.
 */
function afterStep(step: string, name: string, variable: Variable): Variable {
	const all = step.trim().replace(/^\(+/, "").split(/\s+/).filter(Boolean);
	const opened = all.findIndex((word) => !OPENS.has(word));
	const [first, ...rest] = opened === -1 ? [] : all.slice(opened);
	if (first === "unset") {
		return rest.includes(name)
			? { value: undefined, exported: false }
			: variable;
	}
	// `declare -x` and `typeset -x` export as `export` does, and `+x`
	// takes it back as `export -n` does; without either they only set.
	const declaring = first === "declare" || first === "typeset";
	const flags = rest.filter((word) => /^[-+]/.test(word));
	const exporting =
		first === "export" ||
		(declaring && flags.some((flag) => /^[-+]\w*x/.test(flag)));
	const unexporting = declaring
		? flags.some((flag) => /^\+\w*x/.test(flag))
		: exporting && rest.includes("-n");
	const words =
		exporting || declaring
			? rest.filter((word) => !/^[-+]/.test(word))
			: [first, ...rest];
	const assignsOnly = words.every(
		(word) => word !== undefined && ASSIGNED.test(word),
	);
	if (!(exporting || declaring || assignsOnly)) return variable;
	let { value, exported } = variable;
	for (const word of words) {
		const set = ASSIGNED.exec(word ?? "");
		const names = word === name || set?.[1] === name;
		if (set?.[1] === name) value = set[2];
		if (exporting && names) exported = !unexporting;
	}
	return { value, exported };
}
