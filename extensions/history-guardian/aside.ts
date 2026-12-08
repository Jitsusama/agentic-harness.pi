/**
 * Putting a set-aside step before a git command that throws work away.
 *
 * A hard reset, a checkout of every path, a forced branch delete and
 * a forced clean were refused every time, which held work the person
 * asked for and handed it back to them to run by hand. They run now,
 * each behind a step (`aside.sh`) that keeps what it would lose, under
 * a ref or moved aside, and says the command that brings it back.
 *
 * The step goes before the command as a command of its own, joined by
 * `&&`, and the command is left exactly as written after it, so
 * whatever reads the line later reads the same git command. That holds
 * only where the command is a plain step of a chain: first on the
 * line, or after `;`, `&&` or a newline. After `||` or a pipe the join
 * would change which commands run, and inside a substitution, a group
 * or a loop there is no place for it, so none is given and the command
 * stays refused.
 *
 * The line is read here command by command, and every command on it
 * that can't be brought back must take the step, or none is given.
 * A count of steps against what the guard found is not enough: the
 * guard splits a line its own way, and a clean sent after a reset by
 * a lone `&` is one find to it and two commands to the shell.
 */

import { fileURLToPath } from "node:url";
import {
	applyEdits,
	type Edit,
	type SimpleCommand,
	tokenize,
	type Word,
} from "../../lib/command/index.ts";
import {
	type DestructiveMatch,
	detectDestructiveCommand,
} from "../../lib/core/internal/guardian/history-gate.ts";
import { stripShellData } from "../../lib/shell/index.ts";

/** The step itself, a script beside this file. */
const STEP = fileURLToPath(new URL("./aside.sh", import.meta.url));

/** What may join a command to the one before it and still take the step. */
const PLAIN_JOINS = new Set([";", "&&", "\n"]);

/**
 * What the shell reads anew each time it meets it: a substitution, or
 * a variable that moves between two reads. The step is handed the
 * command's words as written, so the shell reads them once for the
 * step and once for git, and such a word would name one thing to keep
 * and another to throw away.
 */
const READ_ANEW =
	/\$\(|`|[<>]\(|\$\{?(?:RANDOM|SRANDOM|SECONDS|EPOCHSECONDS|EPOCHREALTIME|LINENO|\?|_(?![A-Za-z0-9_]))/;

/**
 * A pattern the shell matches against the folder's files. The step
 * before a clean moves files, so the shell reads such a word once for
 * the step and, the matches gone, hands git the pattern itself the
 * second time, which reaches into folders the first reading never
 * did. In quotes git reads it both times.
 */
const SHELL_PATTERN = /[*?[]/;

/** Whether `text`, a command as written, holds a pattern the shell reads. */
const holdsPattern = (text: string) =>
	SHELL_PATTERN.test(stripShellData(text).replace(/\\./g, ""));

/** `path` as one shell word, read as it is whatever it holds. */
const asWritten = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`;

/**
 * `command` with the step before each of its commands that `matches`
 * says can be set aside for, or nothing where any of them is written
 * where the step can't go. `command` is the line with its force pushes
 * already leased, since a lease changes no other command.
 */
export function setAsideFirst(
	command: string,
	matches: readonly DestructiveMatch[],
): string | null {
	const wanted = matches.filter((match) => match.keeps !== undefined).length;
	if (wanted === 0) return null;
	const line = tokenize(command);
	if (!line.supported) return null;
	const edits: Edit[] = [];
	let before = 0;
	for (const one of line.commands) {
		const joins = line.connectors.filter(
			({ span }) => span.start >= before && span.end <= one.span.start,
		);
		before = one.span.end;
		const words = said(one);
		const [first] = words;
		const last = words.at(-1);
		if (first === undefined || last === undefined) continue;
		const text = line.source.slice(first.span.start, last.span.end);
		const found = detectDestructiveCommand(stripShellData(text));
		if (found?.severity !== "irrecoverable") continue;
		if (found.keeps === undefined) return null;
		if (joins.some(({ op }) => !PLAIN_JOINS.has(op))) return null;
		if (!takesStep(one, first, last) || READ_ANEW.test(text)) return null;
		if (found.keeps === "untracked" && holdsPattern(text)) return null;
		edits.push({
			span: { start: first.span.start, end: first.span.start },
			text: `bash ${asWritten(STEP)} ${text} && `,
		});
	}
	return edits.length === wanted ? applyEdits(command, edits) : null;
}

/**
 * A command's words as the shell runs them: those before a comment,
 * which would otherwise be handed to the step and comment out the
 * command after it.
 */
function said(one: SimpleCommand): readonly Word[] {
	const comment = one.argv.findIndex(({ text }) => text.startsWith("#"));
	return comment < 0 ? one.argv : one.argv.slice(0, comment);
}

/**
 * Whether the step can go before a command whose words run from
 * `first` to `last`: a plain `git` with nothing set for it alone and
 * no heredoc, its redirects all after its last word, which the step
 * is not given, so what it says is never sent where the command's own
 * output goes.
 */
function takesStep(one: SimpleCommand, first: Word, last: Word): boolean {
	if (first.text !== "git") return false;
	if (one.assignments.length > 0 || one.heredoc !== undefined) return false;
	return !one.redirects.some(({ span }) => span.start < last.span.end);
}
