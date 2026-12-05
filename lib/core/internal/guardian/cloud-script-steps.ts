/**
 * The script files a shell command runs, found from its words: which
 * of its commands run a file, how that file can be read, and the
 * folders the command's `cd`s may have left it in by then.
 */

import {
	programName,
	type ReadBudget,
	readingAsMain,
	type ShellCommand,
	type ShellWord,
	shellReadings,
	spend,
} from "./cloud-shell.ts";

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

export const SHELLS = new Set([
	"bash",
	"sh",
	"zsh",
	"dash",
	"ksh",
	"ash",
	"mksh",
]);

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

/** How many folders a command's `cd`s may have left it in. */
const MOST_PLACES = 8;

/**
 * How many placings a text's runs are given at first: twice the
 * paths one command looks for, each run being placed in two folders
 * at most.
 */
const MOST_PLACED = 2048;

/**
 * How long a path a file is opened by may be, as Linux counts: one
 * longer is looked for nowhere, since no file is fetched by it.
 */
export const LONGEST_PATH = 4096;

/**
 * A folder too far to follow, which stands for every folder longer
 * than a path may be: written as one above the home folder, where no
 * step up is taken, so that whatever is placed under it is longer
 * still and no file is looked for there.
 */
const FAR = `~/..${"/-".repeat(LONGEST_PATH / 2)}`;

/**
 * A step of a command that bears on the scripts it runs: a script
 * run, or a folder moved `to` by a plain `cd DIR` or `pushd DIR`,
 * which is nothing for any other and for a `popd`.
 */
type Step =
	| { readonly run: Omit<ScriptRun, "folder"> }
	| { readonly to: string | undefined };

/** A command's steps in each reading of it, whatever folder it runs in. */
export type Steps = readonly (readonly Step[])[];

/**
 * The steps of `command`, which reading it is paid for from `budget`.
 * The text's own readings stand first, as they did. Where one holds
 * commands read beside the text's own, as what a heredoc's writer
 * runs, the whole is one more reading, after them: a `cd` or a run
 * read beside is one no shell may make, and takes no place of what
 * the text's own reading runs.
 */
export function stepsOf(command: string, budget?: ReadBudget): Steps {
	const readings = shellReadings(command, budget);
	const own = readings.map((one) => one.own);
	const whole = readings.filter((one) => one.all !== one.own);
	const all = [...own, ...whole.map((one) => one.all)];
	// A text said again is said by the same commands, so the steps
	// of each are worked out once.
	const again = readings.some((one) => one.again);
	const known = again ? new WeakMap<ShellCommand, Step[]>() : undefined;
	return all.map((reading) => stepsIn(reading, known));
}

/**
 * The steps of `command` as main read it ({@link readingAsMain}), paid
 * for from `budget`.
 */
export function stepsAsMain(
	command: string,
	budget?: ReadBudget,
): Steps[number] {
	const { all, again } = readingAsMain(command, budget);
	return stepsIn(all, again ? new WeakMap() : undefined);
}

/**
 * The steps among the commands one reading found, each command's
 * kept in `known` where there is one.
 */
function stepsIn(
	reading: readonly ShellCommand[],
	known?: WeakMap<ShellCommand, Step[]>,
): Step[] {
	return reading.flatMap((one): Step[] => {
		const made = known?.get(one) ?? stepsFor(one.words);
		known?.set(one, made);
		return made;
	});
}

/** The steps of one command, by its `words`. */
function stepsFor(words: readonly ShellWord[]): Step[] {
	const at = startsAt(words);
	const first = words[at]?.text ?? "";
	if (first === "popd") return [{ to: undefined }];
	if (first !== "cd" && first !== "pushd")
		return scriptOf(words).map((run) => ({ run }));
	const to = words[at + 1]?.text;
	const plain = to !== undefined && !/[$`*?]|^-/.test(to);
	return [{ to: plain ? to : undefined }];
}

/**
 * The script files `steps` run from `folder`, in the order found,
 * each once for its words and its folder in each reading of the
 * command. A relative path after a plain `cd DIR` is looked for
 * under `DIR` from every folder the command may stand in, and in
 * each of those as well, since a `cd` in brackets holds only inside
 * them and this doesn't read where they close. Any other `cd` leaves
 * them as they were. Each step is paid for from `budget` by its
 * length and that of each folder it is placed in, since a file may
 * be all `cd`s.
 */
export function placed(
	steps: Steps,
	folder: string,
	budget?: ReadBudget,
): ScriptRun[] {
	const found = new Map<string, ScriptRun>();
	for (const reading of steps) {
		let places: readonly string[] = [folder];
		for (const step of reading) {
			const size = "run" in step ? sized(step.run) : (step.to?.length ?? 0);
			for (const place of places) spend(budget, place.length + size + 1);
			if (!("run" in step)) {
				if (step.to !== undefined) places = reached(places, step.to, folder);
				continue;
			}
			for (const place of places) {
				const path = under(place, step.run.path);
				if (path.length > LONGEST_PATH) continue;
				const run = { ...step.run, path, folder: place };
				found.set(`${place}\0${runKey(run)}`, run);
			}
		}
	}
	return [...found.values()];
}

/** How long a run is: its path and each word it is run with. */
function sized(run: Omit<ScriptRun, "folder">): number {
	return run.args.reduce((sum, word) => sum + word.length + 1, run.path.length);
}

/**
 * Each path main wrote, known by a number. Main kept a path as its
 * steps were written, under a folder kept so too, and took two for
 * one file only where they were written alike. A path is known here
 * by its steps, one after another, so two are one where every step
 * is, and none is written out to be told from another, however long
 * the folders above it.
 */
export class Spellings {
	/** Each path by the one a step above it and its last step. */
	private readonly known = new Map<string, number>();
	/** The path each is a step under; nothing is under none. */
	private readonly above: number[] = [0];
	/** Whether each ends in a slash, its last step empty. */
	private readonly slashed: boolean[] = [false];
	/** Where a command starts: main wrote it as no folder. */
	readonly start: Place = { as: this.of(""), bare: this.of(""), at: "" };
	/** Each folder a run is told by ({@link runMade}), by its number. */
	private readonly folders = new Map<string, number>();

	/**
	 * The number the folder `at` is told by, the same for the same
	 * folder: a run is told by it, so no folder is written out for
	 * each run made under it.
	 */
	folder(at: string): number {
		const known = this.folders.get(at) ?? this.folders.size;
		this.folders.set(at, known);
		return known;
	}

	/** `path` as it is written, under the path `from` where one is given. */
	private of(path: string, from = 0): number {
		let at = from;
		for (const step of path.split("/")) {
			const key = `${at}/${step}`;
			const next = this.known.get(key) ?? this.above.length;
			if (next === this.above.length) {
				this.known.set(key, next);
				this.above.push(at);
				this.slashed.push(step === "");
			}
			at = next;
		}
		return at;
	}

	/**
	 * `path` as main found it from `folder`: as it is written where
	 * it is found from the root or the home folder, or the command
	 * started in no folder; else under the folder past its slashes,
	 * without its own leading `$PWD` and `./`.
	 */
	under(folder: Place, path: string): number {
		if (folder.as === this.start.as || ROOTED.test(path)) return this.of(path);
		return this.of(written(path), folder.bare);
	}

	/** The folder main wrote as `as` and this tidies to `at`. */
	place(as: number, at: string): Place {
		let bare = as;
		while (this.slashed[bare] && this.above[bare] !== 0)
			bare = this.above[bare] ?? 0;
		return { as, bare, at };
	}
}

/** A folder a text is in: as main wrote it, that past its slashes, and tidy. */
export interface Place {
	readonly as: number;
	readonly bare: number;
	readonly at: string;
}

/**
 * A run as main found it: its path as main wrote it, and its folder.
 * It is `beside` main's where the reading that found it is one main
 * didn't make.
 */
export interface FirstRun {
	readonly run: ScriptRun;
	readonly as: number;
	readonly from: Place;
	readonly beside: boolean;
}

/**
 * The script files a text runs from `folder` as the gate found them
 * before it read a file with its words, which is how main found
 * them ({@link foundAsMain}): those of `asMain`, the text's steps as
 * main read it ({@link stepsAsMain}). What each reading of `steps`
 * runs, which finds what main's didn't, a `trap`'s script or one a
 * default runs, and loses a folder where main's kept it, is found
 * the same way after those and marked `beside`, so that it takes no
 * place of what main found. A path main wrote is found once, by the
 * first reading that runs it, and `ran` keeps every run main's
 * reading made of it ({@link runMade}), `runner` the number of the
 * text that ran it, by the path as main wrote it.
 */
export function placedAtFirst(
	asMain: Steps[number],
	steps: Steps,
	folder: Place,
	spellings: Spellings,
	ran: Map<number, Set<string>>,
	runner: number,
): FirstRun[] {
	const seen = new Set<number>();
	const found = foundAsMain(asMain, folder, spellings, seen, ran, runner);
	for (const reading of steps)
		for (const one of foundAsMain(reading, folder, spellings, seen))
			found.push(one);
	return found;
}

/**
 * The script files one `reading` runs from `folder`, as main found
 * them: each path once as main wrote it ({@link Spellings}), under
 * the folder the `cd`s so far led to and where the text started. Any
 * `cd` but a plain one leaves the text where it started for good.
 * What this finds is read first, so no reading with words takes its
 * place or its share of the budget. The caller pays for the steps as
 * they are read and this for nothing, so it does no more than the
 * text is long: each name of a `cd` is one step from the folder
 * before it ({@link led}), no folder is kept to be looked up by its
 * name, and {@link MOST_PLACED} places are found, which is more than
 * are ever looked for. The reading is main's where `ran` is given,
 * and `beside` it where none is.
 */
function foundAsMain(
	reading: readonly Step[],
	folder: Place,
	spellings: Spellings,
	seen: Set<number>,
	ran?: Map<number, Set<string>>,
	runner?: number,
): FirstRun[] {
	const found: FirstRun[] = [];
	let now: Place | undefined = folder;
	for (const step of reading) {
		if (!("run" in step)) {
			const to = step.to;
			if (to === undefined) now = undefined;
			else if (now !== undefined)
				now = spellings.place(spellings.under(now, to), led(now.at, to));
			continue;
		}
		// Where it started is where the `cd`s led by the same path.
		for (const place of now === undefined ? [folder] : [now, folder]) {
			const as = spellings.under(place, step.run.path);
			if (ran !== undefined && runner !== undefined) {
				const words = ran.get(as) ?? new Set<string>();
				const from = spellings.folder(folder.at);
				const made = runMade(
					runner,
					from,
					spellings.folder(place.at),
					step.run,
				);
				ran.set(as, words.add(made));
			}
			if (seen.has(as)) continue;
			seen.add(as);
			if (found.length === MOST_PLACED) return found;
			const path = under(place.at, step.run.path);
			const run = { ...step.run, path, folder: place.at };
			found.push({ run, as, from: place, beside: ran === undefined });
		}
	}
	return found;
}

/**
 * Where a plain `cd to` leads from the folder `from`: name by
 * name, each leading where {@link landed} has it. A folder named
 * from the root or the home folder starts from there, whatever
 * `from` is. Past {@link LONGEST_PATH} a name leads {@link FAR}, as
 * every name under that does.
 */
function led(from: string, to: string): string {
	const names = to.split("/");
	let at = from;
	if (ROOTED.test(to)) at = to.startsWith("/") ? "/" : (names.shift() ?? "");
	for (const name of names) at = below(at, name);
	return at;
}

/** The folder one `name` leads to from the folder `from`, tidy, or {@link FAR}. */
function below(from: string, name: string): string {
	// Under it whatever it begins with: a `~` past the first name is a name.
	const at = landed(from, `./${name}`);
	return at.length > LONGEST_PATH ? FAR : at;
}

/** `to` under `from`, tidy: what {@link under} places there is so already. */
function landed(from: string, to: string): string {
	const at = under(from, to);
	return at === to ? tidied(at) : at;
}

/**
 * Whether `command` runs a script file at all, wherever from, in any
 * reading or as main read it.
 */
export function runsScripts(command: string): boolean {
	return [stepsAsMain(command), ...stepsOf(command)].some((reading) =>
		reading.some((step) => "run" in step),
	);
}

/** The script files `command` runs from where it starts ({@link placed}). */
export function scriptsRun(command: string): ScriptRun[] {
	return placed(stepsOf(command), "");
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
	const lands = (place: string) => landed(place, to);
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
export function runKey(run: ScriptRun): string {
	return [run.kind, run.by === "source", run.path, ...run.args].join("\0");
}

/**
 * What tells two runs of one file apart: the text that made each, by
 * its number `runner`, the folder `from` that text was read in and
 * the `folder` it ran the file in, each by its number
 * ({@link Spellings.folder}), how the file is read and the words it
 * is run with, each told from the next whatever it holds. It opens
 * with the reading that made it ({@link readIn}), and is no longer
 * than those words, however long the folders.
 */
export function runMade(
	runner: number,
	from: number,
	folder: number,
	run: Pick<ScriptRun, "args" | "kind" | "by">,
): string {
	const sourced = run.by === "source";
	const rest = JSON.stringify([folder, run.kind, sourced, ...run.args]);
	return `${readIn(runner, from)}${rest}`;
}

/**
 * What tells one reading from every other: the text read, by its
 * number `runner`, and the folder `from` it was read in, by its.
 */
export function readIn(runner: number, from: number): string {
	return `${runner} ${from}`;
}

/** The reading ({@link readIn}) that made the run `made` tells of. */
export function madeIn(made: string): string {
	return made.slice(0, made.indexOf("["));
}

/**
 * `path` as it is found from `folder`, where it isn't found from the
 * root or the home folder. A leading `$PWD` is `folder` itself.
 */
function under(folder: string, path: string): string {
	if (folder === "" || ROOTED.test(path)) return path;
	const rest = written(path);
	return stepped(folder, rest) ?? tidied(`${folder}/${rest}`);
}

/** A path found from the root or the home folder, wherever it is named. */
const ROOTED = /^([/~]|\$HOME\b|\$\{HOME\})/;

/** `path` as it is written under a folder: past a leading `$PWD` and `./`. */
function written(path: string): string {
	return path.replace(/^(\$PWD\b|\$\{PWD\})\/?/, "").replace(/^(\.\/)+/, "");
}

/**
 * `rest` under `folder`, which is tidy, found by the steps of `rest`
 * alone where each is a name or a step up that stays inside it, so
 * that a long folder isn't read again for each thing placed in it,
 * nor for each step: the names `rest` leaves and the steps up it
 * takes past them are found first, and the folder is cut and added
 * to once.
 */
function stepped(folder: string, rest: string): string | undefined {
	// The root ends in a slash.
	if (folder.endsWith("/")) return undefined;
	const names: string[] = [];
	let ups = 0;
	for (const step of rest.split("/")) {
		if (step === "" || step === ".") continue;
		if (step !== "..") names.push(step);
		else if (names.pop() === undefined) ups += 1;
	}
	let at = folder;
	for (; ups > 0; ups -= 1) {
		// A folder that is all steps up takes the rest as they stand.
		if (at.endsWith("/..")) {
			at = `${at}${"/..".repeat(ups)}`;
			break;
		}
		const cut = at.lastIndexOf("/");
		// A step up to where the folder began is tidied whole.
		if (cut <= 0 || (cut === 1 && at.startsWith("."))) return undefined;
		at = at.slice(0, cut);
	}
	return names.length === 0 ? at : `${at}/${names.join("/")}`;
}

/**
 * `path` with its `.` and `..` steps taken, as `cd` takes them. `~`
 * is no folder's name, so a step up past the home folder is kept as
 * it is written, and what follows it is tidied after it: a walk in
 * and back out is one folder.
 */
function tidied(path: string): string {
	const home = /^~[^/]*/.exec(path)?.[0];
	if (home !== undefined)
		return [home, ...kept(path.slice(home.length), false)].join("/");
	if (path.startsWith("/")) return `/${kept(path, true).join("/")}`;
	const tidy = kept(path, false).join("/");
	// A folder named `~` under where a text stands isn't the home folder.
	return tidy.startsWith("~") ? `./${tidy}` : tidy;
}

/**
 * The steps of `rest` that are left once each `.` and `..` is taken,
 * every step read once: a step up past the first is kept as it is
 * written, or let go where `rest` is `rooted`, since none leads
 * above the root.
 */
function kept(rest: string, rooted: boolean): string[] {
	const left: string[] = [];
	for (const step of rest.split("/")) {
		if (step === "" || step === ".") continue;
		if (step !== "..") left.push(step);
		else if (left.length > 0 && left.at(-1) !== "..") left.pop();
		else if (!rooted) left.push(step);
	}
	return left;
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
