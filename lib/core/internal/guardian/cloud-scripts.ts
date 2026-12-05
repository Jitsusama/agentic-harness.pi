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

import { MOST_CALL_CHARS, programFindings } from "./cloud-script-programs.ts";
import { leftUnread, sourcedBy } from "./cloud-script-runs.ts";
import {
	type FirstRun,
	LONGEST_PATH,
	type Place,
	placed,
	placedAtFirst,
	runKey,
	runMade,
	type ScriptRun,
	SHELLS,
	Spellings,
	type Steps,
	stepsAsMain,
	stepsOf,
} from "./cloud-script-steps.ts";
import { handed } from "./cloud-script-words.ts";
import {
	programName,
	type ReadBudget,
	spend,
	withinBudget,
} from "./cloud-shell.ts";
import {
	type CloudJudgement,
	judgeProductionCloud,
	namedProjects,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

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

/** How deep scripts that run scripts are fetched and followed. */
const DEEPEST = 4;

/** How many script files one command is read through. */
const MOST_SCRIPTS = 16;

/** How many times a file fetched before is followed by another path. */
const MOST_ELSEWHERE = 16;

/** How many paths one command looks for, each name in every place. */
const MOST_TRIED = 1024;

/** How many readings with words one command makes of the files it found. */
const MOST_READ = 1024;

/** How many more past {@link DEEPEST}, where a reading is followed no further. */
const MOST_READ_AGAIN = 4096;

/**
 * How much reading one command's script files are given, since their
 * text is a stranger's as the command's own words are not.
 */
const MOST_READING = 16_000_000;

/** How many characters `words` hold, with a space after each. */
function wordsLength(words: readonly string[]): number {
	return words.reduce((sum, word) => sum + word.length + 1, 0);
}

/** The program a script run by nix-shell says reads it: `-i bash`. */
const NIX_SHELL_READS = /^#!\s*nix-shell\s[^\n]*?-i\s+(\S+)/m;

/** A script's text, with the run that had it read. */
interface ScriptText {
	readonly run: ScriptRun;
	readonly text: string;
}

/**
 * The runs a text names from a folder, the text read once for all;
 * as `by` runs them where it is given, a sourced one with its words.
 */
type RunsOf = (text: string, folder: string, by?: ScriptRun) => ScriptRun[];

/**
 * Told the `runs` a text read in a folder makes as it stands, where
 * a reading of it with words parts from that one.
 */
type Parted = (text: string, folder: string, runs: ScriptRun[]) => void;

/** A text as words make it, filled once for the same words. */
type Fills = (text: string, words: readonly string[]) => string | undefined;

/** The files a command runs, each read once as it stands. */
interface ScriptsStanding {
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
}

/**
 * Every script a command runs, and each a shell script among them
 * runs, the command's own `runs` first, as far as {@link DEEPEST}
 * and {@link MOST_SCRIPTS} files go: each file as it stands, with no
 * word it is run with filled in, found as main found files
 * ({@link placedAtFirst}). A path is looked for once as main wrote
 * it, {@link MOST_TRIED} of them at most, and what its file runs is
 * followed from the folder it was first run in; one main wrote
 * otherwise is the same file fetched once and followed from its own
 * folder too, as main read it anew, {@link MOST_ELSEWHERE} times at
 * most, which is more than main read files again. What main's
 * reading found is followed through first, and what is `beside` it
 * only then, with all it leads to, among the paths and followings
 * left: nothing of it is looked for ahead of a path main looked
 * for. A file that can't be fetched, or whose path is longer than
 * one may be, spends none of the files read. Another program's
 * file, and a shell's too long to read within the budget, is kept
 * as a program's. What is past a limit is left to
 * {@link scriptsRead} to say.
 */
function scriptsStanding(
	runs: FirstRun[],
	read: ReadScript,
	runsOf: (text: string, from: Place) => FirstRun[],
): ScriptsStanding {
	const found: ScriptsStanding = {
		paths: [],
		shell: new Map(),
		programs: new Map(),
		texts: new Map(),
		names: new Map(),
	};
	// What is beside main's, by how deep it was found.
	const aside: FirstRun[][] = [];
	// Each path looked for, as main wrote it.
	const tried = new Set<number>();
	let elsewhere = 0;
	const followed = (starts: FirstRun[][], beside: boolean): void => {
		let level: FirstRun[] = [];
		for (let depth = 1; depth <= DEEPEST; depth += 1) {
			const next: FirstRun[] = [];
			for (const one of level.concat(starts[depth] ?? [])) {
				const { run, as, from } = one;
				if (one.beside && !beside) {
					const later = aside[depth] ?? [];
					aside[depth] = later;
					later.push(one);
					continue;
				}
				if (tried.has(as) || tried.size >= MOST_TRIED) continue;
				// A file fetched before is followed from here too, and one
				// not looked for yet is one more of the files read.
				const known = found.texts.get(run.path);
				const full =
					known === undefined
						? found.paths.length >= MOST_SCRIPTS
						: elsewhere >= MOST_ELSEWHERE;
				if (full) continue;
				tried.add(as);
				if (known !== undefined) elsewhere += 1;
				const held =
					known ??
					(run.path.length > LONGEST_PATH ? undefined : read(run.path));
				found.texts.set(run.path, held);
				if (held === undefined) continue;
				if (!found.paths.includes(run.path)) found.paths.push(run.path);
				const within = readsAsShell(run, held)
					? withinBudget(() => runsOf(held, from))
					: undefined;
				// Kept by its path each way it is read, however often it is followed.
				if (within === undefined) {
					found.programs.set(run.path, { run, text: held });
					continue;
				}
				found.shell.set(run.path, { run, text: held });
				const kept = namedBy(found.names, run.path);
				for (const named of within) {
					kept.add(named.run.path);
					next.push(named);
				}
			}
			level = next;
		}
	};
	followed([[], runs], false);
	followed(aside, true);
	return found;
}

/** The paths `names` keeps for the file at `path`, kept from here on. */
function namedBy(names: Map<string, Set<string>>, path: string): Set<string> {
	const kept = names.get(path) ?? new Set<string>();
	names.set(path, kept);
	return kept;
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
	/** Each shell file as it stands, by its path, with a run of it. */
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
 * words make it (`fills`), which is paid for from the budget as a
 * reading is, once for the same words, and kept as it stands beside
 * that; where a run's
 * words aren't filled in the file and each file it names is kept as
 * unfilled. The scripts a file names as it stands are read so too,
 * since a word filled in may hide one, and where the two readings
 * part ({@link alike}) `parted` is told what the file runs as it
 * stands. Where the budget runs out on
 * a run's words the file is kept as unfilled, and where it runs out
 * on a file not read as it stands, as a program's.
 */
function scriptsRead(
	runs: ScriptRun[],
	read: ReadScript,
	fills: Fills,
	runsOf: RunsOf,
	parted: Parted,
	first: ScriptsStanding,
): ScriptsRead {
	const found: ScriptsRead = {
		paths: [...first.paths],
		unread: [],
		shell: [],
		programs: [],
		stands: new Map(first.shell),
		unfilled: new Set(),
	};
	const tried = new Set<string>();
	const met = new Set<string>();
	// Paths looked for and the text each held: one fetch serves all.
	const looked = new Set(first.texts.keys());
	const texts = new Map<string, string>();
	for (const [path, text] of first.texts)
		if (text !== undefined) texts.set(path, text);
	// The paths each file names as it stands, by its own, those it
	// named at first among them; those runs, read so too; and readings
	// that are alike anywhere.
	const names = first.names;
	const standing = new Set<ScriptRun>();
	const alone = new Set<string>();
	const left = (path: string): void => leftUnread(found.unread, path);
	let again = 0;
	let level = runs;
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
			const made =
				shell && !plain ? withinBudget(() => fills(stands, run.args)) : stands;
			if (!shell) {
				found.programs.push({ run, text: stands });
				alone.add(mere);
				continue;
			}
			const follows = (text: string): ScriptRun[] | undefined =>
				withinBudget(() => runsOf(text, run.folder, run));
			const filled = plain
				? []
				: made === undefined
					? undefined
					: follows(made);
			// As it stands too, from this folder: a word may hide a run.
			const whole = !plain && made === stands;
			const bare = whole ? [] : withinBudget(() => runsOf(stands, run.folder));
			for (const one of bare ?? []) standing.add(one);
			// Words that move where the file runs anything leave no run it
			// makes as it stands surely read with them.
			const both = !plain && filled !== undefined && bare !== undefined;
			if (both && !alike(filled, bare)) parted(stands, run.folder, bare);
			// Words that weren't filled in or read are no words to hand on.
			if (filled === undefined) {
				left(run.path);
				found.unfilled.add(run.path);
			} else if (!plain) found.shell.push({ run, text: made ?? stands });
			const named = whole ? filled : bare;
			if (named !== undefined) {
				const kept = namedBy(names, run.path);
				for (const one of named) kept.add(one.path);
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
 * Whether two readings of a file run the same files from the same
 * folders, each read the same way and as often: the words of one
 * then hid no run of the other, added none in its place and moved
 * none.
 */
function alike(
	one: readonly ScriptRun[],
	other: readonly ScriptRun[],
): boolean {
	if (one.length !== other.length) return false;
	const where = (run: ScriptRun) =>
		`${run.folder}\0${runKey({ ...run, args: [] })}`;
	const left = new Map<string, number>();
	for (const run of one) left.set(where(run), (left.get(where(run)) ?? 0) + 1);
	for (const run of other) {
		const still = left.get(where(run)) ?? 0;
		if (still === 0) return false;
		left.set(where(run), still - 1);
	}
	return true;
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
 * What `reads` makes of a text, kept, and paid for from `sum` each
 * time it is asked for as it was the first: main read a file again,
 * and paid again, for each path it came to it by, so what is followed
 * for nothing is no more than main paid to follow.
 */
function paidEach<Read>(
	sum: ReadBudget,
	reads: (text: string) => Read,
): (text: string) => Read {
	const known = new Map<string, { read: Read; cost: number }>();
	return (text) => {
		const held = known.get(text);
		if (held !== undefined) {
			spend(sum, held.cost);
			return held.read;
		}
		const before = sum.left;
		const read = reads(text);
		known.set(text, { read, cost: before - sum.left });
		return read;
	};
}

/**
 * What a command does to production, the script files it runs
 * included: the gate's judgement of the command and of each shell
 * script it runs, every one a text of its own with the projects any
 * of them names held for it, joined by each program's script that
 * names a cloud program. Each file is read and judged as it stands
 * first ({@link scriptsStanding}), found as the gate found files
 * before it read any with its words ({@link placedAtFirst}), so that
 * what the readings with words spend of the budget, `reading`
 * characters, takes nothing from it; what is found in a program's
 * file then stands, and one nothing was found in is judged again
 * beside the projects named since. What a text runs as it stands
 * is read as main read it from a sum as large again, and as the
 * readings since have it from another, each spent again every time
 * the text is followed ({@link paidEach}). Placing what a text runs
 * in the folders it is run from is paid for from a like sum of its
 * own. A
 * shell script is then judged as its words make it. As it
 * stands counts where a filled reading hides a grave call of it
 * ({@link hides}), or there is none, or main's reading made a run
 * of it that no reading since made, from the same text read in the
 * same folder, in the folder main ran it in and with the same words
 * ({@link runMade}), or that a reading with a run's words parted
 * from ({@link alike}), or ran it from a file so lost, so that a
 * run main found and they lost is recorded as main recorded it,
 * whatever other run of the file they reached; and where a run's words weren't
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
	// A text is read once for its steps, and filled once for the same
	// words: what is read is paid for, and what is kept is not again.
	const read1 = new Map<string, Steps>();
	const steps = (text: string): Steps => {
		const known = read1.get(text) ?? stepsOf(text, budget);
		read1.set(text, known);
		return known;
	};
	const filled1 = new Map<string, Map<string, string | undefined>>();
	const fills: Fills = (text, words) => {
		if (words.length === 0) return text;
		const by = filled1.get(text) ?? new Map<string, string | undefined>();
		filled1.set(text, by);
		const key = words.join("\0");
		if (by.has(key)) return by.get(key);
		// Filling a file in walks it whole, so it is paid for as read.
		spend(budget, text.length);
		const made = handed(text, words, budget);
		by.set(key, made);
		return made;
	};
	// What a text runs is placed in each folder it is run from, which
	// is paid for apart: a reading with no words is placed when the
	// words of others have spent the reading.
	const placing = { left: reading };
	// Each run main's reading made of a file, by the path as main
	// wrote it; the files so written, by their paths; each run a
	// reading since made, by the file's path; and those of them made
	// as a file stands that a reading of it with words parted from.
	// A run is told by the number of the text that made it and the
	// folders (runMade), so that a run main made from one text read
	// in one folder is found since only from that text read there.
	const runners = new Map<string, number>();
	const runner = (text: string): number => {
		const known = runners.get(text) ?? runners.size;
		runners.set(text, known);
		return known;
	};
	const ran = new Map<number, Set<string>>();
	const written = new Map<string, Set<number>>();
	const since = new Map<string, Set<string>>();
	const unmet = new Map<string, Set<string>>();
	const asMainRan = (runs: FirstRun[]): FirstRun[] => {
		for (const { run, as } of runs) {
			const known = written.get(run.path) ?? new Set<number>();
			written.set(run.path, known.add(as));
		}
		return runs;
	};
	const ranSince = (run: ScriptRun, from: number, folder: string): void => {
		namedBy(since, run.path).add(runMade(from, folder, run));
	};
	const parted: Parted = (text, folder, runs) => {
		const number = runner(text);
		for (const run of runs)
			namedBy(unmet, run.path).add(runMade(number, folder, run));
	};
	const runsOf: RunsOf = (text, folder, by) => {
		// The text's number is found once, not for each run of it.
		const from = runner(text);
		return placed(steps(text), folder, placing).map((one) => {
			ranSince(one, from, folder);
			const run = by === undefined ? one : sourcedBy(by, one);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placing, wordsLength(run.args));
			return run;
		});
	};
	const judge = (text: string, beside: readonly string[]) =>
		withinBudget(() =>
			judgeProductionCloud(text, { ...judgement, budget }, beside),
		);
	// Each file once as it stands, read and judged before any is read
	// with its words: what those readings spend takes nothing from it.
	// The command's own steps are read as the command is, unpaid.
	const typed = stepsOf(command);
	// Main's reading of each text is paid for from a sum of its own,
	// as much as main had: what the readings main didn't make spend,
	// or are too spent to find, takes no file from what main found.
	const asMain = { left: reading };
	const mainSteps = paidEach(asMain, (text) => stepsAsMain(text, asMain));
	// The other readings' steps are followed from a like sum.
	const aside = { left: reading };
	const besideSteps = paidEach(aside, (text) => {
		const before = budget.left;
		const known = steps(text);
		spend(aside, before - budget.left);
		return known;
	});
	const spellings = new Spellings();
	const firstRuns = asMainRan(
		placedAtFirst(
			stepsAsMain(command),
			typed,
			spellings.start,
			spellings,
			ran,
			runner(command),
		),
	);
	const first = scriptsStanding(firstRuns, read, (text, from) =>
		asMainRan(
			placedAtFirst(
				mainSteps(text),
				withinBudget(() => besideSteps(text)) ?? [],
				from,
				spellings,
				ran,
				runner(text),
			),
		),
	);
	const besideFirst = namedProjects(
		[command, ...Array.from(first.shell.values(), ({ text }) => text)].join(
			"\n",
		),
		judgement.projects,
	);
	const stood = new Map<string, ProductionFindings | null>();
	for (const { text } of first.shell.values()) {
		const judged = judge(text, besideFirst);
		if (judged !== undefined) stood.set(text, judged);
	}
	// A program's file among them is judged here too, and what is
	// found in it stands whatever is read after.
	const early = new Map<string, ProductionFindings[]>();
	for (const { run, text } of first.programs.values())
		early.set(
			run.path,
			programFindings(run, text, besideFirst, judgement, budget),
		);
	const ownRuns = withinBudget(() => placed(typed, "", placing));
	for (const run of ownRuns ?? []) ranSince(run, runner(command), "");
	const scripts = scriptsRead(
		ownRuns ?? firstRuns.map(({ run }) => run),
		read,
		fills,
		runsOf,
		parted,
		first,
	);
	// Past the sum the command's own runs aren't all placed, so no file
	// is known by every word it is run with.
	if (ownRuns === undefined)
		for (const path of scripts.stands.keys()) {
			scripts.unfilled.add(path);
			leftUnread(scripts.unread, path);
		}
	// Each text once: many readings may make the same one.
	const texts = new Set([
		command,
		...scripts.shell.map(({ text }) => text),
		...Array.from(scripts.stands.values(), ({ text }) => text),
	]);
	const named = namedProjects([...texts].join("\n"), judgement.projects);
	// A project the words name beside has each text judged again for it.
	const once = new Map(named.length === besideFirst.length ? stood : []);
	const judged = (text: string): ProductionFindings | null | undefined => {
		const known = once.get(text);
		if (known !== undefined || once.has(text)) return known;
		const now = judge(text, named);
		if (now !== undefined) once.set(text, now);
		return now;
	};
	// Each program's file once, by its path, however often it is run.
	const programs = new Map(
		[...first.programs.values(), ...scripts.programs].map((one) => [
			one.run.path,
			one,
		]),
	);
	// What a text was found to do once, however many readings make it.
	const all = new Set<ProductionFindings>();
	const graveIn = new Set<string>();
	const found = (run: ScriptRun, ...ones: ProductionFindings[]): void => {
		for (const one of ones) all.add(one);
		if (ones.some((one) => one.grave.length > 0)) graveIn.add(run.path);
	};
	const own = judgeProductionCloud(command, judgement, named);
	if (own !== null) all.add(own);
	// The grave calls each filling of a file found, each filling once.
	const filled = new Map<string, Set<readonly string[]>>();
	for (const { run, text } of scripts.shell) {
		const made = judged(text);
		if (made === undefined) {
			// Words read and not judged are as words not filled in.
			scripts.unfilled.add(run.path);
			leftUnread(scripts.unread, run.path);
			continue;
		}
		const graves = filled.get(run.path) ?? new Set<readonly string[]>();
		filled.set(run.path, graves.add(made?.grave ?? []));
		if (made !== null) found(run, made);
	}
	// A file main's reading ran in a way no reading since ran it, or
	// only one a reading with words parted from, is lost: that run's
	// words were read in it by none of them. What main's reading of a
	// lost file ran is lost with it, as no reading since ran it from
	// there either.
	const lost = new Set(
		[...written]
			.filter(([path, spelled]) =>
				[...spelled].some((as) =>
					[...(ran.get(as) ?? [])].some(
						(made) =>
							since.get(path)?.has(made) !== true ||
							unmet.get(path)?.has(made) === true,
					),
				),
			)
			.map(([path]) => path),
	);
	// The set is walked as it grows, each path once.
	for (const path of lost)
		for (const named of first.names.get(path) ?? []) lost.add(named);
	for (const [path, { run, text }] of scripts.stands) {
		const now = judged(text);
		// Past the budget it stands as it was first judged, where it was,
		// without the projects only a file's words name.
		const stands = now === undefined ? stood.get(text) : now;
		const unfilled = scripts.unfilled.has(path);
		const whole = scripts.shell.some(
			(one) => one.run.path === path && one.text === text,
		);
		if (stands === undefined) programs.set(path, { run, text });
		else if (stands === null || (!unfilled && whole)) continue;
		else if (unfilled)
			found(run, { ...stands, grave: [...stands.grave, ...stands.writes] });
		else if (
			// A lost file is found as it stands, as main found it.
			lost.has(path) ||
			[...(filled.get(path) ?? [[]])].some((grave) =>
				hides(grave, stands.grave),
			)
		)
			found(run, stands);
	}
	// What a program's file was found to do at first stands; one
	// nothing was found in is judged beside every project named since.
	for (const { run, text } of programs.values()) {
		const known = early.get(run.path) ?? [];
		const now = () => programFindings(run, text, named, judgement, budget);
		found(run, ...(known.length > 0 ? known : now()));
	}
	if (all.size === 0) return null;
	const each = (pick: (one: ProductionFindings) => readonly string[]) => [
		...new Set([...all].flatMap(pick)),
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
	if (stands.length > filled.length) return true;
	const found = new Set(filled);
	return stands.some((call) => !call.includes("$") && !found.has(call));
}
