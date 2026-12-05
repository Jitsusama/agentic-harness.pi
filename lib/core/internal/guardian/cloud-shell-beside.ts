/**
 * What the reader in `cloud-shell.ts` finds beside its own reading of
 * a line: how one call is told from another, and where the calls a
 * heredoc's writing shell makes are put among the line's commands.
 */

import type { ShellCommand } from "./cloud-shell.ts";

/**
 * A command as what is judged of it: whether a pipe feeds it, and its
 * words, each marked where it is quoted.
 */
export function said(command: ShellCommand): string {
	const words = command.words.map((w) => [w.text, w.quoted]);
	return JSON.stringify([command.piped, words]);
}

/**
 * Puts each list of `puts` before the command at the place it is
 * kept under, among `commands` from `start` on: one pass over them,
 * however many lists there are. A place past the last command puts
 * its list last.
 */
export function putBefore(
	commands: ShellCommand[],
	start: number,
	puts: ReadonlyMap<number, readonly ShellCommand[]>,
): void {
	const line = commands.splice(start);
	// One at a time: a line may hold more commands than a call takes.
	for (const [i, one] of line.entries()) {
		for (const put of puts.get(start + i) ?? []) commands.push(put);
		commands.push(one);
	}
	for (const put of puts.get(start + line.length) ?? []) commands.push(put);
}
