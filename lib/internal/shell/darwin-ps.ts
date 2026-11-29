/**
 * What a Mac's `ps` says of its processes, since a Mac has no /proc:
 * each process's group, start and command, and with `-E` the same
 * command with its environment after it. What `-E` adds past the
 * command is the environment, `NAME=value` words split on spaces; the
 * marks sought hold no spaces. `ps` shows the environment only of this
 * account's own processes, and those are the only ones a call starts.
 * The host's process table reads it off the thread
 * (host/engine/darwin-process-table.ts); a reap and a carried call's
 * proof read it at once, as Linux's read /proc.
 */

import { execFile, execFileSync } from "node:child_process";

/** How `ps` is run: off the thread for a look, or at once for one process. */
export interface Ps {
	/** What `ps` printed for `args`, or undefined when it failed. */
	read(args: readonly string[]): Promise<string | undefined>;
	/** The same, at once, for one process: an owner's mark is read so. */
	readNow(args: readonly string[]): string | undefined;
}

/** How long one `ps` may take before the look reads nothing. */
const PS_TIMEOUT_MS = 10_000;

/** The most a whole table's environments may print: tens of megabytes on a busy machine. */
const PS_MAX_BYTES = 256 * 1024 * 1024;

/** Milliseconds in a second, as `lstart` reads to the second. */
const MS_PER_SECOND = 1000;

/** The machine's own `ps`, its dates in the C locale's words. */
export const machinePs: Ps = {
	read: (args) =>
		new Promise((resolve) => {
			execFile(
				"ps",
				[...args],
				{
					env: { ...process.env, LC_ALL: "C" },
					maxBuffer: PS_MAX_BYTES,
					timeout: PS_TIMEOUT_MS,
				},
				// No ps, or one that failed: this look reads no process.
				(error, stdout) => resolve(error ? undefined : stdout),
			);
		}),
	readNow: (args) => {
		try {
			return execFileSync("ps", [...args], {
				encoding: "utf8",
				env: { ...process.env, LC_ALL: "C" },
				stdio: ["ignore", "pipe", "ignore"],
				timeout: PS_TIMEOUT_MS,
			});
		} catch {
			// Gone, which ps says by failing, or no ps at all.
			return undefined;
		}
	},
};

/** One process as `ps -o pid=,pgid=,lstart=,command=` prints it. */
export interface PsRow {
	readonly pid: number;
	readonly group: number;
	/** When it started, in seconds since the epoch. */
	readonly started: number;
	readonly command: string;
}

/** `pid`, `pgid`, `lstart` (`Sun Nov  2 06:55:00 2026`) and `command`. */
const ROW =
	/^\s*(\d+)\s+(\d+)\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})\s+(\d{4})\s(.*)$/;

/** Each process `ps -o pid=,pgid=,lstart=,command=` printed, by its pid. */
export function parsePsRows(text: string): Map<number, PsRow> {
	const rows = new Map<number, PsRow>();
	for (const line of text.split("\n")) {
		const row = parsePsRow(line);
		if (row !== undefined) rows.set(row.pid, row);
	}
	return rows;
}

/** One line of `ps -o pid=,pgid=,lstart=,command=`, or undefined for none. */
function parsePsRow(line: string): PsRow | undefined {
	const [, pid, group, month, day, time, year, command] = ROW.exec(line) ?? [];
	if (
		pid === undefined ||
		group === undefined ||
		command === undefined ||
		month === undefined
	)
		return undefined;
	const at = Date.parse(`${month} ${day} ${year} ${time}`);
	if (Number.isNaN(at)) return undefined;
	return {
		pid: Number(pid),
		group: Number(group),
		started: Math.floor(at / MS_PER_SECOND),
		command: command.trimStart(),
	};
}

/** `pid` and `command`, as `ps -E -o pid=,command=` prints them. */
const COMMAND_ROW = /^\s*(\d+)\s(.*)$/;

/** Each process's command, as `ps -o pid=,command=` printed it, with or without `-E`. */
export function parsePsCommands(text: string): Map<number, string> {
	const commands = new Map<number, string>();
	for (const line of text.split("\n")) {
		const [, pid, command] = COMMAND_ROW.exec(line) ?? [];
		if (pid !== undefined && command !== undefined)
			commands.set(Number(pid), command.trimStart());
	}
	return commands;
}

/** A word that starts an environment entry: a name, then `=`. */
const ENTRY = /^[A-Za-z_][A-Za-z0-9_]*=/;

/**
 * The environment `ps -E` printed after a process's command: each
 * `NAME=value`, and a word that starts none joined to the value before.
 * None when what `-E` printed doesn't start with the command, as for
 * another account's process or a pid taken again between the two looks.
 */
export function environOf(
	withEnvironment: string,
	command: string,
): Record<string, string> | undefined {
	if (!withEnvironment.startsWith(command)) return undefined;
	const entries: Record<string, string> = {};
	let last: string | undefined;
	for (const word of withEnvironment.slice(command.length).split(" ")) {
		if (word === "") continue;
		if (ENTRY.test(word)) {
			const at = word.indexOf("=");
			last = word.slice(0, at);
			entries[last] = word.slice(at + 1);
		} else if (last !== undefined) {
			entries[last] = `${entries[last]} ${word}`;
		}
	}
	return entries;
}

/** The arguments that list every process's group, start and command. */
export const ROWS_ARGS = ["-axww", "-o", "pid=,pgid=,lstart=,command="];

/** The arguments that list every process's command with its environment after it. */
export const ENVIRONMENTS_ARGS = ["-axwwE", "-o", "pid=,command="];

/** Each process's environment, joined from what the two looks printed. */
export function environmentsIn(
	rows: ReadonlyMap<number, PsRow>,
	printed: ReadonlyMap<number, string>,
): Map<number, Record<string, string>> {
	const environments = new Map<number, Record<string, string>>();
	for (const [pid, withEnvironment] of printed) {
		const command = rows.get(pid)?.command;
		if (command === undefined) continue;
		const environment = environOf(withEnvironment, command);
		if (environment !== undefined) environments.set(pid, environment);
	}
	return environments;
}

/**
 * Every process's environment `ps` shows, read at once, or undefined
 * when `ps` can't be run.
 */
export function environmentsNow(
	ps: Ps = machinePs,
): Map<number, Record<string, string>> | undefined {
	const rows = ps.readNow(ROWS_ARGS);
	const printed = ps.readNow(ENVIRONMENTS_ARGS);
	if (rows === undefined || printed === undefined) return undefined;
	return environmentsIn(parsePsRows(rows), parsePsCommands(printed));
}

/**
 * One process's environment, read at once, or undefined when it is
 * gone, another account's, or `ps` can't be run.
 */
export function environmentNow(
	pid: number,
	ps: Ps = machinePs,
): Record<string, string> | undefined {
	const only = ["-p", `${pid}`];
	const rows = ps.readNow([
		"-ww",
		"-o",
		"pid=,pgid=,lstart=,command=",
		...only,
	]);
	const printed = ps.readNow(["-wwE", "-o", "pid=,command=", ...only]);
	if (rows === undefined || printed === undefined) return undefined;
	return environmentsIn(parsePsRows(rows), parsePsCommands(printed)).get(pid);
}
