g='harness3/lib/core/internal/guardian/'
def sub(s, old, new, n=1):
    assert s.count(old)==n, (old[:70], s.count(old))
    return s.replace(old,new)
p=g+'cloud-script-steps.ts'; s=open(p).read()
s=sub(s,'''/** A command's steps in each reading of it, whatever folder it runs in. */
export type Steps = readonly (readonly Step[])[];
''','''/** A command's steps in each reading of it, whatever folder it runs in. */
export type Steps = readonly (readonly Step[])[];

/** The readings that hold commands read beside a text's own. */
const GUESSED = new WeakSet<readonly Step[]>();

/**
 * Whether `reading` holds commands read beside the text's own
 * ({@link stepsApart}): a reading main never made, so what it alone
 * runs is a guess, which takes no place of what the others run.
 */
export function guessed(reading: readonly Step[]): boolean {
	return GUESSED.has(reading);
}
''')
s=sub(s,'''		const whole = readings.filter((one) => one.all !== one.own);
		const all = [
			...readings.map((one) => one.own),
			...whole.map((one) => one.all),
		];
		return all.map((reading) => stepsIn(reading, known));
''','''		const own = readings.map((one) => stepsIn(one.own, known));
		const whole = readings
			.filter((one) => one.all !== one.own)
			.map((one) => stepsIn(one.all, known));
		for (const one of whole) GUESSED.add(one);
		return [...own, ...whole];
''')
s=sub(s,''' * length and that of each folder it is placed in, since a file may
 * be all `cd`s.
 */
export function placed(
	steps: Steps,
	folder: string,
	budget?: ReadBudget,
): ScriptRun[] {
	const found = new Map<string, ScriptRun>();
	for (const reading of steps) {
''',''' * length and that of each folder it is placed in, since a file may
 * be all `cd`s. A run only a guess makes ({@link guessed}) is kept
 * in `guesses` too.
 */
export function placed(
	steps: Steps,
	folder: string,
	budget?: ReadBudget,
	guesses?: Set<ScriptRun>,
): ScriptRun[] {
	const found = new Map<string, ScriptRun>();
	const sure = new Set<string>();
	for (const reading of steps) {
		const guess = guessed(reading);
''')
s=sub(s,'''				const run = { ...step.run, path, folder: place };
				found.set(`${place}\\0${runKey(run)}`, run);
			}
		}
	}
	return [...found.values()];
''','''				const run = { ...step.run, path, folder: place };
				const key = `${place}\\0${runKey(run)}`;
				if (!guess) sure.add(key);
				found.set(key, run);
			}
		}
	}
	for (const [key, run] of found) if (!sure.has(key)) guesses?.add(run);
	return [...found.values()];
''')
s=sub(s,''' * has a dollar-quoted string found it: main read such a file after
 * all the rest, from that reading's sum.
 */
export interface FirstRun {
	readonly run: ScriptRun;
	readonly as: number;
	readonly from: Place;
	readonly beside: boolean;
	readonly asBash: boolean;
}
''',''' * has a dollar-quoted string found it: main read such a file after
 * all the rest, from that reading's sum. It is a `guess` where only
 * readings main never made run it ({@link guessed}).
 */
export interface FirstRun {
	readonly run: ScriptRun;
	readonly as: number;
	readonly from: Place;
	readonly beside: boolean;
	readonly asBash: boolean;
	readonly guess: boolean;
}
''')
s=sub(s,''' * place of what main found. A path main wrote is found once, by the
 * first reading that runs it.
 */''',''' * place of what main found. A path main wrote is found once, by the
 * first reading that runs it, those that guess ({@link guessed})
 * after the rest: what they alone find is marked a `guess`.
 */''')
s=sub(s,'''	for (const reading of steps)
		for (const one of foundAsMain(reading, folder, spellings, seen, true))
			found.push(one);
	return found;
''','''	for (const guess of [false, true])
		for (const reading of steps.filter((one) => guessed(one) === guess))
			for (const one of foundAsMain(reading, folder, spellings, seen, true))
				found.push({ ...one, guess });
	return found;
''')
s=sub(s,'''			found.push({ run, as, from: place, beside, asBash: false });''','''			found.push({ run, as, from: place, beside, asBash: false, guess: false });''')
open(p,'w').write(s)

p=g+'cloud-scripts.ts'; s=open(p).read()
s=sub(s,'''	/** Each time main read a path as a shell's, in order: by its reading as bash, or not. */
	readonly reads: [string, boolean][];
}''','''	/** Each time main read a path as a shell's, in order: by its reading as bash, or not. */
	readonly reads: [string, boolean][];
	/** How many of the paths read, and of those looked for, only a guess found. */
	readonly guessed: { paths: number; looked: number };
}''')
s=sub(s,''' * followings left: nothing of it is looked for ahead of a path main looked
 * for. A file''',''' * followings left: nothing of it is looked for ahead of a path main looked
 * for. What only a guess runs ({@link placedAtFirst}) is followed last of all,
 * among as many paths, files and followings of its own, so that it takes none
 * of those: a quoted word a guess reads as runs keeps no file from being read.
 * A file''')
s=sub(s,'''		unread: [],
		reads: [],
	};
	// What waits its turn, by how deep it was found: what only main's
	// reading as bash found, and then what is beside main's.
	const waits: [FirstRun[][], FirstRun[][]] = [[], []];
	const turnOf = (one: FirstRun) => (one.beside ? 2 : one.asBash ? 1 : 0);
	// Each path looked for, as main wrote it.
	const tried = new Set<number>();
	let elsewhere = 0;
	const followed = (starts: FirstRun[][], turn: 0 | 1 | 2): void => {''','''		unread: [],
		reads: [],
		guessed: { paths: 0, looked: 0 },
	};
	// What waits its turn, by how deep it was found: what only main's
	// reading as bash found, what is beside main's, and then guesses.
	const waits: FirstRun[][][] = [[], [], []];
	const turnOf = (one: FirstRun) =>
		one.guess ? 3 : one.beside ? 2 : one.asBash ? 1 : 0;
	// Each path looked for, as main wrote it.
	const tried = new Set<number>();
	let elsewhere = 0;
	// What was looked for, read and followed before the guesses' turn.
	const sure = { tried: 0, paths: 0, elsewhere: 0, texts: 0 };
	const followed = (starts: FirstRun[][] = [], turn = 0): void => {''')
s=sub(s,'''			const full =
				tried.size >= MOST_TRIED ||
				(known === undefined
					? found.paths.length >= MOST_SCRIPTS
					: elsewhere >= MOST_ELSEWHERE);
			if (full) {
				if (known === undefined) leftUnread(found.unread, run.path);''','''			const full =
				tried.size - sure.tried >= MOST_TRIED ||
				(known === undefined
					? found.paths.length - sure.paths >= MOST_SCRIPTS
					: elsewhere - sure.elsewhere >= MOST_ELSEWHERE);
			if (full) {
				if (known === undefined) leftUnread(found.unread, run.path);''')
s=sub(s,'''	followed([[], runs], 0);
	followed(waits[0], 1);
	followed(waits[1], 2);
	return found;
''','''	followed([[], runs], 0);
	followed(waits[0], 1);
	followed(waits[1], 2);
	const { paths, texts } = found;
	Object.assign(sure, { tried: tried.size, paths: paths.length, elsewhere });
	sure.texts = texts.size;
	followed(waits[2], 3);
	found.guessed.paths = paths.length - sure.paths;
	found.guessed.looked = texts.size - sure.texts;
	return found;
''')
# scriptsRead
s=sub(s,''' * and where it runs out on a file not read as it stands, as a
 * program's.
 */
function scriptsRead(
	runs: ScriptRun[],
	read: ReadScript,
	fills: Fills,
	runsOf: RunsOf,
	runsNone: RunsNone,
	first: ScriptsStanding,
): ScriptsRead {''',''' * and where it runs out on a file not read as it stands, as a
 * program's. A run among `guesses`, which only a guess makes, and
 * each run its file makes, is counted apart from the rest in every
 * limit here, so that it keeps no file or reading from them.
 */
function scriptsRead(
	runs: ScriptRun[],
	read: ReadScript,
	fills: Fills,
	runsOf: RunsOf,
	runsNone: RunsNone,
	first: ScriptsStanding,
	guesses: Set<ScriptRun>,
): ScriptsRead {''')
s=sub(s,'''	const left = (path: string): void => leftUnread(found.unread, path);
	let again = 0;
	let level = runs;''','''	const left = (path: string): void => leftUnread(found.unread, path);
	// The paths read and looked for, the readings and those past the
	// depth: the guesses', and all the rest's.
	const unsure = { ...first.guessed, read: 0, again: 0 };
	const sure = {
		paths: first.paths.length - unsure.paths,
		looked: first.texts.size - unsure.looked,
		read: 0,
		again: 0,
	};
	let level = runs;''')
s=sub(s,'''		for (const run of level) {
			// A file read at first holds its place; one read here is known.''','''		for (const run of level) {
			const count = guesses.has(run) ? unsure : sure;
			// A file read at first holds its place; one read here is known.''')
s=sub(s,'''			const full = deep ? again >= MOST_READ_AGAIN : tried.size >= MOST_READ;
			const past = known
				? full
				: deep ||
					(!placed &&
						(found.paths.length >= MOST_SCRIPTS || looked.size >= MOST_TRIED));''','''			const full = deep
				? count.again >= MOST_READ_AGAIN
				: count.read >= MOST_READ;
			const past = known
				? full
				: deep ||
					(!placed &&
						(count.paths >= MOST_SCRIPTS || count.looked >= MOST_TRIED));''')
s=sub(s,'''			looked.add(run.path);
			const stands = texts.get(run.path) ?? read(run.path);
			if (stands === undefined) continue;
			texts.set(run.path, stands);
			tried.add(key);
			met.add(run.path);
			if (deep) again += 1;
			if (!placed) found.paths.push(run.path);''','''			if (!looked.has(run.path)) count.looked += 1;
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
			}''')
s=sub(s,'''			for (const one of within) {
				if (!deep) next.push(one);''','''			for (const one of within) {
				if (count === unsure) guesses.add(one);
				if (!deep) next.push(one);''')
s=sub(s,'''	const runsOf: RunsOf = (text, folder, by) =>
		placed(steps(text), folder, placing).map((one) => {
			const run = by === undefined ? one : sourcedBy(by, one);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placing, wordsLength(run.args));
			return run;
		});''','''	// The runs only a guess makes, which are counted apart.
	const guesses = new Set<ScriptRun>();
	const runsOf: RunsOf = (text, folder, by) =>
		placed(steps(text), folder, placing, guesses).map((one) => {
			const run = by === undefined ? one : sourcedBy(by, one);
			if (run !== one && guesses.has(one)) guesses.add(run);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placing, wordsLength(run.args));
			return run;
		});''')
s=sub(s,'''	const ownRuns = withinBudget(() => placed(typed, "", placing));''','''	const ownRuns = withinBudget(() => placed(typed, "", placing, guesses));
	for (const one of firstRuns) if (one.guess) guesses.add(one.run);''')
s=sub(s,'''		runsNone,
		first,
	);''','''		runsNone,
		first,
		guesses,
	);''')
open(p,'w').write(s)
