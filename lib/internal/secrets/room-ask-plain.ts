/**
 * What a shell may make of the command of a secret ask from another
 * machine, and the one shape a cloud program's call may take there
 * (room-ask-production.ts).
 *
 * Joel is shown the command and says yes or no to it, and the
 * production-cloud guard reads it for what it would change, so what is
 * read has to be what runs. A shell builds words as it runs: from a
 * command's output, a variable, an escape, a pattern, a list in
 * braces. Each round of review found another spelling of a name the
 * refusals sought as written (`H$(:)OME`, `$'PATH'`, `gclou?`), and a
 * list of spellings has no end. So since 4 December nothing is sought,
 * and a shell's text is read only where it can be read whole:
 *
 * - No word of an ask holds a backtick, or a `$` that isn't a read of
 *   the secret's own variable, whoever would hand the word to a shell,
 *   and that read stands beside no letter or digit, which an item
 *   with nothing in it would join into a name.
 * - A shell is the command itself, as `sh -c` of one plain command:
 *   words, quoted text and the secret in double quotes, with no
 *   operator, redirection, pattern, list, variable set or word the
 *   shell keeps for itself (`eval`, `exec`, `trap`). Then each word
 *   that runs is the word written. A shell named anywhere else, a
 *   program that runs its words as a script (`watch`, `ssh`,
 *   `script`: the guard's own list) and `env`, which sets and splits
 *   what follows it, refuse the ask.
 * - A cloud program the guard reads a call of is the command's one
 *   call: its first word, or that one plain command's.
 *
 * So no word of a call is built, and nothing runs before it to change
 * where it looks for its settings or what its name means (the rounds
 * on #2741 and #2743).
 *
 * What stays unread is another program's own text (a script for
 * python, git's settings, a file the command runs), which Joel's line
 * shows whole, and what this machine already holds: Joel's own
 * settings files, and one an earlier ask he let through wrote.
 */

import { runsItsWords } from "../../core/internal/guardian/cloud-shell.ts";

/** A quote, backtick or backslash, which a shell reads past. */
const READ_PAST = /['"`\\]/;

/** Whether a shell reads past the character at `at`: those, and a line's end after a backslash. */
export function isReadPast(chars: readonly string[], at: number): boolean {
	const char = chars[at] ?? "";
	return READ_PAST.test(char) || (char === "\n" && chars[at - 1] === "\\");
}

/** The shells whose one plain command is read here: each reads it alike. */
const READ_SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "dash"]);

/** Other shells, each with ways of its own to build a word. */
const OTHER_SHELLS: ReadonlySet<string> = new Set([
	"zsh",
	"ksh",
	"mksh",
	"yash",
	"ash",
	"busybox",
	"toybox",
	"fish",
	"csh",
	"tcsh",
	"nu",
	"pwsh",
	"xonsh",
	"elvish",
	"osh",
]);

/**
 * The words sh, bash and dash keep for themselves, from their manuals:
 * a command that starts with one runs no program by that name, and
 * several read their words again as a script or run them as a command
 * (`eval`, `trap`, `source`, `exec`, `command`, `time`). None is
 * needed to hand a secret to one program, so none is judged apart.
 */
const SHELLS_OWN: ReadonlySet<string> = new Set([
	".",
	":",
	"[",
	"[[",
	"alias",
	"bg",
	"bind",
	"break",
	"builtin",
	"caller",
	"case",
	"cd",
	"chdir",
	"command",
	"compgen",
	"complete",
	"compopt",
	"continue",
	"coproc",
	"declare",
	"dirs",
	"disown",
	"do",
	"done",
	"echo",
	"elif",
	"else",
	"enable",
	"esac",
	"eval",
	"exec",
	"exit",
	"export",
	"false",
	"fc",
	"fg",
	"fi",
	"for",
	"function",
	"getopts",
	"hash",
	"help",
	"history",
	"if",
	"jobs",
	"kill",
	"let",
	"local",
	"logout",
	"mapfile",
	"popd",
	"printf",
	"pushd",
	"pwd",
	"read",
	"readarray",
	"readonly",
	"return",
	"select",
	"set",
	"shift",
	"shopt",
	"source",
	"suspend",
	"test",
	"then",
	"time",
	"times",
	"trap",
	"true",
	"type",
	"typeset",
	"ulimit",
	"umask",
	"unalias",
	"unset",
	"until",
	"wait",
	"while",
]);

/** A letter, digit or underscore: what two parts of a name meet at. */
const OF_A_NAME = /[A-Za-z0-9_]/;

/** A word that sets a variable for the command after it, or adds to one (`NAME+=`). */
const SETS_A_VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*\+?=/;

/** Why a shell's line isn't read, where it is anything but one plain command. */
const NOT_PLAIN =
	"its command runs a shell as anything but sh -c of one plain command";

/**
 * How many characters the `$` at `at` reads as, where it is a read of
 * `given` (`$NAME`, `${NAME}`) or stands for itself before a space or
 * the text's end. Nothing where it starts anything else: another
 * variable, a command's output, an escape, a count.
 */
function secretRead(
	text: string,
	at: number,
	given: string,
): number | undefined {
	const rest = text.slice(at + 1);
	if (rest.startsWith(`{${given}}`)) return given.length + 3;
	if (
		rest.startsWith(given) &&
		!/[A-Za-z0-9_]/.test(rest[given.length] ?? "")
	) {
		return given.length + 1;
	}
	const next = rest[0];
	return next === undefined || /\s/.test(next) ? 1 : undefined;
}

/** Where each `$` of `text` stands. */
function dollars(text: string): number[] {
	const found: number[] = [];
	let at = text.indexOf("$");
	for (; at !== -1; at = text.indexOf("$", at + 1)) found.push(at);
	return found;
}

/**
 * Whether `text` holds anything a shell would fill in but the secret:
 * a backtick, or a `$` that isn't a read of `given`. Quotes shelter
 * nothing here, and neither does a command that names no shell: a
 * word may be a script for whatever it is handed to (`eval`, `watch`,
 * git's alias), which reads it again.
 */
function fillsMore(text: string, given: string): boolean {
	return (
		text.includes("`") ||
		dollars(text).some((at) => secretRead(text, at, given) === undefined)
	);
}

/**
 * Whether `text` reads the secret beside a letter or a digit, quotes
 * and backslashes read past: an item with nothing in it would
 * leave the two sides one word (`pro"$SECRET"d-project`), and one side
 * alone a name (`$SECRET''gcloud`) (the round on #2743, B).
 */
function joinsAName(text: string, given: string): boolean {
	const chars = text.split("");
	const beside = (from: number, step: number): string => {
		let at = from;
		while (isReadPast(chars, at)) at += step;
		return chars[at] ?? "";
	};
	return dollars(text).some((at) => {
		const read = secretRead(text, at, given) ?? 1;
		return (
			read > 1 &&
			(OF_A_NAME.test(beside(at - 1, -1)) ||
				OF_A_NAME.test(beside(at + read, 1)))
		);
	});
}

/** A character a shell reads as itself outside quotes, with no meaning of its own. */
const PLAIN = /[A-Za-z0-9_@%+=:,./-]/;

/** A line as it is read: its words, or why it isn't one plain command. */
type Line = { readonly words: readonly string[] } | { readonly why: string };

/**
 * The words of `script` where it is one plain line: words of plain
 * characters, single-quoted text, double-quoted text and reads of
 * `given` inside double quotes, set apart by spaces. A why where it
 * holds anything else outside quotes (an operator, a redirection, a
 * pattern, a list in braces, a line's end), since each is a second
 * command or a word built from what isn't written, and where the
 * secret is read outside double quotes: a shell splits what it reads
 * there, and drops the word where the item holds nothing, so the
 * words after it would each stand one place earlier than they were
 * read (the round on #2743, E).
 */
function plainLine(script: string, given: string): Line {
	const words: string[] = [];
	let word: string | undefined;
	let quote: string | undefined;
	for (let at = 0; at < script.length; at += 1) {
		const char = script[at] ?? "";
		if (quote === "'") {
			if (char === "'") quote = undefined;
			else word = `${word ?? ""}${char}`;
		} else if (char === "$") {
			const read = secretRead(script, at, given);
			if (read === undefined) return { why: NOT_PLAIN };
			if (read > 1 && quote !== '"') {
				return { why: `its command reads $${given} outside double quotes` };
			}
			word = `${word ?? ""}${script.slice(at, at + read)}`;
			at += read - 1;
		} else if (quote === '"') {
			if (char === '"') quote = undefined;
			else if (char === "`") return { why: NOT_PLAIN };
			else if (char === "\\") {
				const next = script[at + 1];
				if (next === undefined || next === "\n") return { why: NOT_PLAIN };
				word = `${word ?? ""}${/["\\$`]/.test(next) ? next : `\\${next}`}`;
				at += 1;
			} else word = `${word ?? ""}${char}`;
		} else if (char === " " || char === "\t") {
			if (word !== undefined) words.push(word);
			word = undefined;
		} else if (char === "'" || char === '"') {
			quote = char;
			word ??= "";
		} else if (PLAIN.test(char)) {
			word = `${word ?? ""}${char}`;
		} else {
			return { why: NOT_PLAIN };
		}
	}
	if (quote !== undefined) return { why: NOT_PLAIN };
	if (word !== undefined) words.push(word);
	return { words };
}

/**
 * The line a command hands a shell read here, where the command is
 * that shell named bare, `-c` and the line, and nothing more.
 */
function shellLine(argv: readonly string[], given: string): Line {
	const [shell = "", flag, script] = argv;
	if (
		argv.length !== 3 ||
		!READ_SHELLS.has(shell) ||
		flag !== "-c" ||
		script === undefined
	) {
		return { why: NOT_PLAIN };
	}
	return plainLine(script, given);
}

/**
 * The program a word names where it stands as a command: itself where
 * it is a bare name, or its last part where it is a path from the
 * root, from here or from the folder above. A path from anywhere else
 * (`owner/bash`, an address) names none.
 */
function programOf(word: string): string | undefined {
	if (!word.includes("/")) return word;
	return /^\.{0,2}\//.test(word)
		? word.slice(word.lastIndexOf("/") + 1)
		: undefined;
}

/**
 * Why `words` may run some of themselves as a script, or nothing
 * where no word names what would: a shell, a program the guard knows
 * to run its words as one, or `env`, which sets variables for the
 * command after it and splits a word into one (`env -S`). Which word
 * stands as a command is the other programs' to say, so a word that
 * only happens to be such a name (a title of `fish`) is refused too,
 * and the why says no more than that it is named.
 */
function handedOn(words: readonly string[]): string | undefined {
	const named = words
		.map(programOf)
		.find(
			(name) =>
				name !== undefined &&
				(READ_SHELLS.has(name) ||
					OTHER_SHELLS.has(name) ||
					runsItsWords(name) ||
					name === "env"),
		);
	return named === undefined
		? undefined
		: `its command names ${named} as a word of its own, which may run its other words as a script`;
}

/**
 * Why what a shell would make of the command's words can't be read
 * from them, or nothing where it can: the words hold nothing for a
 * shell to fill in but the secret, read beside no part of a name, and
 * a shell is the command itself, handed one plain command that starts
 * with a program written out: one the secret named would be the item's
 * to choose, not the line's Joel reads (the round on #2748, B).
 *
 * Where the command's one call is `listed`, a program a room may ask
 * for held to its own words (room-ask-programs.ts), no word of it is
 * sought as a program's name: such a program runs none of its words,
 * and until 4 December `gh run watch` and a title of `fish` were
 * refused for a word that only happened to be one.
 */
export function shellUnread(
	argv: readonly string[],
	given: string,
	listed = false,
): string | undefined {
	if (argv.some((word) => fillsMore(word, given))) {
		return `its command holds more than $${given} for a shell to fill in`;
	}
	if (argv.some((word) => joinsAName(word, given))) {
		return `its command joins two parts of a word with $${given}`;
	}
	if (!READ_SHELLS.has(argv[0] ?? "")) {
		return listed ? undefined : handedOn(argv);
	}
	const line = shellLine(argv, given);
	if ("why" in line) return line.why;
	const [program = ""] = line.words;
	if (program === "" || SETS_A_VARIABLE.test(program)) return NOT_PLAIN;
	if (program.includes("$")) {
		return `its command has a shell run what $${given} holds as its program`;
	}
	if (SHELLS_OWN.has(program)) {
		return `its command has a shell run ${program}, a word it keeps for itself`;
	}
	return listed ? undefined : handedOn(line.words);
}

/**
 * The words of the command's one call: its own, or those of the one
 * plain command a shell read here is handed. A command that hands a
 * shell anything else is refused before this is asked (`shellUnread`),
 * and answers its own words here.
 */
export function oneCall(
	argv: readonly string[],
	given: string,
): readonly string[] {
	if (!READ_SHELLS.has(argv[0] ?? "")) return argv;
	const line = shellLine(argv, given);
	return "words" in line ? line.words : argv;
}

/**
 * Whether `program`, a cloud program the guard read a call of, is the
 * command's one call: its first word, named bare, or the first word of
 * the one plain command a shell read here is handed. Anything else (a
 * wrapper before it, a second command, a pipe) changes what the call
 * is or how it runs in ways the guard's reading of the call doesn't
 * hold.
 */
export function standsAlone(
	argv: readonly string[],
	program: string,
	given: string,
): boolean {
	if (argv[0] === program) return true;
	const line = shellLine(argv, given);
	return "words" in line && line.words[0] === program;
}
