/**
 * The script files a shell command runs, read into the production
 * cloud gate's judgement.
 *
 * `bash deploy.sh` has no word that reaches the cloud, so a delete in
 * the file ran unjudged: the gate stopped a slip typed at a prompt and
 * not the same slip saved first. This reads the files a command runs:
 *
 * - a shell's script (`bash FILE`, `sh -eu FILE`, `source FILE`,
 *   `. FILE`) and a file run by its path (`./FILE`, `dir/FILE`) whose
 *   first line names a shell, or none, are read as shell text, and the
 *   scripts they run in turn;
 * - any other program's (`python3 FILE`, `node FILE`, a path whose
 *   first line names one) can't be read as calls, so one whose text
 *   names a cloud program counts as a change, and as a grave one where
 *   the words that follow the program's name, read as a call, are what
 *   the gate calls grave.
 *
 * Each file is judged as a text of its own, so a quote or heredoc one
 * leaves open swallows nothing of the next; a project named in any of
 * them holds for them all. A shell script is read with the words it was
 * run with in place of `"$@"` and `$1` to `$9`, so a wrapper that hands
 * its words to a cloud program is judged by the call it makes. What a
 * file holds is fetched by the caller, so this stays pure. It is a
 * reader for a slip, not a boundary. It does not see: a path that holds
 * a variable or a substitution; a folder changed to by more than a
 * plain `cd DIR`; a script's words past a `shift` or inside a function,
 * which has its own; a program found by name on `PATH`, or run through
 * a runner of its language (`uv run`, `npx`); a script fed on standard
 * input or to a runner (`xargs bash FILE`, `ssh host bash FILE`); a
 * file the command fetches or writes and then runs, which is judged as
 * it stood before; a script first met past {@link DEEPEST} deep or
 * {@link MOST_SCRIPTS} files, and what a file read again past that
 * depth runs; a program that keeps a grave word apart from its
 * cloud program's name; and one that reaches the cloud through a client
 * library rather than a cloud program.
 */

import { posix } from "node:path";
import { MOST_CALL_CHARS, programFindings } from "./cloud-script-programs.ts";
import { leftUnread, sourcedBy } from "./cloud-script-runs.ts";
import { handed } from "./cloud-script-words.ts";
import {
	programName,
	type ReadBudget,
	type ShellWord,
	shellReadings,
	spend,
	withinBudget,
} from "./cloud-shell.ts";
import {
	type CloudJudgement,
	judgeProductionCloud,
	namedProjects,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

/** A script file a command runs, and how its text can be read. */
export interface ScriptRun {
	/** The path as the command wrote it, under the folder it ran in. */
	readonly path: string;
	/**
	 * `shell` for a shell's script; `program` for another program's;
	 * `named` for a file run by its path, whose first line says which.
	 */
	readonly kind: "shell" | "program" | "named";
	/** The program it is handed to, where the command names one. */
	readonly by?: string;
	/** The folder it runs in, which its own relative paths are under. */
	readonly folder: string;
	/** The words it is run with, after its path, their quotes gone. */
	readonly args: readonly string[];
}

/** What the gate found, with the script files read in finding it. */
export interface ScriptedFindings extends ProductionFindings {
	/** Each script file read, by the path that named it. */
	readonly scripts: readonly string[];
	/** Script files named and left unread, past a limit. */
	readonly unread: readonly string[];
	/** The script files a grave change was found in. */
	readonly graveIn: readonly string[];
}

/** Fetches a script's text by its path, or nothing where it can't. */
export type ReadScript = (path: string) => string | undefined;

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "ash", "mksh"]);

/** Programs that run the file they are given, which this can't read. */
const PROGRAMS = /^(python[0-9.]*|node|nodejs|deno|bun|tsx|ruby|perl)$/;

const NONE: ReadonlySet<string> = new Set();

/** Words of the shell's own that stand before the command they run. */
const KEYWORDS = new Set([
	"if",
	"then",
	"elif",
	"else",
	"do",
	"while",
	"until",
	"!",
	"{",
]);

/**
 * Words a command starts with that run the rest of it, each with its
 * flags that hold the next word, as `sudo -u NAME`. A flag or a
 * number is passed without being named here.
 */
const WRAPPERS = new Map<string, ReadonlySet<string>>([
	["sudo", new Set(["-u", "-g", "-h", "-p", "-D", "-R", "-U", "--user"])],
	["doas", new Set(["-u"])],
	["env", new Set(["-u", "-C", "--unset", "--chdir"])],
	["timeout", new Set(["-s", "--signal"])],
	["stdbuf", new Set(["-i", "-o", "-e"])],
	["time", NONE],
	["nice", NONE],
	["ionice", NONE],
	["nohup", NONE],
	["exec", NONE],
	["command", NONE],
	["setsid", NONE],
]);

/** Flags that hold the next word, by the program they are given to. */
const HOLDS_NEXT: Record<string, ReadonlySet<string>> = {
	shell: new Set(["--rcfile", "--init-file"]),
	python: new Set(["-W", "-X", "-Q"]),
	node: new Set([
		"-r",
		"--require",
		"--import",
		"--loader",
		"--experimental-loader",
		"-C",
		"--conditions",
		"--env-file",
		"--env-file-if-exists",
		"--config",
		"--import-map",
		"--tsconfig",
		"--cwd",
	]),
	other: new Set(["-I", "-r", "-C"]),
};

/**
 * A shell's flags written as one word: each `o` or `O` among them
 * holds a word after, as in `-o pipefail`, `-euo pipefail` and
 * `-eou pipefail`.
 */
const SHELL_FLAGS = /^[-+][A-Za-z]+$/;

/**
 * Flags that have a program run its words or its input, or check a
 * file and run nothing, not run a file.
 */
const NO_FILE: Record<string, RegExp> = {
	shell: /^-[a-zA-Z]*[csn][a-zA-Z]*$/,
	python: /^(-c|-m|-)$/,
	node: /^(-e|--eval|-p|--print|-c|--check|-)$/,
	other: /^(-e|-E|-c|-)$/,
};

/** A word before the file that names what a program is to do with it. */
const SUBCOMMAND: Record<string, RegExp> = {
	deno: /^run$/,
	bun: /^run$/,
	tsx: /^watch$/,
};

/** How deep scripts that run scripts are fetched and followed. */
const DEEPEST = 4;

/** How many script files one command is read through. */
const MOST_SCRIPTS = 16;

/** How many paths one command looks for, each name in every place. */
const MOST_TRIED = 1024;

/** How many readings with words one command makes of the files it found. */
const MOST_READ = 1024;

/** How many more past {@link DEEPEST}, where a reading is followed no further. */
const MOST_READ_AGAIN = 4096;

/** How many folders a command's `cd`s may have left it in. */
const MOST_PLACES = 8;

/**
 * How much reading one command's script files are given, since their
 * text is a stranger's as the command's own words are not.
 */
const MOST_READING = 16_000_000;

/** The program a script run by nix-shell says reads it: `-i bash`. */
const NIX_SHELL_READS = /^#!\s*nix-shell\s[^\n]*?-i\s+(\S+)/m;

/**
 * The script files `command` runs, in the order found, each once for
 * its words and its folder in each reading of the command. A relative
 * path after a plain `cd DIR` is looked for under `DIR` from every
 * folder the command may stand in, and in each of those as well,
 * since a `cd` in brackets holds only inside them and this doesn't
 * read where they close. Any other `cd` leaves them as they were.
 */
export function scriptsRun(
	command: string,
	folder = "",
	budget?: ReadBudget,
): ScriptRun[] {
	const found = new Map<string, ScriptRun>();
	for (const reading of shellReadings(command, budget)) {
		let places: readonly string[] = [folder];
		for (const one of reading) {
			const words = one.words;
			const first = words[startsAt(words)]?.text ?? "";
			if (first === "cd" || first === "pushd") {
				const to = words[startsAt(words) + 1]?.text;
				if (to !== undefined && !/[$`*?]|^-/.test(to))
					places = reached(places, to, folder);
				continue;
			}
			for (const run of scriptOf(words)) {
				for (const place of places) {
					const path = under(place, run.path);
					const placed = { ...run, path, folder: place };
					found.set(`${place}\0${runKey(placed)}`, placed);
				}
			}
		}
	}
	return [...found.values()];
}

/**
 * The folders a command may stand in after `cd to` from any of
 * `places`, as far as {@link MOST_PLACES}. Three are always among
 * them: the first, where every `cd` so far held; `to` straight under
 * where the command started, where each earlier one was undone, as a
 * bracket or a `popd` undoes it; and where it started.
 */
function reached(
	places: readonly string[],
	to: string,
	start: string,
): readonly string[] {
	const [held = start, ...others] = places;
	const lands = (place: string) => tidied(under(place, to));
	const all = [
		...new Set([lands(held), lands(start), ...others.map(lands), ...places]),
	];
	if (all.length <= MOST_PLACES) return all;
	const newest = all.slice(0, MOST_PLACES - 1);
	return newest.includes(start)
		? all.slice(0, MOST_PLACES)
		: [...newest, start];
}

/** What tells two runs apart: how each is read, its path and its words. */
function runKey(run: ScriptRun): string {
	return [run.kind, run.by === "source", run.path, ...run.args].join("\0");
}

/**
 * `path` as it is found from `folder`, where it isn't found from the
 * root or the home folder. A leading `$PWD` is `folder` itself.
 */
function under(folder: string, path: string): string {
	if (folder === "" || /^([/~]|\$HOME\b|\$\{HOME\})/.test(path)) return path;
	const rest = path
		.replace(/^(\$PWD\b|\$\{PWD\})\/?/, "")
		.replace(/^(\.\/)+/, "");
	return tidied(`${folder}/${rest}`);
}

/** `path` with its `.` and `..` steps taken, as `cd` takes them. */
function tidied(path: string): string {
	const tidy = posix.normalize(path).replace(/(?<=.)\/+$/, "");
	// `~` is no folder's name: steps that climb past it are left be.
	const home = /^~[^/]*/.exec(path)?.[0];
	if (home !== undefined && !tidy.startsWith(home)) return path;
	return tidy === "." ? "" : tidy;
}

/** The script one simple command runs, where it runs one. */
function scriptOf(words: readonly ShellWord[]): Omit<ScriptRun, "folder">[] {
	const at = startsAt(words);
	const first = words[at];
	if (first === undefined) return [];
	const name = programName(first.text);
	const rest = words.slice(at + 1).map((word) => word.text);
	if (first.text === "." || first.text === "source") {
		const [path, ...args] = rest;
		return path ? [{ path, kind: "shell", by: "source", args }] : [];
	}
	const family = familyOf(name);
	if (family !== undefined) {
		const at = fileGiven(rest, family, SUBCOMMAND[name]);
		const path = rest[at ?? rest.length];
		if (path === undefined) return [];
		const kind = family === "shell" ? "shell" : "program";
		return [{ path, kind, by: name, args: rest.slice((at ?? 0) + 1) }];
	}
	// A file run by its own path; a bare name is looked up on PATH,
	// which this doesn't follow.
	if (first.text.includes("/"))
		return [{ path: first.text, kind: "named", args: rest }];
	return [];
}

/** Which program's flags a name's are read as, where it runs a file. */
function familyOf(name: string): string | undefined {
	if (SHELLS.has(name)) return "shell";
	if (/^python/.test(name)) return "python";
	if (/^(node|nodejs|deno|bun|tsx)$/.test(name)) return "node";
	return PROGRAMS.test(name) ? "other" : undefined;
}

/**
 * Where a command's own program stands: past the shell's keywords,
 * each `NAME=value`, and a wrapper with its flags, its numbers and its
 * own `NAME=value`, as in `sudo -E env TZ=UTC timeout 30 ./deploy.sh`
 * and `then bash deploy.sh`, and past the name a function is given
 * where its body stands on the same line.
 */
function startsAt(words: readonly ShellWord[]): number {
	let at = 0;
	for (;;) {
		const text = words[at]?.text ?? "";
		if (text === "function") at += 2;
		else if (KEYWORDS.has(text)) at += 1;
		else break;
	}
	let holds: ReadonlySet<string> | undefined;
	while (at < words.length) {
		const text = words[at]?.text ?? "";
		const wrapper = WRAPPERS.get(programName(text));
		if (/^[A-Za-z_]\w*=/.test(text)) at += 1;
		else if (wrapper !== undefined) {
			holds = wrapper;
			at += 1;
		} else if (holds === undefined) break;
		else if (holds.has(text)) at += 2;
		else if (/^(-.*|\d+(\.\d+)?[smhd]?)$/.test(text)) at += 1;
		else break;
	}
	return at;
}

/**
 * Where among `words` the file a program is given to run stands, or
 * nothing where it runs none.
 */
function fileGiven(
	words: readonly string[],
	family: string,
	subcommand?: RegExp,
): number | undefined {
	const holds = HOLDS_NEXT[family] ?? NONE;
	const none = NO_FILE[family] ?? NO_FILE.other;
	let named = subcommand === undefined;
	for (let at = 0; at < words.length; at += 1) {
		const text = words[at] ?? "";
		if (none?.test(text)) return undefined;
		if (text === "--") return at + 1;
		if (holds.has(text)) at += 1;
		else if (family === "shell" && SHELL_FLAGS.test(text))
			at += text.match(/[oO]/g)?.length ?? 0;
		else if (text.startsWith("-") || text.startsWith("+")) continue;
		else if (!named && subcommand?.test(text)) named = true;
		else return at;
	}
	return undefined;
}

/** A script's text, with the run that had it read. */
interface ScriptText {
	readonly run: ScriptRun;
	readonly text: string;
}

/** The runs a text names from a folder, read once for both. */
type RunsOf = (text: string, folder: string) => ScriptRun[];

/** The files a command runs, each read once as it stands. */
interface ScriptsStanding {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Shell text read within the budget, each file's whole, with what ran it. */
	readonly shell: ScriptText[];
	/** Each path looked for, with the text it held where it held one. */
	readonly texts: Map<string, string | undefined>;
}

/**
 * Every script `command` runs, and each a shell script among them
 * runs, the command's own first, as far as {@link DEEPEST} and
 * {@link MOST_SCRIPTS} files go: each file once, as it stands, with
 * no word it is run with filled in. A file that can't be fetched
 * spends none of the files read. What is past a limit, and what a
 * program reads, is left to {@link scriptsRead} to say.
 */
function scriptsStanding(
	command: string,
	read: ReadScript,
	runsOf: RunsOf,
): ScriptsStanding {
	const found: ScriptsStanding = { paths: [], shell: [], texts: new Map() };
	let level = scriptsRun(command);
	for (let depth = 1; level.length > 0; depth += 1) {
		const next: ScriptRun[] = [];
		for (const run of level) {
			if (found.texts.has(run.path)) continue;
			if (
				depth > DEEPEST ||
				found.paths.length >= MOST_SCRIPTS ||
				found.texts.size >= MOST_TRIED
			)
				continue;
			const held = read(run.path);
			found.texts.set(run.path, held);
			if (held === undefined) continue;
			found.paths.push(run.path);
			if (!readsAsShell(run, held)) continue;
			const within = withinBudget(() => runsOf(held, run.folder));
			if (within === undefined) continue;
			found.shell.push({ run, text: held });
			for (const one of within) next.push(one);
		}
		level = next;
	}
	return found;
}

/** A file's text sorted by how it can be read. */
interface ScriptsRead {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Paths named and not read, past a limit. */
	readonly unread: string[];
	/** Shell text as a run's words make it, with what ran it. */
	readonly shell: ScriptText[];
	/** Another program's text, with what ran it. */
	readonly programs: ScriptText[];
	/** Each shell file as it stands, by its path, with its first run. */
	readonly stands: Map<string, ScriptText>;
	/** Shell files some run of which wasn't read with its words. */
	readonly unfilled: Set<string>;
}

/**
 * The files of `first`, which keep their places among the
 * {@link MOST_SCRIPTS}, read again as the words they are run with
 * make them, and the files those readings run. A shell's file run
 * with other words, or one that names a script and is run from
 * another folder, is read again, as far as {@link MOST_READ}
 * readings, which keep no file from its first, and
 * {@link MOST_READ_AGAIN} more past the depth; a program's is read
 * once. A file that can't be fetched spends none of the files read;
 * one past a limit is kept as unread. Past the depth no file is fetched: one read above is read
 * once more with the words it is run with there, as any reading is,
 * and what that reading runs isn't followed, a file among them not
 * looked for yet being kept as unread. A shell script is read as its
 * words make it ({@link handed}), which is paid for from the budget
 * as a reading is, and kept as it stands beside that; where a run's
 * words aren't filled in the file and each file it names is kept as
 * unfilled. The scripts a file names as it stands are read so too,
 * since a word filled in may hide one. Where the budget runs out on
 * a run's words the file is kept as unfilled, and where it runs out
 * on a file not read as it stands, as a program's.
 */
function scriptsRead(
	command: string,
	read: ReadScript,
	budget: ReadBudget,
	runsOf: RunsOf,
	first: ScriptsStanding,
): ScriptsRead {
	const found: ScriptsRead = {
		paths: [...first.paths],
		unread: [],
		shell: [],
		programs: [],
		stands: new Map(first.shell.map((one) => [one.run.path, one])),
		unfilled: new Set(),
	};
	const tried = new Set<string>();
	const met = new Set<string>();
	// Paths looked for and the text each held: one fetch serves all.
	const looked = new Set(first.texts.keys());
	const texts = new Map<string, string>();
	for (const [path, text] of first.texts)
		if (text !== undefined) texts.set(path, text);
	// The paths each file names as it stands, by its own; those runs,
	// read so too; and readings that are alike anywhere.
	const names = new Map<string, Set<string>>();
	const standing = new Set<ScriptRun>();
	const alone = new Set<string>();
	const left = (path: string): void => leftUnread(found.unread, path);
	let again = 0;
	let level = scriptsRun(command);
	for (let depth = 1; level.length > 0; depth += 1) {
		const next: ScriptRun[] = [];
		const deep = depth > DEEPEST;
		for (const run of level) {
			// A file read at first holds its place; one read here is known.
			const placed = found.paths.includes(run.path);
			const known = met.has(run.path);
			const plain = standing.has(run);
			// A run read as it stands is another reading than one handed no
			// words; a program's file (mere) reads alike whatever its words.
			const how = runKey({ ...run, args: [] });
			const what = plain ? `\0${how}` : runKey(run);
			const mere = `\0\0${how}`;
			const key = `${run.folder}\0${what}`;
			const gone = looked.has(run.path) && !texts.has(run.path);
			const seen = tried.has(key) || alone.has(what) || alone.has(mere);
			if (seen || gone) continue;
			const full = deep ? again >= MOST_READ_AGAIN : tried.size >= MOST_READ;
			const past = known
				? full
				: deep ||
					(!placed &&
						(found.paths.length >= MOST_SCRIPTS || looked.size >= MOST_TRIED));
			if (past) {
				left(run.path);
				if (known) found.unfilled.add(run.path);
				continue;
			}
			looked.add(run.path);
			const stands = texts.get(run.path) ?? read(run.path);
			if (stands === undefined) continue;
			texts.set(run.path, stands);
			tried.add(key);
			met.add(run.path);
			if (deep) again += 1;
			if (!placed) found.paths.push(run.path);
			const shell = readsAsShell(run, stands);
			// Filling a file in walks it whole, so it is paid for as read.
			const made =
				shell && !plain
					? withinBudget(() => {
							if (run.args.length > 0) spend(budget, stands.length);
							return handed(stands, run.args, budget);
						})
					: stands;
			if (!shell) {
				found.programs.push({ run, text: stands });
				alone.add(mere);
				continue;
			}
			// Each run is a copy: the runs a text names are read once, and
			// the same ones are followed as they stand.
			const follows = (text: string): ScriptRun[] | undefined =>
				withinBudget(() => runsOf(text, run.folder))?.map((one) =>
					sourcedBy(run, { ...one }),
				);
			const filled = plain
				? []
				: made === undefined
					? undefined
					: follows(made);
			// As it stands too, from this folder: a word may hide a run.
			const whole = !plain && made === stands;
			const bare = whole ? [] : withinBudget(() => runsOf(stands, run.folder));
			for (const one of bare ?? []) standing.add(one);
			// Words that weren't filled in or read are no words to hand on.
			if (filled === undefined) {
				left(run.path);
				found.unfilled.add(run.path);
			} else if (!plain) found.shell.push({ run, text: made ?? stands });
			const named = whole ? filled : bare;
			if (named !== undefined) {
				const kept = names.get(run.path) ?? new Set<string>();
				for (const one of named) kept.add(one.path);
				names.set(run.path, kept);
				if (!found.stands.has(run.path))
					found.stands.set(run.path, { run, text: stands });
			} else if (!found.stands.has(run.path)) {
				// Past the budget and never read as it stands: a program's.
				found.programs.push({ run, text: stands });
				left(run.path);
			}
			const within = [...(filled ?? []), ...(bare ?? [])];
			if (filled !== undefined && bare !== undefined && within.length === 0)
				alone.add(what);
			// One at a time: a file may name more runs than a call takes.
			// Past the depth what a reading runs isn't followed: a file
			// not looked for yet is left unread, the rest are let go.
			for (const one of within) {
				if (!deep) next.push(one);
				else if (!looked.has(one.path)) left(one.path);
			}
		}
		level = next;
	}
	// What an unfilled file hands on wasn't filled in either.
	for (const path of found.unfilled)
		for (const named of names.get(path) ?? []) found.unfilled.add(named);
	return found;
}

/**
 * Whether a script's text is a shell's: by what it is handed to, or
 * for a file run by its path by its first line, where none is a
 * shell's too, as the kernel hands such a file to `sh`. A first line
 * that runs `env` names its program past env's flags and each
 * `NAME=value`, and one that runs `nix-shell` names it on a line of
 * nix-shell's own.
 */
function readsAsShell(run: ScriptRun, text: string): boolean {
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

/**
 * What a command does to production, the script files it runs
 * included: the gate's judgement of the command and of each shell
 * script it runs, every one a text of its own with the projects any
 * of them names held for it, joined by each program's script that
 * names a cloud program. Each file is read and judged as it stands
 * first ({@link scriptsStanding}), so that what the readings with
 * words spend of the budget, `reading` characters, takes nothing
 * from it. A shell script is then judged as its words make it. As it
 * stands counts where a filled reading hides a grave call of it
 * ({@link hides}), or there is none; and where a run's words weren't
 * filled in, or weren't judged within the budget, when every change
 * it makes is grave, since the words left out may make it so. A
 * shell script too long to judge as it stands within the budget is
 * judged as a program's. Null as the gate's is.
 */
export function judgeWithScripts(
	command: string,
	judgement: CloudJudgement,
	read: ReadScript,
	reading = MOST_READING,
): ScriptedFindings | null {
	if (judgement.projects.length === 0) return null;
	const budget = { left: reading };
	const runs = new Map<string, Map<string, ScriptRun[]>>();
	const runsOf: RunsOf = (text, folder) => {
		const from = runs.get(text) ?? new Map<string, ScriptRun[]>();
		runs.set(text, from);
		const known = from.get(folder) ?? scriptsRun(text, folder, budget);
		from.set(folder, known);
		return known;
	};
	const judge = (text: string, beside: readonly string[]) =>
		withinBudget(() =>
			judgeProductionCloud(text, { ...judgement, budget }, beside),
		);
	// Each file once as it stands, read and judged before any is read
	// with its words: what those readings spend takes nothing from it.
	const first = scriptsStanding(command, read, runsOf);
	const besideFirst = namedProjects(
		[command, ...first.shell.map(({ text }) => text)].join("\n"),
		judgement.projects,
	);
	const stood = new Map<string, ProductionFindings | null>();
	for (const { text } of first.shell) {
		const judged = judge(text, besideFirst);
		if (judged !== undefined) stood.set(text, judged);
	}
	const scripts = scriptsRead(command, read, budget, runsOf, first);
	const texts = [
		command,
		...scripts.shell.map(({ text }) => text),
		...Array.from(scripts.stands.values(), ({ text }) => text),
	];
	const named = namedProjects(texts.join("\n"), judgement.projects);
	// A project the words name beside has each text judged again for it.
	const once = new Map(named.length === besideFirst.length ? stood : []);
	const judged = (text: string): ProductionFindings | null | undefined => {
		const known = once.get(text);
		if (known !== undefined || once.has(text)) return known;
		const now = judge(text, named);
		if (now !== undefined) once.set(text, now);
		return now;
	};
	const programs = [...scripts.programs];
	const all: ProductionFindings[] = [];
	const graveIn = new Set<string>();
	const found = (run: ScriptRun, ...ones: ProductionFindings[]): void => {
		for (const one of ones) all.push(one);
		if (ones.some((one) => one.grave.length > 0)) graveIn.add(run.path);
	};
	const own = judgeProductionCloud(command, judgement, named);
	if (own !== null) all.push(own);
	const filled = new Map<string, (readonly string[])[]>();
	for (const { run, text } of scripts.shell) {
		const made = judged(text);
		if (made === undefined) {
			// Words read and not judged are as words not filled in.
			scripts.unfilled.add(run.path);
			leftUnread(scripts.unread, run.path);
			continue;
		}
		filled.set(run.path, [...(filled.get(run.path) ?? []), made?.grave ?? []]);
		if (made !== null) found(run, made);
	}
	for (const [path, { run, text }] of scripts.stands) {
		const now = judged(text);
		// Past the budget it stands as it was first judged, where it was,
		// without the projects only a file's words name.
		const stands = now === undefined ? stood.get(text) : now;
		const unfilled = scripts.unfilled.has(path);
		const whole = scripts.shell.some(
			(one) => one.run.path === path && one.text === text,
		);
		if (stands === undefined) programs.push({ run, text });
		else if (stands === null || (!unfilled && whole)) continue;
		else if (unfilled)
			found(run, { ...stands, grave: [...stands.grave, ...stands.writes] });
		else if (
			(filled.get(path) ?? [[]]).some((grave) => hides(grave, stands.grave))
		)
			found(run, stands);
	}
	// A file is judged as a program's once, however often it is run so.
	const told = new Set<string>();
	for (const { run, text } of programs) {
		const how = `${run.by ?? ""}\0${run.path}`;
		if (told.has(how)) continue;
		told.add(how);
		found(run, ...programFindings(run, text, named, judgement, budget));
	}
	if (all.length === 0) return null;
	const each = (pick: (one: ProductionFindings) => readonly string[]) => [
		...new Set(all.flatMap(pick)),
	];
	return {
		command,
		projects: each((one) => one.projects),
		pointed: each((one) => one.pointed),
		writes: each((one) => one.writes),
		grave: each((one) => one.grave),
		scripts: scripts.paths,
		unread: scripts.unread,
		graveIn: [...graveIn],
	};
}

/**
 * Whether a script read with its words, which found the `filled`
 * grave calls, hides one of those it holds as it `stands`: it found
 * fewer, or lacks one that holds no parameter, which no word changes.
 */
function hides(filled: readonly string[], stands: readonly string[]): boolean {
	return (
		stands.length > filled.length ||
		stands.some((call) => !call.includes("$") && !filled.includes(call))
	);
}
