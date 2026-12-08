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
 * its words to a cloud program is judged by the call it makes, and as
 * it stands as well, as it was before its words were read. What a
 * file holds is fetched by the caller, so this stays pure. It is a
 * reader for a slip, not a boundary. It does not see: a path that holds
 * a variable or a substitution; a folder changed to by more than a
 * plain `cd DIR`; a script's words past a `shift` or inside a function,
 * which has its own;
 * a program found by name on `PATH`, or run through
 * a runner of its language (`uv run`, `npx`); a script fed on standard
 * input or to a runner (`xargs bash FILE`, `ssh host bash FILE`); a
 * file the command fetches or writes and then runs, which is judged as
 * it stood before; a script first met past {@link DEEPEST} deep or
 * {@link MOST_SCRIPTS} files, and what a file read again past that
 * depth runs; a program that keeps a grave word apart from its
 * cloud program's name; and one that reaches the cloud through a client
 * library rather than a cloud program.
 */

import { cutShort, paidAsBash, paidEach } from "./cloud-read-budget.ts";
import { programFindings } from "./cloud-script-programs.ts";
import {
	type Fills,
	joined,
	leftUnread,
	namedBy,
	type RunsNone,
	type RunsOf,
	readsAsShell,
	type ScriptedFindings,
	type ScriptsRead,
	type ScriptsStanding,
	sourcedBy,
	unreadAlone,
} from "./cloud-script-runs.ts";
import {
	type FirstRun,
	guessed,
	LONGEST_PATH,
	type Place,
	placed,
	placedAtFirst,
	runKey,
	type ScriptRun,
	Spellings,
	type Steps,
	stepsApart,
	stepsOfMain,
} from "./cloud-script-steps.ts";
import { handed, wordsLength } from "./cloud-script-words.ts";
import { type ReadBudget, spend, withinBudget } from "./cloud-shell.ts";
import {
	type CloudJudgement,
	judgeProductionCloud,
	namedProjects,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

export type { ScriptedFindings };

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

/**
 * Every script a command runs, and each a shell script among them runs, the
 * command's own `runs` first, as far as {@link DEEPEST} and {@link
 * MOST_SCRIPTS} files go: each file as it stands, with no word it is run with
 * filled in, found as main found files ({@link placedAtFirst}). A path is
 * looked for once as main wrote it, {@link MOST_TRIED} of them at most, and
 * what its file runs is followed from the folder it was first run in; one main
 * wrote otherwise is the same file fetched once and followed from its own
 * folder too, as main read it anew, {@link MOST_ELSEWHERE} times at most,
 * which is more than main read files again. What main's reading found is
 * followed through first, what only its reading as bash has a dollar-quoted
 * string led to after that, paid for from that reading's sum as main paid, and
 * what is `beside` it only then, with all it leads to, among the paths and
 * followings left: nothing of it is looked for ahead of a path main looked
 * for. What only a guess runs ({@link guessed}) is left to {@link scriptsRead}.
 * A file that can't be fetched, or whose path is longer than one may be,
 * spends none of the files read. Another program's file, and a shell's too
 * long to read within the budget, is kept as a program's. A path main's
 * reading named past a limit, whose file wasn't fetched, is kept as unread, as
 * main kept it; what else is past one is left to {@link scriptsRead} to say.
 */
function scriptsStanding(
	runs: FirstRun[],
	read: ReadScript,
	runsOf: (text: string, from: Place, asBash: boolean) => FirstRun[],
): ScriptsStanding {
	const found: ScriptsStanding = {
		paths: [],
		shell: new Map(),
		programs: new Map(),
		texts: new Map(),
		names: new Map(),
		unread: [],
		reads: [],
	};
	// What waits its turn, by how deep it was found: what only main's
	// reading as bash found, and then what is beside main's.
	const waits: [FirstRun[][], FirstRun[][]] = [[], []];
	const turnOf = (one: FirstRun) => (one.beside ? 2 : one.asBash ? 1 : 0);
	// Each path looked for, as main wrote it.
	const tried = new Set<number>();
	let elsewhere = 0;
	const followed = (starts: FirstRun[][], turn: 0 | 1 | 2): void => {
		// First in, first read, as main's queues were: all that waited,
		// the shallowest first, and only then what each of them runs.
		const queue = starts.flatMap((level, depth) =>
			level.map((one): [FirstRun, number] => [one, depth]),
		);
		for (const [one, depth] of queue) {
			const { run, as, from, beside: other } = one;
			const later = waits[turnOf(one) - 1];
			if (later !== undefined && turnOf(one) > turn) {
				later[depth] ??= [];
				later[depth]?.push(one);
				continue;
			}
			if (depth > DEEPEST) {
				// What main's reading runs past the depth, main named unread.
				if (!other && !tried.has(as) && found.texts.get(run.path) === undefined)
					leftUnread(found.unread, run.path);
				continue;
			}
			if (tried.has(as)) continue;
			// A file fetched before is followed from here too, and one
			// not looked for yet is one more of the files read.
			const known = found.texts.get(run.path);
			const full =
				tried.size >= MOST_TRIED ||
				(known === undefined
					? found.paths.length >= MOST_SCRIPTS
					: elsewhere >= MOST_ELSEWHERE);
			if (full) {
				if (known === undefined) leftUnread(found.unread, run.path);
				continue;
			}
			tried.add(as);
			if (known !== undefined) elsewhere += 1;
			const held =
				known ?? (run.path.length > LONGEST_PATH ? undefined : read(run.path));
			found.texts.set(run.path, held);
			if (held === undefined) continue;
			if (!found.paths.includes(run.path)) found.paths.push(run.path);
			const shell = readsAsShell(run, held);
			const within = shell
				? withinBudget(() => runsOf(held, from, turn === 1))
				: undefined;
			// Kept by its path each way it is read, however often it is followed.
			if (within === undefined) {
				// One main's sum ran out on while it was read, main named unread.
				if (shell) leftUnread(found.unread, run.path);
				found.programs.set(run.path, { run, text: held });
				continue;
			}
			found.reads.push([run.path, turn === 1]);
			found.shell.set(run.path, { run, text: held });
			const kept = namedBy(found.names, run.path);
			for (const named of within) {
				kept.add(named.run.path);
				queue.push([named, depth + 1]);
			}
		}
	};
	followed([[], runs], 0);
	followed(waits[0], 1);
	followed(waits[1], 2);
	return found;
}

/**
 * The files of `first`, which keep their places among the {@link
 * MOST_SCRIPTS}, read again as the words they are run with make them,
 * and the files those readings run. A shell's file run with other
 * words, or one that names a script and is run from another folder,
 * is read again, as far as {@link MOST_READ} readings, which keep no
 * file from its first, and {@link MOST_READ_AGAIN} more past the
 * depth; a program's is read once. A file that can't be fetched
 * spends none of the files read; one past a limit is kept as unread.
 * Past the depth no file is fetched: one read above is read once more
 * with the words it is run with there, as any reading is, and what
 * that reading runs isn't followed, a file among them not looked for
 * yet being kept as unread. A shell script is read as its words make
 * it (`fills`), which is paid for from the budget as a reading is,
 * once for the same words, and kept as it stands beside that; where a
 * run's words aren't filled in the file and each file it names is
 * kept as unfilled. The scripts a file names as it stands are read so
 * too, since a word filled in may hide one. Where
 * the budget runs out on a run's words the file is kept as unfilled,
 * and where it runs out on a file not read as it stands, as a
 * program's. A run among `guesses`, which only a guess makes, and
 * each run its file makes, is read here alone: it is counted apart
 * from the rest in every limit and paid for from a sum of its own,
 * so that it keeps no file, reading or sum from them.
 */
function scriptsRead(
	runs: ScriptRun[],
	read: ReadScript,
	fills: Fills,
	runsOf: RunsOf,
	runsNone: RunsNone,
	first: ScriptsStanding,
	guesses: Set<ScriptRun>,
): ScriptsRead {
	const found: ScriptsRead = {
		paths: [...first.paths],
		unread: [...first.unread],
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
	// that run nothing, so are alike anywhere.
	const names = first.names;
	const standing = new Set<ScriptRun>();
	const alone = new Set<string>();
	const left = (path: string): void => leftUnread(found.unread, path);
	// The paths read and looked for, the readings and those past the
	// depth: the guesses', and all the rest's.
	const unsure = { paths: 0, looked: 0, read: 0, again: 0 };
	const sure = { ...unsure, paths: first.paths.length, looked: looked.size };
	let level = runs;
	for (let depth = 1; level.length > 0; depth += 1) {
		const next: ScriptRun[] = [];
		const deep = depth > DEEPEST;
		for (const run of level) {
			const guess = guesses.has(run);
			const count = guess ? unsure : sure;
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
			const full = deep
				? count.again >= MOST_READ_AGAIN
				: count.read >= MOST_READ;
			const past = known
				? full
				: deep ||
					(!placed &&
						(count.paths >= MOST_SCRIPTS || count.looked >= MOST_TRIED));
			if (past) {
				left(run.path);
				if (known) found.unfilled.add(run.path);
				continue;
			}
			if (!looked.has(run.path)) count.looked += 1;
			looked.add(run.path);
			const stands = texts.get(run.path) ?? read(run.path);
			if (stands === undefined) continue;
			texts.set(run.path, stands);
			tried.add(key);
			count.read += 1;
			met.add(run.path);
			if (deep) count.again += 1;
			if (!placed) {
				found.paths.push(run.path);
				count.paths += 1;
			}
			const shell = readsAsShell(run, stands);
			const made =
				shell && !plain
					? withinBudget(() => fills(stands, run.args, guess))
					: stands;
			if (!shell) {
				found.programs.push({ run, text: stands });
				alone.add(mere);
				continue;
			}
			const follows = (text: string): ScriptRun[] | undefined =>
				withinBudget(() => runsOf(text, run.folder, run, guess));
			const filled = plain
				? []
				: made === undefined
					? undefined
					: follows(made);
			// As it stands too, from this folder: a word may hide a run.
			const whole = !plain && made === stands;
			const bare = whole
				? []
				: withinBudget(() => runsOf(stands, run.folder, undefined, guess));
			for (const one of bare ?? []) standing.add(one);
			const both = filled !== undefined && bare !== undefined;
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
			// A path too long to place is still run, from a nearer folder.
			if (both && runsNone(made ?? stands) && runsNone(stands)) alone.add(what);
			// One at a time: a file may name more runs than a call takes.
			// Past the depth what a reading runs isn't followed: a file
			// not looked for yet is left unread, the rest are let go.
			for (const one of within) {
				if (guess) guesses.add(one);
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
 * beside the projects named since. What a text runs as it stands is
 * read as main read it from a sum as large again, and as the readings
 * since have it from another, each spent again every time the text is
 * followed ({@link paidEach}). Placing what a text runs in the
 * folders it is run from is paid for from a like sum of its own. A
 * shell script is then judged as its words make it, which only adds
 * to what it does as it stands: that counts whatever the words make
 * of it, as main counted it, since no reading here knows the words
 * a file is handed surely enough to leave out what main recorded.
 * Where a run's words weren't filled in, or weren't judged within
 * the budget, every change the file makes as it stands is grave,
 * since the words left out may make it so. A shell script too long
 * to judge as it stands within the budget is judged as a program's,
 * as is one a reading as bash of which was cut short. Null as the
 * gate's is, but where files went unread: those, and nothing found.
 *
 * All of that is judged as ever first, following no file that only a reading
 * as bash runs, so that none takes a place, a sum or a turn from the files the
 * readings made as ever find. Where such a reading runs a file by steps none
 * of those takes, all of it is judged once more from sums of its own with
 * those files too, read in main's order, and what that finds is added.
 *
 * A reading main never made ({@link stepsApart}'s `late`) is followed in
 * neither: one that ends a bracket sooner may run for sure what main read
 * as a guess, and so move it and all its file runs among the files that
 * are sure, where a place may be left for none of them. Where one runs a
 * file by steps none of the others takes, all is judged a third time with
 * the late readings too, which only adds.
 *
 * And all of that is judged with no guess first ({@link guessed}): no
 * reading that holds commands read beside a text's own is followed, so
 * none has a key, a count, a sum or a turn to take from the rest. Where
 * one takes steps no other does, all is judged once more with them, and
 * so once more with those of the lines below a name, which only adds.
 */
export function judgeWithScripts(
	command: string,
	judgement: CloudJudgement,
	read: ReadScript,
	reading = MOST_READING,
): ScriptedFindings | null {
	if (judgement.projects.length === 0) return null;
	const each = (guessing: number) => {
		const judged = (asBash: boolean, late = false) =>
			judgedThrough(command, judgement, read, reading, asBash, guessing, late);
		const asEver = judged(false);
		const made = asEver.more ? [asEver, judged(true)] : [asEver];
		if (made.some((one) => one.later)) made.push(judged(true, true));
		const found = made.map((one) => one.found).reduce(joined);
		const none = made.map((one) => one.none ?? null).reduce(joined);
		return { found, none, leftOut: made.some((one) => one.leftOut) };
	};
	const sure = each(0);
	const main = sure.leftOut ? [each(1)] : [];
	const all = [sure, ...main, ...(main[0]?.leftOut ? [each(2)] : [])];
	const found = all.map((one) => one.found).reduce(joined);
	return found ?? all.map((one) => one.none).reduce(joined);
}

/** One judgement of {@link judgedThrough}: what it left out, or left unread. */
interface Judged {
	readonly found: ScriptedFindings | null;
	readonly more: boolean;
	readonly leftOut: boolean;
	readonly later: boolean;
	readonly none?: ScriptedFindings | null;
}

/**
 * {@link judgeWithScripts}'s judgement with the files one kind of
 * reading finds: those made as ever, or with `asBash` those made as
 * bash has a dollar-quoted string too, which stand first among the
 * readings beside main's, main's so made before the rest, as main
 * follows what that runs before all else its own reading doesn't
 * run ({@link stepsApart}). `more` says whether a reading
 * as bash left out ran a file by steps none of the others takes.
 * No reading that guesses past `guessing` is among them ({@link guessed}),
 * and `leftOut` says whether one that takes steps of its own was. The
 * readings main never made are among those as bash only with `late`, and
 * `later` says whether one left out ran a file by steps of its own.
 */
function judgedThrough(
	command: string,
	judgement: CloudJudgement,
	read: ReadScript,
	reading: number,
	asBash: boolean,
	guessing: number,
	late: boolean,
): Judged {
	const budget = { left: reading };
	// What only a guess runs is read, filled, placed and judged from
	// one sum of its own: it spends none of the rest's.
	const unsure = { left: reading };
	const sumOf = (guess?: boolean) => (guess ? unsure : budget);
	let more = false;
	let leftOut = false;
	let later = false;
	const runs = (one: Steps[number]) => one.some((step) => "run" in step);
	// Without the guesses that take steps of their own, and whether
	// one was so left out; without the late readings too, but with
	// `late`, and whether a sure one of those takes steps of its own.
	const sureOf = (made: ReturnType<typeof stepsApart>) => {
		const key = (one: Steps[number]) => JSON.stringify(one);
		const sure = (steps: Steps) =>
			steps.filter((one) => guessed(one) <= guessing);
		const keys = (steps: Steps) => new Set(sure(steps).map(key));
		// A guess stays where a sure reading takes its steps: it adds
		// no run, and stands where main had it, in each judgement.
		const taken = keys([...made.asEver, ...made.asBash, ...made.late]);
		const kept = (steps: Steps) => {
			const stay = steps.filter(
				(one) => guessed(one) <= guessing || taken.has(key(one)),
			);
			leftOut ||= stay.length < steps.length;
			return stay;
		};
		const here = keys([...made.asEver, ...made.asBash]);
		later ||= sure(made.late).some((one) => runs(one) && !here.has(key(one)));
		kept(made.late);
		// A late guess stays nowhere: what takes its steps is judged
		// with the late, and it would stand before the rest of them.
		const lates = late ? sure(made.late) : [];
		const asBash = [...kept(made.asBash), ...lates];
		return { asEver: kept(made.asEver), asBash };
	};
	const stepsFor = (text: string, sum?: ReadBudget): Steps => {
		const apart = sureOf(stepsApart(text, sum));
		if (asBash) return [...apart.asBash, ...apart.asEver];
		// One that runs a file, by steps no reading as ever takes.
		const taken = new Set(apart.asEver.map((one) => JSON.stringify(one)));
		more ||= apart.asBash.some(
			(one) => runs(one) && !taken.has(JSON.stringify(one)),
		);
		return apart.asEver;
	};
	// A text is read once for its steps, and filled once for the same
	// words: what is read is paid for, and what is kept is not again.
	const read1 = new Map<string, Steps>();
	const steps = (text: string, sum = budget): Steps => {
		const known = read1.get(text) ?? stepsFor(text, sum);
		read1.set(text, known);
		return known;
	};
	const filled1 = new Map<string, Map<string, string | undefined>>();
	const fills: Fills = (text, words, guess) => {
		if (words.length === 0) return text;
		const by = filled1.get(text) ?? new Map<string, string | undefined>();
		filled1.set(text, by);
		const key = words.join("\0");
		if (by.has(key)) return by.get(key);
		// Filling a file in walks it whole, so it is paid for as read.
		spend(sumOf(guess), text.length);
		const made = handed(text, words, sumOf(guess));
		by.set(key, made);
		return made;
	};
	// What a text runs is placed in each folder it is run from, which
	// is paid for apart: a reading with no words is placed when the
	// words of others have spent the reading.
	const placing = { left: reading };
	const placingOf = (guess?: boolean) => (guess ? unsure : placing);
	const spellings = new Spellings();
	// The runs only a guess makes, which are counted apart.
	const guesses = new Set<ScriptRun>();
	const runsOf: RunsOf = (text, folder, by, guess) =>
		placed(
			steps(text, sumOf(guess)),
			folder,
			placingOf(guess),
			guesses,
			unsure,
		).map((one) => {
			const run = by === undefined ? one : sourcedBy(by, one);
			if (run !== one && guesses.has(one)) guesses.add(run);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placingOf(guess), wordsLength(run.args));
			return run;
		});
	// Texts nobody read whole: a reading as bash of one was cut short
	// while it was judged, or main's sum ran out on it (`spentIn`),
	// and then no other sum reads its words for main.
	const cutIn = new Set<string>();
	const spentIn = new Set<string>();
	const judge = (text: string, beside: readonly string[], sum = budget) => {
		const cut = cutShort(sum);
		const judged = withinBudget(() =>
			judgeProductionCloud(text, { ...judgement, budget: sum }, beside),
		);
		if (cutShort(sum) > cut) cutIn.add(text);
		return judged;
	};
	// Each file once as it stands, read and judged before any is read
	// with its words: what those readings spend takes nothing from it.
	// The command's own steps are read as the command is, unpaid.
	const typed = stepsFor(command);
	// Main's readings of each text, its own and that as bash, are
	// paid for from a sum of their own, as much as main had: what the
	// readings main didn't make spend, or are too spent to find,
	// takes no file from what main found.
	const asMain: ReadBudget = { left: reading };
	const mainSteps = paidEach(asMain, (text) => stepsOfMain(text, asMain));
	// A file only main's reading as bash led to is read from that
	// reading's sum, as main read it.
	const asMainAsBash = paidAsBash(asMain);
	const mainStepsAsBash = paidEach(asMainAsBash, (text) =>
		stepsOfMain(text, asMainAsBash),
	);
	// Judged as ever, no file only that reading runs is read, which
	// would take a place from those the readings as ever find: all
	// is judged once more with them, read in main's order.
	const placedOf = (
		[own = [], ...asBashToo]: Steps,
		beside: Steps,
		from: Place,
	) => {
		more ||= asBashToo.some(
			(one) => runs(one) && JSON.stringify(one) !== JSON.stringify(own),
		);
		// What only a guess runs is read with the words, never at first.
		const sure = beside.filter((one) => !guessed(one));
		return placedAtFirst(own, sure, from, spellings, asBash ? asBashToo : []);
	};
	// The other readings' steps are followed from a like sum.
	const aside = { left: reading };
	const besideSteps = paidEach(aside, (text) => {
		const before = budget.left;
		const known = steps(text);
		spend(aside, before - budget.left);
		return known;
	});
	const firstRuns = placedOf(stepsOfMain(command), typed, spellings.start);
	const first = scriptsStanding(firstRuns, read, (text, from, asBashToo) =>
		placedOf(
			(asBashToo ? mainStepsAsBash : mainSteps)(text),
			withinBudget(() => besideSteps(text)) ?? [],
			from,
		),
	);
	const besideFirst = namedProjects(
		[command, ...Array.from(first.shell.values(), ({ text }) => text)].join(
			"\n",
		),
		judgement.projects,
	);
	// Main judged each by its own readings alone: so here, from a sum as
	// large that pays nothing else. Main's had paid for the files too.
	const mains: ReadBudget = { left: reading };
	const mainsAsBash = paidAsBash(mains);
	let past = mainsAsBash.left;
	const asMainJudged = (text: string, paid: ReadBudget) =>
		withinBudget(() =>
			judgeProductionCloud(
				text,
				{ ...judgement, budget: paid, asMain: true },
				besideFirst,
			),
		);
	// Main's one sum paid for reading the files, then for judging each.
	// What both leave of it here is no more than main had, so a file it ran
	// out on is named unread and judged by its words too, whatever is found.
	const mainsLeft = () => asMain.left - (reading - mains.left);
	// Its readings as bash had one sum likewise: what the files' steps
	// left of it, less the judging's. One read so past it was cut on main.
	const mainsLeftAsBash = () =>
		asMainAsBash.left - (reading - mainsAsBash.left);
	const stood = new Map<string, ProductionFindings | null>();
	// What main found in each as it stands, under each name it is read by.
	const mainsFound = new Map<string, ProductionFindings[]>();
	const kept = (text: string, one?: ProductionFindings | null) =>
		one && mainsFound.set(text, [...(mainsFound.get(text) ?? []), one]);
	// Main judged a file each time it read it, under each spelling and in
	// each reading's turn: so here, a reading as bash's from that one's sum.
	const judgedHere = new Set<string>();
	for (const [path, led] of first.reads) {
		const text = first.shell.get(path)?.text ?? "";
		const paid = mainsAsBash.left;
		// `past` pays each reading as bash; a led file, one those past main's sum left whole.
		if (!led) mainsAsBash.left = past;
		const mainsOwn = asMainJudged(text, led ? mainsAsBash : mains);
		kept(text, mainsOwn);
		past -= (led ? paid : past) - mainsAsBash.left;
		if (!led && mainsLeft() < 0) mainsAsBash.left = paid;
		const cut = mainsAsBash.left < paid && mainsLeftAsBash() < 0;
		if (mainsLeft() < 0) spentIn.add(text);
		if (spentIn.has(text) || cut) cutIn.add(text);
		if (judgedHere.has(path)) continue;
		judgedHere.add(path);
		const judged = judge(text, besideFirst) ?? mainsOwn;
		if (judged !== undefined) stood.set(text, judged);
	}
	// A program's file among them is judged here from what that left, and stands.
	const left = { left: mainsLeft() };
	const early = new Map<string, ProductionFindings[]>();
	for (const { run, text } of first.programs.values())
		early.set(
			run.path,
			programFindings(run, text, besideFirst, judgement, left),
		);
	const ownRuns = withinBudget(() =>
		placed(typed, "", placing, guesses, unsure),
	);
	// The steps asked about are those `runsOf` placed, read already.
	const runsNone = (text: string): boolean =>
		steps(text).every((reading) => reading.every((step) => !("run" in step)));
	const scripts = scriptsRead(
		ownRuns ?? firstRuns.map(({ run }) => run),
		read,
		fills,
		runsOf,
		runsNone,
		first,
		guesses,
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
	const judged = (text: string, by: ScriptRun) => {
		const known = once.get(text);
		if (known !== undefined || once.has(text)) return known;
		const now = judge(text, named, sumOf(guesses.has(by)));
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
	for (const { run, text } of scripts.shell) {
		const made = judged(text, run);
		if (made === undefined) {
			// Words read and not judged are as words not filled in.
			scripts.unfilled.add(run.path);
			leftUnread(scripts.unread, run.path);
			continue;
		}
		if (made !== null) found(run, made);
	}
	for (const [path, { run, text }] of scripts.stands) {
		found(run, ...(mainsFound.get(text) ?? []));
		const now = judged(text, run);
		// Past the budget it stands as it was first judged, where it was,
		// without the projects only a file's words name.
		const stands = now === undefined ? stood.get(text) : now;
		if (stands === undefined) programs.set(path, { run, text });
		else if (stands === null) continue;
		else if (scripts.unfilled.has(path))
			found(run, { ...stands, grave: [...stands.grave, ...stands.writes] });
		// As it stands too, as main found it, whatever its words make it.
		else found(run, stands);
	}
	// Cut short, nobody read it whole: it is judged by its words too.
	for (const { run, text } of [...scripts.shell, ...scripts.stands.values()])
		if (cutIn.has(text)) {
			programs.set(run.path, { run, text });
			leftUnread(scripts.unread, run.path);
		}
	// What a program's file was found to do at first stands; one
	// nothing was found in is judged beside every project named since.
	for (const { run, text } of programs.values()) {
		const known = early.get(run.path) ?? [];
		const paid = spentIn.has(text) ? { left: -1 } : sumOf(guesses.has(run));
		const now = () => programFindings(run, text, named, judgement, paid);
		found(run, ...(known.length > 0 ? known : now()));
	}
	const none = unreadAlone(command, scripts);
	if (all.size === 0) return { found: null, none, more, leftOut, later };
	const each = (pick: (one: ProductionFindings) => readonly string[]) => [
		...new Set([...all].flatMap(pick)),
	];
	const whole = {
		command,
		projects: each((one) => one.projects),
		pointed: each((one) => one.pointed),
		writes: each((one) => one.writes),
		grave: each((one) => one.grave),
		scripts: scripts.paths,
		unread: scripts.unread,
		graveIn: [...graveIn],
	};
	return { found: whole, more, leftOut, later };
}
