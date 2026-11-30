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
 *
 * Apple's own programs, /bin/bash and /bin/sleep among them, show no
 * environment to `-E`, so a call's shell can't be told by the mark its
 * environment carries. Its command line carries it instead, as a
 * comment its stub ends with (`callComment`), and a call's shell is
 * proved by that line alone: read for its pid only, printed once, its
 * last two words the comment's, started no earlier than the call. A
 * value holding a newline may print what reads as another pid's line,
 * so a pid printed on more than one line is read as unknown, and an
 * environment naming a variable twice is read as none.
 *
 * `ps` runs with `TZ=UTC0`, and its `lstart` is read as UTC, so a
 * change of the system's zone under a running host never moves a start:
 * node keeps the zone it read as it started. That BSD `ps` formats
 * `lstart` through localtime(3), which reads `TZ`, is held from its
 * source, not yet seen on a Mac.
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

/** The highest process group the system's own processes hold: the kernel's 0, launchd's 1. */
const LAST_SYSTEM_GROUP = 1;

/** How `ps` is run: its dates in the C locale's words, and in UTC. */
const PS_ENV = { LC_ALL: "C", TZ: "UTC0" };

/**
 * `program` run as `ps`: what it printed, or undefined when it failed,
 * ran past {@link PS_TIMEOUT_MS} or printed more than {@link PS_MAX_BYTES}.
 */
export function programPs(program: string): Ps {
	return {
		read: (args) =>
			new Promise((resolve) => {
				execFile(
					program,
					[...args],
					{
						env: { ...process.env, ...PS_ENV },
						maxBuffer: PS_MAX_BYTES,
						timeout: PS_TIMEOUT_MS,
					},
					// No ps, or one that failed: this look reads no process.
					(error, stdout) => resolve(error ? undefined : stdout),
				);
			}),
		readNow: (args) => {
			try {
				return execFileSync(program, [...args], {
					encoding: "utf8",
					env: { ...process.env, ...PS_ENV },
					maxBuffer: PS_MAX_BYTES,
					stdio: ["ignore", "pipe", "ignore"],
					timeout: PS_TIMEOUT_MS,
				});
			} catch {
				// Gone, which ps says by failing, or no ps at all.
				return undefined;
			}
		},
	};
}

/** The machine's own `ps`. */
export const machinePs: Ps = programPs("ps");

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

/**
 * Each process `ps -o pid=,pgid=,lstart=,command=` printed, by its pid,
 * but one printed on more than one line, which a value's newline may
 * have forged: what it is is unknown.
 */
export function parsePsRows(text: string): Map<number, PsRow> {
	const rows = new Map<number, PsRow>();
	const doubled = new Set<number>();
	for (const line of text.split("\n")) {
		const row = parsePsRow(line);
		if (row === undefined) continue;
		if (rows.has(row.pid)) doubled.add(row.pid);
		rows.set(row.pid, row);
	}
	for (const pid of doubled) rows.delete(pid);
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
	const at = Date.parse(`${month} ${day} ${year} ${time} UTC`);
	if (Number.isNaN(at)) return undefined;
	// Group 0 or 1 is the kernel's or launchd's, never a call's, and a
	// kill of either's group would reach far past what a reap ends.
	if (Number(group) <= LAST_SYSTEM_GROUP) return undefined;
	return {
		pid: Number(pid),
		group: Number(group),
		started: Math.floor(at / MS_PER_SECOND),
		command: command.trimStart(),
	};
}

/** `pid` and `command`, as `ps -E -o pid=,command=` prints them. */
const COMMAND_ROW = /^\s*(\d+)\s(.*)$/;

/**
 * Each process's command, as `ps -o pid=,command=` printed it, with or
 * without `-E`, but one printed on more than one line, as
 * {@link parsePsRows} leaves it out.
 */
export function parsePsCommands(text: string): Map<number, string> {
	const commands = new Map<number, string>();
	const doubled = new Set<number>();
	for (const line of text.split("\n")) {
		const [, pid, command] = COMMAND_ROW.exec(line) ?? [];
		if (pid === undefined || command === undefined) continue;
		if (commands.has(Number(pid))) doubled.add(Number(pid));
		commands.set(Number(pid), command.trimStart());
	}
	for (const pid of doubled) commands.delete(pid);
	return commands;
}

/** A word that starts an environment entry: a name, then `=`. */
const ENTRY = /^[A-Za-z_][A-Za-z0-9_]*=/;

/**
 * The environment `ps -E` printed after a process's command: each
 * `NAME=value`, and a word that starts none joined to the value before.
 * None when what `-E` printed doesn't start with the command, as for
 * another account's process or a pid taken again between the two looks,
 * nor when it names a variable twice: a value holding ` NAME=` text
 * reads as an entry, so which is the process's own is unknown.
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
			if (Object.hasOwn(entries, last)) return undefined;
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

/** The word a call's shell's command line ends with, after a `#`. */
function callWord(mark: string): string {
	return `pi-call-${mark}`;
}

/** A mark a command line can carry as one word: a UUID's characters. */
const MARK = /^[A-Za-z0-9-]+$/;

/**
 * The comment a call's stub ends with on a Mac, so `ps` shows its mark
 * on its shell's command line, or nothing for a mark no word can hold.
 */
export function callComment(mark: string): string | undefined {
	return MARK.test(mark) ? `# ${callWord(mark)}` : undefined;
}

/**
 * Whether a command line, as `ps` prints it, is the shell of the call
 * `mark` names: its last two words are exactly {@link callComment}'s,
 * never the mark elsewhere in it.
 */
export function namesCall(command: string, mark: string): boolean {
	const words = command.split(" ");
	return words.at(-2) === "#" && words.at(-1) === callWord(mark);
}

/**
 * The mark of the call whose shell a command line is, read from the
 * {@link callComment} it ends with, as a subshell it forked shows too;
 * none where it ends with no such comment.
 */
export function callNamed(command: string): string | undefined {
	const words = command.split(" ");
	const last = words.at(-1) ?? "";
	if (words.at(-2) !== "#" || !last.startsWith(callWord(""))) return;
	const mark = last.slice(callWord("").length);
	return MARK.test(mark) ? mark : undefined;
}

/**
 * The one line `ps` prints for `pid`, read at once: undefined when `ps`
 * failed, printed none, or printed it on more than one line.
 */
export function rowNow(pid: number, ps: Ps = machinePs): PsRow | undefined {
	const text = ps.readNow([
		"-ww",
		"-o",
		"pid=,pgid=,lstart=,command=",
		"-p",
		`${pid}`,
	]);
	return text === undefined ? undefined : parsePsRows(text).get(pid);
}

/**
 * Whether `ps` proves `pid` the shell of the call `mark` names, read
 * for that pid alone, so no other process's line can stand in: its
 * group where its one line ends with the call's comment and it started
 * no earlier than the call's second (`since`, in milliseconds), false
 * where its line is another's, and undefined where `ps` can't say, as
 * when it failed, timed out or printed the pid twice.
 */
export function callShellNow(
	pid: number,
	mark: string,
	since: number | undefined,
	ps: Ps = machinePs,
): number | false | undefined {
	const row = rowNow(pid, ps);
	if (row === undefined) return undefined;
	if (!namesCall(row.command, mark)) return false;
	if (since !== undefined && row.started < Math.floor(since / MS_PER_SECOND))
		return false;
	return row.group;
}

/**
 * The shells `ps` shows of the call `mark` names, each with its group,
 * found on the whole table and proved alone (`callShellNow`), or
 * undefined when the table can't be read.
 */
export function callShellsNow(
	mark: string,
	ps: Ps = machinePs,
): { readonly pid: number; readonly group: number }[] | undefined {
	const text = ps.readNow(ROWS_ARGS);
	if (text === undefined) return undefined;
	const shells: { pid: number; group: number }[] = [];
	for (const row of parsePsRows(text).values()) {
		if (!namesCall(row.command, mark)) continue;
		const group = callShellNow(row.pid, mark, undefined, ps);
		if (typeof group === "number") shells.push({ pid: row.pid, group });
	}
	return shells;
}
