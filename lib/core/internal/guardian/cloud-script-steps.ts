/**
 * The script files a shell command runs, found from its words: which
 * of its commands run a file, how that file can be read, and the
 * folders the command's `cd`s may have left it in by then.
 */

import {
	programName,
	type ReadBudget,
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
	/**
	 * Set where the path is written from the root or the home folder,
	 * so one file wherever it is run from, and `folder` is where a
	 * text first ran it as it stands ({@link placedAtFirst}): what it
	 * runs is looked for beside that folder alone.
	 */
	readonly once?: true;
	/**
	 * Set where main, which left each step as it was written, wrote
	 * the `folder` it runs in as it stands otherwise than this tidy
	 * one, and so each path its file runs under it
	 * ({@link placedAtFirst}).
	 */
	readonly bent?: true;
	/**
	 * Set where main knew the file as it stands by another path than
	 * this one: one under a `bent` folder, or with a step of its own
	 * that is tidied away.
	 */
	readonly respelt?: true;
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
const LONGEST_PATH = 4096;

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

/** The steps of `command`, which reading it is paid for from `budget`. */
export function stepsOf(command: string, budget?: ReadBudget): Steps {
	return shellReadings(command, budget).map((reading) =>
		reading.flatMap((one): Step[] => {
			const at = startsAt(one.words);
			const first = one.words[at]?.text ?? "";
			if (first === "popd") return [{ to: undefined }];
			if (first !== "cd" && first !== "pushd")
				return scriptOf(one.words).map((run) => ({ run }));
			const to = one.words[at + 1]?.text;
			const plain = to !== undefined && !/[$`*?]|^-/.test(to);
			return [{ to: plain ? to : undefined }];
		}),
	);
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
 * A folder a text stands in at first, known by the `cd`s that led to
 * it, name by name as they are written, so that one come to by the
 * same names twice is one.
 */
interface Stood {
	/** The folder, tidy, or {@link FAR}. */
	readonly at: string;
	/** Where a `cd` of one name leads from it, by that name. */
	readonly below: Map<string, Stood>;
	/** The paths placed under it, each as it is {@link written}, with its placing. */
	readonly placed: Map<string, Placing | undefined>;
}

/** The folder `at`, with nothing led to from it or placed under it yet. */
function stood(at: string): Stood {
	return { at, below: new Map(), placed: new Map() };
}

/**
 * A run as it is placed at first, and whether main wrote its folder,
 * and its path, otherwise than they are here. A path main read by
 * two spellings, one of them this, is one it knew by this.
 */
interface Placing {
	run: ScriptRun;
	bent: boolean;
	respelt: boolean;
}

/**
 * The script files `steps` run from `folder` as the gate found them
 * before it read a file with its words, each path once in each
 * folder it is run from: under the folder each `cd` so far led to
 * ({@link led}), and where the text started. What this finds is read first, so no reading with words
 * takes its place or its share of the budget. It is paid for by
 * nothing, so it does no more than the text is long: a `cd` by names
 * followed before is followed by those names alone, a path is placed
 * under a folder once as it is written, one written from the root
 * once in each reading wherever it is run from, and
 * {@link MOST_PLACED} placings are made, which is more than are ever
 * looked for. Such a path is marked `once` in the folder it is first
 * placed in: main read it there alone, and by one reading, which
 * may be the later one here, so another reading's folder for it is
 * left unmarked and followed too. A run is marked `bent` where
 * main wrote its folder otherwise, and a path under a folder
 * `respelt` where main wrote the path so: `folder` is as main
 * wrote it where `asMain`, and each `cd` and path after it is where
 * no step of it is tidied away ({@link straight}). A path placed
 * under one folder by two spellings of either keeps the marks
 * both have.
 */
export function placedAtFirst(
	steps: Steps,
	folder: string,
	asMain = true,
): ScriptRun[] {
	const found = new Map<string, Placing>();
	const known = new Map<string, Stood>();
	const start = standing(folder, known);
	// The folder each path written from the root was first placed in.
	const firsts = new Map<string, string>();
	let left = MOST_PLACED;
	for (const reading of steps) {
		let now: Stood | undefined = start;
		// Whether main wrote the folder the `cd`s so far led to as it is.
		let plain = asMain;
		const wholes = new Map<string, Placing | undefined>();
		for (const step of reading) {
			if (!("run" in step)) {
				const to = step.to ?? "";
				plain = (plain || ROOTED.test(to)) && straight(named(to));
				now = led(now, step.to, known);
				continue;
			}
			const run = step.run;
			// A path found from the root is one, wherever it is run from.
			const whole = ROOTED.test(run.path);
			for (const place of now === undefined ? [start] : [now, start]) {
				if (left === 0) break;
				const seen = whole ? wholes : place.placed;
				const as = place.at === "" ? run.path : written(run.path);
				const here = (place === start && asMain) || (place === now && plain);
				if (seen.has(as)) {
					// Main read a path under a folder by each spelling of
					// the folder, and one from the root by its first alone.
					const before = seen.get(as);
					if (before !== undefined && here) {
						before.bent = false;
						before.respelt &&= !straight(as);
					}
					continue;
				}
				seen.set(as, undefined);
				left -= 1;
				const path = under(place.at, run.path);
				// What a file runs is beside the folder it is run from, and
				// a shell's reading of it is another than a program's.
				const key = `${place.at}\0${path}\0${run.kind}`;
				if (path.length > LONGEST_PATH) continue;
				const first = whole ? (firsts.get(as) ?? place.at) : undefined;
				if (first !== undefined) firsts.set(as, first);
				const placed = { ...run, path, folder: place.at };
				const placing: Placing = found.get(key) ?? {
					run: placed,
					bent: true,
					respelt: !whole,
				};
				placing.run = first === place.at ? { ...placed, once: true } : placed;
				placing.bent &&= !here;
				placing.respelt &&= !(here && straight(as));
				found.set(key, placing);
				if (!whole) seen.set(as, placing);
			}
		}
	}
	return [...found.values()].map(({ run, bent, respelt }) => ({
		...run,
		...(bent && { bent }),
		...(respelt && { respelt }),
	}));
}

/**
 * Where a plain `cd to` leads from the folder `from`, or nothing
 * where either isn't known: name by name, each leading where
 * {@link landed} has it, which is worked out the first time and kept.
 * A folder named from the root or the home folder starts from there,
 * whatever `from` is, and each folder is one among `known`
 * ({@link standing}). Past {@link LONGEST_PATH} a name leads
 * {@link FAR}, as every name under that does.
 */
function led(
	from: Stood | undefined,
	to: string | undefined,
	known: Map<string, Stood>,
): Stood | undefined {
	if (from === undefined || to === undefined) return undefined;
	const names = to.split("/");
	let at = from;
	if (ROOTED.test(to)) {
		const root = to.startsWith("/") ? "/" : (names.shift() ?? "");
		at = standing(root, known);
	}
	for (const name of names) {
		const next = at.below.get(name) ?? standing(below(at.at, name), known);
		at.below.set(name, next);
		at = next;
	}
	return at;
}

/**
 * The folder `at` among those `known`: one folder however it is come
 * to, so a walk in and back out is followed once and a path is placed
 * under it once.
 */
function standing(at: string, known: Map<string, Stood>): Stood {
	const stands = known.get(at) ?? stood(at);
	known.set(at, stands);
	return stands;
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

/** Whether `command` runs a script file at all, wherever from. */
export function runsScripts(command: string): boolean {
	return stepsOf(command).some((reading) =>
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

/**
 * Whether no step of `steps` is tidied away: none empty, a `.` or a
 * `..`, which main wrote as they stood. No steps at all are so.
 */
function straight(steps: string): boolean {
	return steps === "" || !/(^|\/)\.{0,2}(\/|$)/.test(steps);
}

/**
 * The steps of a `cd to` that name something, as main wrote them:
 * not the root's slash at its start, nor the slashes at its end,
 * which main let go as it placed a path under the folder, nor a
 * `./` at the start of one taken under a folder. Main kept that
 * where a text started alone, under which no path is one found from
 * the root.
 */
function named(to: string): string {
	const steps = ROOTED.test(to)
		? to.slice(to.startsWith("/") ? 1 : 0)
		: written(to);
	let end = steps.length;
	while (end > 0 && steps[end - 1] === "/") end -= 1;
	return steps.slice(0, end);
}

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
