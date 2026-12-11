/**
 * The words a command only prints, taken out of it before it is
 * asked whether it prints the environment.
 *
 * On 11 December a command that held `echo "env rc=$?"` was read as
 * `env` on its own, since the word follows an opening quote and only
 * an assignment follows it, as in `sh -c "env"`. So its whole answer
 * was read as a printing of the environment and every bare word
 * shaped like a credential in it was hidden: eight commit ids, a
 * word of a setting and two file names.
 *
 * Only what is surely printed is taken out: the words of an `echo`
 * or a `printf` that opens a command of the outermost list and ends
 * at that list's next `;`, `&&`, `||` or line. One piped on or
 * redirected, one inside a substitution, and one holding a
 * substitution is left where it is, since a shell may yet run what
 * it prints.
 *
 * This is no shell, so a command it can't be sure of is given back
 * whole, and a miss here errs towards a dump. That is every command
 * holding a group, a loop, a branch, a function, an alias, an
 * `eval`, an `exec` where a command may stand, a heredoc,
 * backticks, a comment, a quote opened with a dollar, a quote that
 * holds a substitution, a quote or a backslash where a command's
 * name stands, a brace that is no plain `${name}`, the shell's last
 * word or its own command by name, and a `printf` that keeps its
 * words in a variable.
 */

/** Words that give a command back whole wherever they stand bare. */
const NOT_READ = new Set([
	"if",
	"while",
	"until",
	"for",
	"case",
	"select",
	"function",
	"eval",
	"alias",
	"enable",
	"coproc",
]);

/** Words after which a command's name may still stand. */
const LEADS = new Set([
	"command",
	"builtin",
	"time",
	"!",
	"then",
	"do",
	"else",
]);

/** The commands whose own words are only printed. */
const PRINTS = new Set(["echo", "printf"]);

/** What ends a bare word. */
const ENDS_WORD = new Set([..." \t\n;&|(){}<>'\"`\\"]);

/** What a printed word may hold outside quotes. */
const PLAIN = /[A-Za-z0-9_@%+=:,./?!~^-]/;

/** What may follow a `$` in a printed word and still only be printed. */
const NAMES_A_VALUE = /[A-Za-z0-9_?#@*!$]/;

/** A value in braces that runs nothing: a name and what shapes it. */
const BRACED_VALUE = /^\{[A-Za-z0-9_#!@*][^\s{}'"`$|;&()<>\\]*\}/;

/**
 * What a command names that runs a word kept from the one before:
 * the shell's last word, bare or in braces, where it may be shaped or
 * read by name, and the command it is running.
 */
const RUNS_WHAT_WAS_KEPT = /\$\{?!?_|BASH_COMMAND/;

/** A printf told to keep its words in a variable. */
const KEEPS_ITS_WORDS = /(?:^|[ \t])-v/;

/**
 * Where the quoted run opening at `at` ends; -1 where it never does,
 * and where a double-quoted one holds what a shell runs inside it,
 * whose own quotes this can't follow.
 */
function quoteEnd(command: string, at: number): number {
	if (command.charAt(at) === "'") {
		const end = command.indexOf("'", at + 1);
		return end < 0 ? -1 : end + 1;
	}
	for (let i = at + 1; i < command.length; i++) {
		const c = command.charAt(i);
		if (c === "\\") i++;
		else if (c === '"') return i + 1;
		else if (c === "`") return -1;
		else if (c === "$" && runsInQuote(command, i + 1)) return -1;
	}
	return -1;
}

/** Whether what follows a `$` at `at` runs a command: `(`, or a brace then a blank or a bar. */
function runsInQuote(command: string, at: number): boolean {
	const c = command.charAt(at);
	if (c === "(") return true;
	return c === "{" && /[\s|]/.test(command.charAt(at + 1));
}

/** Whether the list goes on to its next command at `at`, or ends. */
function endsCommand(command: string, at: number): boolean {
	if (at >= command.length) return true;
	const c = command.charAt(at);
	if (c === "\n" || c === ";") return true;
	return command.startsWith("&&", at) || command.startsWith("||", at);
}

/**
 * Where the words printed from `at` end, when they are surely only
 * printed and the command ends after them; -1 otherwise, and where
 * there are none.
 */
function printedEnd(command: string, at: number): number {
	let i = at;
	let end = -1;
	while (i < command.length) {
		const c = command.charAt(i);
		if (c === " " || c === "\t") {
			i++;
		} else if (c === "'" || c === '"') {
			i = quoteEnd(command, i);
			if (i < 0) return -1;
			end = i;
		} else if (c === "$" && NAMES_A_VALUE.test(command.charAt(i + 1))) {
			i += 2;
			end = i;
		} else if (PLAIN.test(c)) {
			i++;
			end = i;
		} else {
			break;
		}
	}
	return end >= 0 && endsCommand(command, i) ? end : -1;
}

/** Where the words `word` prints from `at` end, as {@link printedEnd} says. */
function printedBy(word: string, command: string, at: number): number {
	const end = printedEnd(command, at);
	if (end < 0 || word !== "printf") return end;
	return KEEPS_ITS_WORDS.test(command.slice(at, end)) ? -1 : end;
}

/** Where the bare word opening at `at` ends. */
function wordEnd(command: string, at: number): number {
	let end = at + 1;
	while (end < command.length && !ENDS_WORD.has(command.charAt(end))) end++;
	return end;
}

/** `command`, less the words its `echo` and `printf` only print. */
export function withoutEchoedWords(command: string): string {
	if (RUNS_WHAT_WAS_KEPT.test(command)) return command;
	const kept: string[] = [];
	let from = 0;
	let depth = 0;
	// Whether a command's name may stand here, and whether one that
	// only prints would open a command of the outermost list.
	let names = true;
	let opens = true;
	let at = 0;
	while (at < command.length) {
		const c = command.charAt(at);
		if (c === " " || c === "\t") {
			at++;
			continue;
		}
		if (c === "\n" || c === ";") {
			names = true;
			opens = true;
			at++;
			continue;
		}
		if (command.startsWith("&&", at) || command.startsWith("||", at)) {
			names = true;
			opens = true;
			at += 2;
			continue;
		}
		const named: boolean = names;
		const opened: boolean = opens;
		names = false;
		opens = false;
		if (c === "'" || c === '"') {
			if (named) return command;
			at = quoteEnd(command, at);
			if (at < 0) return command;
		} else if (c === "\\") {
			if (named) return command;
			at += 2;
		} else if (c === "`" || c === "#" || command.startsWith("<<", at)) {
			return command;
		} else if (c === "(") {
			depth++;
			at++;
		} else if (c === ")") {
			if (depth === 0) return command;
			depth--;
			at++;
		} else if (c === "{" || c === "}") {
			// A brace that is no plain value may open or close a group.
			const value =
				c === "{" && command.charAt(at - 1) === "$"
					? BRACED_VALUE.exec(command.slice(at))
					: null;
			if (value === null) return command;
			at += value[0].length;
		} else if (ENDS_WORD.has(c)) {
			at++;
		} else {
			const end = wordEnd(command, at);
			const word = command.slice(at, end);
			const next = command.charAt(end);
			if (NOT_READ.has(word) || (named && word === "exec")) return command;
			if (word.endsWith("$") && (next === "'" || next === '"')) {
				return command;
			}
			if (PRINTS.has(word) && /^[ \t]*\(/.test(command.slice(end))) {
				return command;
			}
			const printed =
				opened && depth === 0 && PRINTS.has(word)
					? printedBy(word, command, end)
					: -1;
			if (printed >= 0) {
				kept.push(command.slice(from, end));
				from = printed;
			}
			names = named && LEADS.has(word);
			at = printed >= 0 ? printed : end;
		}
	}
	if (kept.length === 0) return command;
	kept.push(command.slice(from));
	return kept.join("");
}
