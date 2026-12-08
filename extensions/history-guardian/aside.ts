/**
 * Putting a set-aside step before a git command that throws work away.
 *
 * A hard reset, a checkout of every path, a forced branch delete and
 * a forced clean were refused every time, which held work the person
 * asked for and handed it back to them to run by hand. They run now,
 * each behind a step (`aside.sh`) that keeps what it would lose, under
 * a ref or moved aside, and says the command that brings it back.
 *
 * A restore, a checkout of paths or a forced one, a forced switch and
 * a reset that merges throw away uncommitted work too, in the files
 * they name, and were never refused. The same step goes before each
 * where it can, and where it can't they run as written, as they did:
 * nothing is refused that ran before.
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

import { existsSync } from "node:fs";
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
import { discardsWork, movedTo } from "../../lib/mesh/rewrite.ts";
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

/** What moves the shell to another folder for the commands after it. */
const MOVES = new Set(["cd", "pushd", "popd"]);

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

/** A line with the step before each command that can take it. */
export interface SetAside {
	/** The line as it runs. */
	readonly call: string;
	/**
	 * How many of its commands throw away uncommitted work and run as
	 * written, with no copy kept, being written where no step can go.
	 */
	readonly asWritten: number;
}

/** `path` as one shell word, read as it is whatever it holds. */
const asWritten = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`;

/**
 * `command` with the step before each of its commands that `matches`
 * says can be set aside for, or nothing where any of them is written
 * where the step can't go. `command` is the line with its force pushes
 * already leased, since a lease changes no other command.
 *
 * The step also goes before each command that throws away uncommitted
 * work without being one of `matches`, read in `cwd` and then where
 * a plain `cd` on the line moves to; one written where the step can't
 * go is left as it is, and counted.
 * Nothing is answered where no step was put anywhere.
 */
export function setAside(
	command: string,
	matches: readonly DestructiveMatch[],
	cwd?: string,
): SetAside | null {
	const wanted = matches.filter((match) => match.keeps !== undefined).length;
	const line = tokenize(command);
	if (!line.supported) return null;
	const edits: Edit[] = [];
	let kept = 0;
	let unkept = 0;
	let dir = cwd;
	let mayNotHaveMoved = false;
	let before = 0;
	for (const one of line.commands) {
		const joins = line.connectors.filter(
			({ span }) => span.start >= before && span.end <= one.span.start,
		);
		before = one.span.end;
		// A move after an and ran only where what came before it ended
		// well, so past that run of ands the folder is not known.
		if (mayNotHaveMoved && joins.some(({ op }) => op !== "&&")) {
			dir = undefined;
			mayNotHaveMoved = false;
		}
		const words = said(one);
		const [first] = words;
		const last = words.at(-1);
		if (first === undefined || last === undefined) continue;
		if (MOVES.has(first.text)) {
			const next = line.connectors.find(
				({ span }) => span.start >= one.span.end,
			);
			dir = movedBy(words, next ? [...joins, next] : joins, dir);
			mayNotHaveMoved = joins.some(({ op }) => op === "&&");
		}
		const text = line.source.slice(first.span.start, last.span.end);
		const found = detectDestructiveCommand(stripShellData(text));
		const must = found?.severity === "irrecoverable";
		if (must && found.keeps === undefined) return null;
		if (!must && !discards(words, dir)) continue;
		const fits =
			joins.every(({ op }) => PLAIN_JOINS.has(op)) &&
			takesStep(one, first, last) &&
			!READ_ANEW.test(text) &&
			!(cleans(found, words) && holdsPattern(text));
		if (!fits) {
			if (must) return null;
			unkept += 1;
			continue;
		}
		if (must) kept += 1;
		edits.push({
			span: { start: first.span.start, end: first.span.start },
			text: `bash ${asWritten(STEP)} ${text} && `,
		});
	}
	if (kept !== wanted || edits.length === 0) return null;
	return { call: applyEdits(command, edits), asWritten: unkept };
}

/** Whether a command is a clean, forced or not: the step moves files for either. */
function cleans(
	found: DestructiveMatch | null,
	words: readonly Word[],
): boolean {
	return found?.keeps === "untracked" || words[1]?.text === "clean";
}

/**
 * The folder the line is in after a command that moves it, or unknown.
 * Known only for a `cd` to one plain path that is a folder now, run
 * where the shell itself moves: joined on both sides by what runs one
 * command after another, since in a pipeline or the background it
 * moves a shell of its own. A path in quotes is unknown too, since a
 * word is read here with its quotes on it: a `~` inside them would
 * be read as home though the shell leaves it as written.
 */
function movedBy(
	words: readonly Word[],
	joins: readonly { readonly op: string }[],
	dir: string | undefined,
): string | undefined {
	const [program, ...args] = words;
	if (program?.text !== "cd") return undefined;
	if (!joins.every(({ op }) => PLAIN_JOINS.has(op))) return undefined;
	const to = movedTo(
		dir,
		args.map(({ text }) => text),
	);
	return to !== undefined && existsSync(to) ? to : undefined;
}

/**
 * Whether a command's words are a plain `git` and a verb that throws
 * away uncommitted work. One given an option of git's own before its
 * verb is not read: the step reads the verb in the same place.
 */
function discards(words: readonly Word[], dir: string | undefined): boolean {
	const [program, verb, ...args] = words.map(({ text }) => text);
	if (program !== "git" || verb === undefined) return false;
	return discardsWork(verb, args, dir);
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
