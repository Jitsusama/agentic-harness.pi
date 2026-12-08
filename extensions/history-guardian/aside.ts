/**
 * Putting a set-aside step before a git command that throws work away.
 *
 * A hard reset, a checkout of every path and a forced branch delete
 * were refused every time, which held work the person asked for and
 * handed it back to them to run by hand. They run now, each behind a
 * step (`aside.sh`) that keeps what it would lose under a ref and says
 * the command that brings it back.
 *
 * The step goes before the command as a command of its own, joined by
 * `&&`, and the command is left exactly as written after it, so
 * whatever reads the line later reads the same git command. That holds
 * only where the command is a plain step of a chain: first on the
 * line, or after `;`, `&&` or a newline. After `||` or a pipe the join
 * would change which commands run, and inside a substitution, a group
 * or a loop there is no place for it, so none is given and the command
 * stays refused.
 */

import { fileURLToPath } from "node:url";
import {
	applyEdits,
	type CommandLine,
	type Edit,
	type SimpleCommand,
	tokenize,
} from "../../lib/command/index.ts";
import {
	type DestructiveMatch,
	detectDestructiveCommand,
} from "../../lib/core/internal/guardian/history-gate.ts";
import { quote, stripShellData } from "../../lib/shell/index.ts";

/** The step itself, a script beside this file. */
const STEP = fileURLToPath(new URL("./aside.sh", import.meta.url));

/** What may join a command to the one before it and still take the step. */
const PLAIN_JOINS = new Set([";", "&&", "\n"]);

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
	for (const one of line.commands) {
		const words = stepWords(line, one);
		if (words === undefined) continue;
		edits.push({
			span: { start: words.start, end: words.start },
			text: `bash ${quote(STEP)} ${words.text} && `,
		});
	}
	return edits.length === wanted ? applyEdits(command, edits) : null;
}

/**
 * The words of a command the step can go before, and where they start:
 * a plain `git` with nothing set for it alone and no heredoc, its
 * redirects all after its last word, which the step is not given, so
 * what it says is never sent where the command's own output goes.
 */
function stepWords(
	line: CommandLine,
	one: SimpleCommand,
): { readonly start: number; readonly text: string } | undefined {
	const [first] = one.argv;
	const last = one.argv.at(-1);
	if (first === undefined || last === undefined) return undefined;
	if (first.text !== "git" || first.quoting !== "none") return undefined;
	if (one.assignments.length > 0 || one.heredoc !== undefined) return undefined;
	if (one.redirects.some((redirect) => redirect.span.start < last.span.end)) {
		return undefined;
	}
	const text = line.source.slice(first.span.start, last.span.end);
	if (detectDestructiveCommand(stripShellData(text))?.keeps === undefined) {
		return undefined;
	}
	const before = line.connectors
		.filter((connector) => connector.span.end <= first.span.start)
		.at(-1);
	if (before !== undefined && !PLAIN_JOINS.has(before.op)) return undefined;
	return { start: first.span.start, text };
}
