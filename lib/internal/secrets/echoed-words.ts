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
 * redirected, one inside a group, a substitution or backticks, one
 * holding a substitution, and every one in a command that holds a
 * loop, a branch, an `exec` or a heredoc is left where it is, since
 * a shell may yet run what it prints. A command this can't read to
 * its end is given back whole, so a miss here errs towards a dump.
 */

/** Words that let a later pipe or redirection take what a list prints. */
const TAKES_WHAT_IS_PRINTED = new Set([
	"if",
	"while",
	"until",
	"for",
	"case",
	"select",
	"exec",
]);

/** The commands whose own words are only printed. */
const PRINTS = new Set(["echo", "printf"]);

/** What ends a bare word. */
const ENDS_WORD = new Set([..." \t\n;&|(){}<>'\"`\\"]);

/** What a printed word may hold outside quotes. */
const PLAIN = /[A-Za-z0-9_@%+=:,./?!~^-]/;

/** What may follow a `$` in a printed word and still only be printed. */
const NAMES_A_VALUE = /[A-Za-z0-9_?#@*!$]/;

/** Where the quoted run opening at `at` ends, or -1 where it never does. */
function quoteEnd(command: string, at: number, printed: boolean): number {
	const quote = command.charAt(at);
	if (quote === "'") {
		const end = command.indexOf("'", at + 1);
		return end < 0 ? -1 : end + 1;
	}
	for (let i = at + 1; i < command.length; i++) {
		const c = command.charAt(i);
		if (c === "\\") i++;
		else if (c === '"') return i + 1;
		else if (printed && c === "`") return -1;
		else if (printed && c === "$" && command[i + 1] === "(") return -1;
	}
	return -1;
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
			i = quoteEnd(command, i, true);
			if (i < 0) return -1;
			end = i;
		} else if (c === "$" && NAMES_A_VALUE.test(command[i + 1] ?? "")) {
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

/** `command`, less the words its `echo` and `printf` only print. */
export function withoutEchoedWords(command: string): string {
	const kept: string[] = [];
	let from = 0;
	let depth = 0;
	let opens = true;
	let at = 0;
	while (at < command.length) {
		const c = command.charAt(at);
		if (c === " " || c === "\t") {
			at++;
		} else if (c === "\n" || c === ";") {
			opens = true;
			at++;
		} else if (command.startsWith("&&", at) || command.startsWith("||", at)) {
			opens = true;
			at += 2;
		} else if (c === "'" || c === '"') {
			at = quoteEnd(command, at, false);
			if (at < 0) return command;
			opens = false;
		} else if (c === "`" || command.startsWith("<<", at)) {
			return command;
		} else if (c === "\\") {
			opens = false;
			at += 2;
		} else if (c === "(" || c === "{") {
			depth++;
			opens = false;
			at++;
		} else if (c === ")" || c === "}") {
			if (depth === 0) return command;
			depth--;
			opens = false;
			at++;
		} else if (ENDS_WORD.has(c)) {
			opens = false;
			at++;
		} else {
			let end = at + 1;
			while (end < command.length && !ENDS_WORD.has(command.charAt(end))) end++;
			const word = command.slice(at, end);
			if (TAKES_WHAT_IS_PRINTED.has(word)) return command;
			const printed =
				opens && depth === 0 && PRINTS.has(word)
					? printedEnd(command, end)
					: -1;
			if (printed >= 0) {
				kept.push(command.slice(from, end));
				from = printed;
			}
			opens = false;
			at = printed >= 0 ? printed : end;
		}
	}
	if (kept.length === 0) return command;
	kept.push(command.slice(from));
	return kept.join("");
}
