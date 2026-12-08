/**
 * What is kept of the script files a command runs as they are read
 * into the production cloud gate's judgement: the words a sourced
 * file has, the paths shown as left unread, how a text is read
 * into the runs it names and filled with words, whether a file's
 * text is a shell's, and what two judgements found, joined.
 */

import { MOST_CALL_CHARS } from "./cloud-script-programs.ts";
import { type ScriptRun, SHELLS } from "./cloud-script-steps.ts";
import { programName } from "./cloud-shell.ts";
import type { ProductionFindings } from "./production-cloud-gate.ts";

/** What the gate found, with the script files read in finding it. */
export interface ScriptedFindings extends ProductionFindings {
	/** Each script file read, by the path that named it. */
	readonly scripts: readonly string[];
	/** Script files named and left unread, past a limit. */
	readonly unread: readonly string[];
	/** The script files a grave change was found in. */
	readonly graveIn: readonly string[];
}

/** What either judgement found: the first's, and what the second adds. */
export function joined(
	first: ScriptedFindings | null,
	second: ScriptedFindings | null,
): ScriptedFindings | null {
	if (first === null || second === null) return first ?? second;
	const both = (pick: (one: ScriptedFindings) => readonly string[]) => [
		...new Set([...pick(first), ...pick(second)]),
	];
	return {
		command: first.command,
		projects: both((one) => one.projects),
		pointed: both((one) => one.pointed),
		writes: both((one) => one.writes),
		grave: both((one) => one.grave),
		scripts: both((one) => one.scripts),
		unread: both((one) => one.unread),
		graveIn: both((one) => one.graveIn),
	};
}

/**
 * What is said of `command` where nothing was found in it or in
 * the files read with it, and `scripts` names files left unread:
 * nothing found to do, and the files, so that whoever is shown it
 * knows what went unjudged. Nothing where each file was read.
 */
export function unreadAlone(
	command: string,
	scripts: Pick<ScriptsRead, "paths" | "unread">,
): ScriptedFindings | null {
	if (scripts.unread.length === 0) return null;
	return {
		command,
		projects: [],
		pointed: [],
		writes: [],
		grave: [],
		scripts: scripts.paths,
		unread: scripts.unread,
		graveIn: [],
	};
}

/**
 * The runs a text names from a folder, the text read once for all;
 * as `by` runs them where it is given, a sourced one with its words.
 * A text only a `guess` runs is read and placed from a sum of its own.
 */
export type RunsOf = (
	text: string,
	folder: string,
	by?: ScriptRun,
	guess?: boolean,
) => ScriptRun[];

/** Whether a text runs no file, whatever folder it is read in. */
export type RunsNone = (text: string) => boolean;

/**
 * A text as words make it, filled once for the same words, one only
 * a `guess` runs from a sum of its own.
 */
export type Fills = (
	text: string,
	words: readonly string[],
	guess?: boolean,
) => string | undefined;

/** How many unread paths are kept to show: a list this long may be cut. */
export const MOST_UNREAD = 8;

/** Keeps `path` among the unread to show, as far as they are shown. */
export function leftUnread(unread: string[], path: string): void {
	if (unread.length < MOST_UNREAD && !unread.includes(path)) unread.push(path);
}

/**
 * `run` as `by` runs it: a file sourced with no words of its own has
 * the words of the script that sources it.
 */
export function sourcedBy<Run extends { by?: string; args: readonly string[] }>(
	by: Run,
	run: Run,
): Run {
	return run.by === "source" && run.args.length === 0
		? { ...run, args: by.args }
		: run;
}

/** The paths `names` keeps for the file at `path`, kept from here on. */
export function namedBy(
	names: Map<string, Set<string>>,
	path: string,
): Set<string> {
	const kept = names.get(path) ?? new Set<string>();
	names.set(path, kept);
	return kept;
}

/** The program a script run by nix-shell says reads it: `-i bash`. */
const NIX_SHELL_READS = /^#!\s*nix-shell\s[^\n]*?-i\s+(\S+)/m;

/**
 * Whether a script's text is a shell's: by what it is handed to, or for a file
 * run by its path by its first line, where none is a shell's too, as the
 * kernel hands such a file to `sh`. A first line that runs `env` names its
 * program past env's flags and each `NAME=value`, and one that runs
 * `nix-shell` names it on a line of nix-shell's own.
 */
export function readsAsShell(run: ScriptRun, text: string): boolean {
	if (run.kind !== "named") return run.kind === "shell";
	const line = /^#!\s*(.*)/.exec(text);
	if (line === null) return true;
	const words = (line[1] ?? "").split(/\s+/).filter((word) => word !== "");
	const first = programName(words[0] ?? "");
	const program =
		first === "env"
			? programName(
					words
						.slice(1)
						.find(
							(word) => !word.startsWith("-") && !/^[A-Za-z_]\w*=/.test(word),
						) ?? "",
				)
			: first;
	if (program !== "nix-shell") return SHELLS.has(program);
	// Its own lines say which program reads the rest: `-i bash`.
	const reads = NIX_SHELL_READS.exec(text.slice(0, MOST_CALL_CHARS));
	return SHELLS.has(programName(reads?.[1] ?? ""));
}

/** A script's text, with the run that had it read. */
export interface ScriptText {
	readonly run: ScriptRun;
	readonly text: string;
}

/** The files a command runs, each read once as it stands. */
export interface ScriptsStanding {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Shell text read within the budget, each file's whole by its path, with a run of it. */
	readonly shell: Map<string, ScriptText>;
	/** Another program's text, and a shell's past the budget, so read. */
	readonly programs: Map<string, ScriptText>;
	/** Each path looked for, with the text it held where it held one. */
	readonly texts: Map<string, string | undefined>;
	/** The paths each shell file names, by its own. */
	readonly names: Map<string, Set<string>>;
	/** Paths main's reading named and didn't look for, past a limit. */
	readonly unread: string[];
	/** Each time main read a path as a shell's, in order: by its reading as bash, or not. */
	readonly reads: [string, boolean][];
}

/** A file's text sorted by how it can be read. */
export interface ScriptsRead {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Paths named and not read, past a limit. */
	readonly unread: string[];
	/** Shell text as a run's words make it, with what ran it. */
	readonly shell: ScriptText[];
	/** Another program's text, with what ran it. */
	readonly programs: ScriptText[];
	/** Each shell file as it stands, by its path, with a run of it. */
	readonly stands: Map<string, ScriptText>;
	/** Shell files some run of which wasn't read with its words. */
	readonly unfilled: Set<string>;
}
