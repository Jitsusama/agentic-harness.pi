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
	hasGraveCloudCall,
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

/** How many readings one command makes of the files it found. */
const MOST_READ = 128;

/** How many more past {@link DEEPEST}, where a reading is followed no further. */
const MOST_READ_AGAIN = 1024;

/** How many folders a command's `cd`s may have left it in. */
const MOST_PLACES = 8;

/**
 * How much reading one command's script files are given, since their
 * text is a stranger's as the command's own words are not.
 */
const MOST_READING = 16_000_000;

/** Cloud programs a script of another language names when it runs one. */
const NAMES_CLOUD_PROGRAM =
	/(?<![\w.-])(gcloud|gsutil|bq|kubectl|helm|terraform|tofu|pulumi)(?![\w-])/g;

/** The flag by which a call of each says which project it goes to. */
const POINTS_GCLOUD: Record<string, RegExp> = {
	gcloud: / --project[= ]/,
	gsutil: / -p /,
	bq: / --project_id[= ]/,
};

/** The flag by which a call of each says which cluster it goes to. */
const POINTS_KUBECTL: Record<string, RegExp> = {
	kubectl: / --context[= ]/,
	helm: / --kube-context[= ]/,
};

/** How many of a program's namings of a cloud program are read as calls. */
const MOST_NAMINGS = 200;

/** How many lines one call written in a program is read over. */
const MOST_CALL_LINES = 8;

/** How many characters one call written in a program is read over. */
const MOST_CALL_CHARS = 4000;

/** The program a script run by nix-shell says reads it: `-i bash`. */
const NIX_SHELL_READS = /^#!\s*nix-shell\s[^\n]*?-i\s+(\S+)/m;

/** A line's end that says the call it writes goes on at the next. */
const GOES_ON = /[,([{+\\]\s*$/;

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

/** A file's text sorted by how it can be read. */
interface ScriptsRead {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Paths named and not read, past a limit. */
	readonly unread: string[];
	/** Shell text, each file's whole, with what ran it. */
	readonly shell: { readonly run: ScriptRun; readonly text: string }[];
	/** Another program's text, with what ran it. */
	readonly programs: { readonly run: ScriptRun; readonly text: string }[];
	/** Each shell file as it stands, by its path, with its first run. */
	readonly stands: Map<string, { run: ScriptRun; text: string }>;
	/** Shell files some run of which wasn't read with its words. */
	readonly unfilled: Set<string>;
}

/**
 * Every script `command` runs, and each a shell script among them
 * runs, the command's own first, as far as {@link DEEPEST} and
 * {@link MOST_SCRIPTS} files go. A shell's file run with other words,
 * or one that names a script and is run from another folder, is read
 * again, as far as {@link MOST_READ} readings, which keep no file
 * from its first, and {@link MOST_READ_AGAIN} more past the depth; a
 * program's is read once. A file that can't be
 * fetched spends none of the files read; one past a limit is kept as
 * unread. Past the depth no file is fetched: one read above is read
 * once more with the words it is run with there, as any reading is,
 * and what that reading runs isn't followed, a file among them not
 * looked for yet being kept as unread. A shell script is read as its
 * words make it ({@link handed}), which is paid for from the budget
 * as a reading is, and kept as it stands beside that; where a run's
 * words aren't filled in the file and each file it names is kept as
 * unfilled. The scripts a file names as it stands are read so too,
 * since a word filled in may hide one. One past the budget is kept
 * as a program's.
 */
function scriptsRead(
	command: string,
	read: ReadScript,
	budget: ReadBudget,
): ScriptsRead {
	const found: ScriptsRead = {
		paths: [],
		unread: [],
		shell: [],
		programs: [],
		stands: new Map(),
		unfilled: new Set(),
	};
	const tried = new Set<string>();
	// Paths looked for and the text each held: one fetch serves all.
	const looked = new Set<string>();
	const texts = new Map<string, string>();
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
			const known = found.paths.includes(run.path);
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
					found.paths.length >= MOST_SCRIPTS ||
					looked.size >= MOST_TRIED;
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
			if (deep) again += 1;
			if (!known) found.paths.push(run.path);
			const shell = readsAsShell(run, stands);
			// Filling a file in walks it whole, so it is paid for as read.
			const made =
				shell && !plain
					? withinBudget(() => {
							if (run.args.length > 0) spend(budget, stands.length);
							return handed(stands, run.args);
						})
					: stands;
			if (made === undefined) {
				left(run.path);
				found.unfilled.add(run.path);
			}
			const held = made ?? stands;
			const within = shell
				? withinBudget(() => {
						// Words that weren't filled in are no words to hand on.
						const filled =
							plain || made === undefined
								? []
								: scriptsRun(held, run.folder, budget).map((one) =>
										sourcedBy(run, one),
									);
						// As it stands too, from this folder: a word may hide a run.
						const whole = !plain && made === stands;
						const bare = whole ? [] : scriptsRun(stands, run.folder, budget);
						for (const one of bare) standing.add(one);
						const kept = names.get(run.path) ?? new Set<string>();
						for (const one of whole ? filled : bare) kept.add(one.path);
						names.set(run.path, kept);
						return [...filled, ...bare];
					})
				: undefined;
			if (within === undefined) {
				found.programs.push({ run, text: held });
				// A shell's script past the budget: the scripts it runs are unread.
				if (shell) left(run.path);
				else alone.add(mere);
			} else {
				if (!plain) found.shell.push({ run, text: held });
				if (!found.stands.has(run.path))
					found.stands.set(run.path, { run, text: stands });
				if (within.length === 0) alone.add(what);
				// One at a time: a file may name more runs than a call takes.
				// Past the depth what a reading runs isn't followed: a file
				// not looked for yet is left unread, the rest are let go.
				for (const one of within) {
					if (!deep) next.push(one);
					else if (!looked.has(one.path)) left(one.path);
				}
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
 * names a cloud program. A shell script is judged as its words make
 * it and as it stands. As it stands counts where a filled reading
 * hides a grave call of it ({@link hides}), or there is none; and
 * where a run's words weren't filled in, when every change it makes
 * is grave, since the words left out may make it so. A shell script
 * too long to judge within the budget, `reading` characters of it,
 * is judged as a program's. Null as the gate's is.
 */
export function judgeWithScripts(
	command: string,
	judgement: CloudJudgement,
	read: ReadScript,
	reading = MOST_READING,
): ScriptedFindings | null {
	if (judgement.projects.length === 0) return null;
	const budget = { left: reading };
	const scripts = scriptsRead(command, read, budget);
	const texts = [
		command,
		...scripts.shell.map(({ text }) => text),
		...Array.from(scripts.stands.values(), ({ text }) => text),
	];
	const named = namedProjects(texts.join("\n"), judgement.projects);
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
		const judged = withinBudget(() =>
			judgeProductionCloud(text, { ...judgement, budget }, named),
		);
		if (judged === undefined) {
			programs.push({ run, text });
			leftUnread(scripts.unread, run.path);
			continue;
		}
		filled.set(run.path, [
			...(filled.get(run.path) ?? []),
			judged?.grave ?? [],
		]);
		if (judged !== null) found(run, judged);
	}
	for (const [path, { run, text }] of scripts.stands) {
		const unfilled = scripts.unfilled.has(path);
		const whole = scripts.shell.some(
			(one) => one.run.path === path && one.text === text,
		);
		if (!unfilled && whole) continue;
		const judged = withinBudget(() =>
			judgeProductionCloud(text, { ...judgement, budget }, named),
		);
		if (judged === undefined) {
			programs.push({ run, text });
			leftUnread(scripts.unread, path);
		} else if (judged !== null && unfilled)
			found(run, { ...judged, grave: [...judged.grave, ...judged.writes] });
		else if (
			judged !== null &&
			(filled.get(path) ?? [[]]).some((grave) => hides(grave, judged.grave))
		)
			found(run, judged);
	}
	for (const { run, text } of programs)
		found(run, ...programFindings(run, text, named, judgement, budget));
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

/**
 * What a program's script does to production, as far as its text
 * says: nothing unless it names a cloud program and a production
 * project is named in it, beside it or pointed at; then one change, grave
 * where a call it writes is ({@link writesGraveCall}). The change is
 * worded so that its first five words, which the record keeps, say
 * what ran it and which programs it names, and hold no path.
 */
function programFindings(
	run: ScriptRun,
	text: string,
	beside: readonly string[],
	judgement: CloudJudgement,
	budget: ReadBudget,
): ProductionFindings[] {
	const runs = [
		...new Set(Array.from(text.matchAll(NAMES_CLOUD_PROGRAM), (m) => m[1])),
	].filter((name): name is string => name !== undefined);
	if (runs.length === 0) return [];
	const named = [
		...new Set([...beside, ...namedProjects(text, judgement.projects)]),
	];
	const ambient = [
		...(leftToAmbient(text, POINTS_GCLOUD)
			? [judgement.ambient?.gcloudProject ?? ""]
			: []),
		...(leftToAmbient(text, POINTS_KUBECTL)
			? [judgement.ambient?.kubeContext ?? ""]
			: []),
	];
	const pointed = namedProjects(ambient.join("\n"), judgement.projects).filter(
		(id) => !named.includes(id),
	);
	const projects = [...named, ...pointed];
	if (projects.length === 0) return [];
	const said = `script by ${run.by ?? "path"} naming ${runs.join(",")} in ${run.path} (a program's script, whose calls can't be read)`;
	return [
		{
			command: text,
			projects,
			pointed,
			writes: [said],
			grave: writesGraveCall(text, budget) ? [said] : [],
		},
	];
}

/**
 * Whether a program's text names one of `points`' programs in a call
 * with no flag of that program's saying where it goes, which is so
 * left to where the machine points. Past {@link MOST_NAMINGS} it is
 * taken to.
 */
function leftToAmbient(text: string, points: Record<string, RegExp>): boolean {
	const namings = Array.from(text.matchAll(NAMES_CLOUD_PROGRAM)).filter(
		(naming) => points[naming[1] ?? ""] !== undefined,
	);
	return (
		namings.length > MOST_NAMINGS ||
		namings.some(
			(naming) =>
				!points[naming[1] ?? ""]?.test(callWritten(text, naming.index)),
		)
	);
}

/**
 * Whether a program's text writes a grave call: at each place it
 * names a cloud program, the words from the name to the end of what
 * it writes there, over the lines a list or a joined string runs on,
 * are read as that program's call and judged as the gate judges one.
 * So `delete` counts where it follows `gcloud` in a call, and not as a
 * word of the language. Text too long to read within the budget, or
 * that names cloud programs more than {@link MOST_NAMINGS} times,
 * counts, since nobody read it.
 */
function writesGraveCall(text: string, budget: ReadBudget): boolean {
	const namings = Array.from(text.matchAll(NAMES_CLOUD_PROGRAM));
	if (namings.length > MOST_NAMINGS) return true;
	const grave = withinBudget(() =>
		namings.some((naming) =>
			hasGraveCloudCall(callWritten(text, naming.index), budget),
		),
	);
	return grave ?? true;
}

/**
 * The call a program's text writes from `at`, as bare words: its line,
 * and each next one while the line before ends as a list or a joined
 * string goes on, with every mark of the language taken for a space.
 */
function callWritten(text: string, at: number): string {
	const lines = text
		.slice(at, at + MOST_CALL_CHARS)
		.split("\n", MOST_CALL_LINES);
	const last = lines.findIndex((line) => !GOES_ON.test(line));
	return lines
		.slice(0, last < 0 ? lines.length : last + 1)
		.join(" ")
		.replace(/[^A-Za-z0-9_.:/=@%~-]+/g, " ");
}
