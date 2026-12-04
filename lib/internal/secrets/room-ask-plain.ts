/**
 * What a shell may fill in, in the command of a secret ask from another
 * machine, and the one shape a cloud program's call may take there
 * (room-ask-production.ts).
 *
 * Joel is shown the command and says yes or no to it, and the
 * production-cloud guard reads it for what it would change, so what is
 * read has to be what runs. A shell builds words as it runs: from a
 * command's output, a variable, an escape. Each round of review found
 * another spelling of a name the refusals sought as written
 * (`H$(:)OME`, `$'PATH'`, `g${x}cloud`), and a list of spellings has
 * no end. So since 4 December nothing is sought: a command that names
 * a shell may have it fill in the secret's own variable and nothing
 * else, which is all an ask needs a shell for, and a cloud program the
 * guard reads a call of must be the command's one call, given alone
 * or as `sh -c` of that one line. Then no word of the call is built,
 * nothing runs before it to change where it looks for its settings or
 * what its name means, and what the guard read is what runs (the round
 * on #2741, A and C).
 *
 * What stays unread is another program's own text (a script for
 * python, a file the command runs), which Joel's line shows whole, and
 * what this machine already holds: Joel's own settings files, and one
 * an earlier ask he let through wrote.
 */

/** A quote, backtick or backslash, which a shell reads past. */
const READ_PAST = /['"`\\]/;

/** Whether a shell reads past the character at `at`: those, and a line's end after a backslash. */
export function isReadPast(chars: readonly string[], at: number): boolean {
	const char = chars[at] ?? "";
	return READ_PAST.test(char) || (char === "\n" && chars[at - 1] === "\\");
}

/** A word as a shell reads it past those, its capitals kept. */
function unquoted(text: string): string {
	const chars = [...text];
	return chars.filter((_, at) => !isReadPast(chars, at)).join("");
}

/** The shells whose words are read here: the plain part of each reads alike. */
const READ_SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "dash"]);

/** Other shells, each with ways of its own to build a word. */
const OTHER_SHELLS: ReadonlySet<string> = new Set([
	"zsh",
	"ksh",
	"mksh",
	"yash",
	"ash",
	"busybox",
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
 * The shells a command's words name, wherever one stands: as a word of
 * its own, at a path's end, or inside a word another program splits
 * (`env -S 'sh -c ...'`).
 */
function shellsNamed(argv: readonly string[]): string[] {
	return argv
		.flatMap((word) => unquoted(word).split(/\s+/))
		.map((part) => part.slice(part.lastIndexOf("/") + 1))
		.filter((name) => READ_SHELLS.has(name) || OTHER_SHELLS.has(name));
}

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

/**
 * Whether `text` holds anything a shell would fill in but the secret:
 * a backtick, or a `$` that isn't a read of `given`. Quotes shelter
 * nothing here: a word a shell reads as written may be a script for
 * the next (`eval`, `env -S`, a shell inside a shell), which reads it
 * again.
 */
function fillsMore(text: string, given: string): boolean {
	if (text.includes("`")) return true;
	let at = text.indexOf("$");
	for (; at !== -1; at = text.indexOf("$", at + 1)) {
		if (secretRead(text, at, given) === undefined) return true;
	}
	return false;
}

/**
 * Why what a shell would make of the command's words can't be read
 * from them, or nothing where it can, or where the words name no
 * shell and so are each what they say. Every word is held to it, since
 * which of them a shell is handed is the other programs' to say. The
 * secret's own read may not stand between two parts of a name either:
 * an item with nothing in it would join them.
 */
export function shellFills(
	argv: readonly string[],
	given: string,
): string | undefined {
	const shells = shellsNamed(argv);
	if (shells.length === 0) return undefined;
	const other = shells.find((name) => !READ_SHELLS.has(name));
	if (other) {
		return `its command runs ${other}, a shell whose words aren't read here`;
	}
	if (argv.some((word) => fillsMore(word, given))) {
		return `its command has a shell fill in more than $${given}`;
	}
	const joins = new RegExp(
		`[A-Za-z0-9_-]\\$(\\{${given}\\}[A-Za-z0-9_-]|${given}-)`,
	);
	if (argv.some((word) => joins.test(unquoted(word)))) {
		return `its command joins two parts of a word with $${given}`;
	}
	return undefined;
}

/** A character a shell reads as itself outside quotes, with no meaning of its own. */
const PLAIN = /[A-Za-z0-9_@%+=:,./-]/;

/**
 * The words of `script` where it is one plain line: words of plain
 * characters, single-quoted text, double-quoted text and reads of
 * `given`, set apart by spaces. Nothing where it holds anything else
 * outside quotes (an operator, a redirection, a pattern, a line's
 * end), since each is a second command or a word built from what
 * isn't written.
 */
function plainLine(script: string, given: string): string[] | undefined {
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
			if (read === undefined) return undefined;
			word = `${word ?? ""}${script.slice(at, at + read)}`;
			at += read - 1;
		} else if (quote === '"') {
			if (char === '"') quote = undefined;
			else if (char === "`") return undefined;
			else if (char === "\\") {
				const next = script[at + 1];
				if (next === undefined || next === "\n") return undefined;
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
			return undefined;
		}
	}
	if (quote !== undefined) return undefined;
	if (word !== undefined) words.push(word);
	return words;
}

/**
 * Whether `program`, a cloud program the guard read a call of, is the
 * command's one call: its first word, named bare, or the first word of
 * the one plain line a shell read here is handed with `-c`. Anything
 * else (a wrapper before it, a second command, a pipe, a variable set
 * for it) changes what the call is or how it runs in ways the guard's
 * reading of the call doesn't hold.
 */
export function standsAlone(
	argv: readonly string[],
	program: string,
	given: string,
): boolean {
	if (argv[0] === program) return true;
	const [shell = "", flag, script] = argv;
	return (
		argv.length === 3 &&
		READ_SHELLS.has(shell) &&
		flag === "-c" &&
		script !== undefined &&
		plainLine(script, given)?.[0] === program
	);
}
