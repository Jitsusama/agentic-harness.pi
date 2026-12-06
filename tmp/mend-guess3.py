g='harness3/lib/core/internal/guardian/'
def sub(s, old, new, n=1):
    assert s.count(old)==n, (old[:70], s.count(old))
    return s.replace(old,new)
p=g+'cloud-script-steps.ts'; s=open(p).read()
s=sub(s,''' * all the rest, from that reading's sum. It is a `guess` where only
 * readings main never made run it ({@link guessed}).
 */''',''' * all the rest, from that reading's sum.
 */''')
s=sub(s,'''	readonly asBash: boolean;
	readonly guess: boolean;
}''','''	readonly asBash: boolean;
}''')
s=sub(s,''' * first reading that runs it, those that guess ({@link guessed})
 * after the rest: what they alone find is marked a `guess`.
 */''',''' * first reading that runs it.
 */''')
s=sub(s,'''	for (const guess of [false, true])
		for (const reading of steps.filter((one) => guessed(one) === guess))
			for (const one of foundAsMain(reading, folder, spellings, seen, true))
				found.push({ ...one, guess });
	return found;
''','''	for (const reading of steps)
		for (const one of foundAsMain(reading, folder, spellings, seen, true))
			found.push(one);
	return found;
''')
s=sub(s,'asBash: false, guess: false });','asBash: false });')
s=sub(s,''' * ({@link stepsApart}): a reading main never made, so what it alone
 * runs is a guess, which takes no place of what the others run.
 */''',''' * ({@link stepsApart}): a reading main never made, so what it alone
 * runs is a guess, which takes no place or sum of what the others run.
 */''')
open(p,'w').write(s)

p=g+'cloud-script-runs.ts'; s=open(p).read()
s=sub(s,'''/**
 * The runs a text names from a folder, the text read once for all;
 * as `by` runs them where it is given, a sourced one with its words.
 */
export type RunsOf = (
	text: string,
	folder: string,
	by?: ScriptRun,
) => ScriptRun[];''','''/**
 * The runs a text names from a folder, the text read once for all;
 * as `by` runs them where it is given, a sourced one with its words.
 * A text only a `guess` runs is read and placed from sums of its own.
 */
export type RunsOf = (
	text: string,
	folder: string,
	by?: ScriptRun,
	guess?: boolean,
) => ScriptRun[];''')
s=sub(s,'''/** A text as words make it, filled once for the same words. */
export type Fills = (
	text: string,
	words: readonly string[],
) => string | undefined;''','''/**
 * A text as words make it, filled once for the same words, one only
 * a `guess` runs from a sum of its own.
 */
export type Fills = (
	text: string,
	words: readonly string[],
	guess?: boolean,
) => string | undefined;''')
open(p,'w').write(s)

p=g+'cloud-scripts.ts'; s=open(p).read()
# phase 1 back to what it was
s=sub(s,'''	/** How many of the paths read, and of those looked for, only a guess found. */
	readonly guessed: { paths: number; looked: number };
''','')
s=sub(s,''' * for. What only a guess runs ({@link placedAtFirst}) is followed last of all,
 * among what all of those left, and counted for {@link scriptsRead}. A file
 * that can't be fetched, or whose path is longer than one may be, spends none
 * of the files read.''',''' * for. What only a guess runs ({@link guessed}) is left to {@link scriptsRead}.
 * A file that can't be fetched, or whose path is longer than one may be,
 * spends none of the files read.''')
s=sub(s,'''		guessed: { paths: 0, looked: 0 },
''','')
s=sub(s,'''	// reading as bash found, what is beside main's, and then guesses.
	const waits: FirstRun[][][] = [[], [], []];
	const turnOf = (one: FirstRun) =>
		one.guess ? 3 : one.beside ? 2 : one.asBash ? 1 : 0;''','''	// reading as bash found, and then what is beside main's.
	const waits: [FirstRun[][], FirstRun[][]] = [[], []];
	const turnOf = (one: FirstRun) => (one.beside ? 2 : one.asBash ? 1 : 0);''')
s=sub(s,'''	const followed = (starts: FirstRun[][] = [], turn = 0): void => {''','''	const followed = (starts: FirstRun[][], turn: 0 | 1 | 2): void => {''')
s=sub(s,'''				// A guess left here may yet be read: `scriptsRead` says if not.
				if (known === undefined && turn < 3) leftUnread(found.unread, run.path);''','''				if (known === undefined) leftUnread(found.unread, run.path);''')
s=sub(s,'''	// What the guesses' turn reads and looks for is counted apart after.
	const [paths, looked] = [found.paths.length, found.texts.size];
	followed(waits[2], 3);
	found.guessed.paths = found.paths.length - paths;
	found.guessed.looked = found.texts.size - looked;
''','')
# phase 2
s=sub(s,''' * program's. A run among `guesses`, which only a guess makes, and
 * each run its file makes, is counted apart from the rest in every
 * limit here, so that it keeps no file or reading from them.
 */''',''' * program's. A run among `guesses`, which only a guess makes, and
 * each run its file makes, is read here alone: it is counted apart
 * from the rest in every limit and paid for from sums of its own,
 * so that it keeps no file, reading or sum from them.
 */''')
s=sub(s,'''	// The paths read and looked for, the readings and those past the
	// depth: the guesses', and all the rest's.
	const unsure = { ...first.guessed, read: 0, again: 0 };
	const sure = {
		paths: first.paths.length - unsure.paths,
		looked: first.texts.size - unsure.looked,
		read: 0,
		again: 0,
	};''','''	// The paths read and looked for, the readings and those past the
	// depth: the guesses', and all the rest's.
	const unsure = { paths: 0, looked: 0, read: 0, again: 0 };
	const sure = { ...unsure, paths: first.paths.length, looked: looked.size };''')
s=sub(s,'''			const count = guesses.has(run) ? unsure : sure;''','''			const guess = guesses.has(run);
			const count = guess ? unsure : sure;''')
s=sub(s,'''				shell && !plain ? withinBudget(() => fills(stands, run.args)) : stands;''','''				shell && !plain
					? withinBudget(() => fills(stands, run.args, guess))
					: stands;''')
s=sub(s,'''				withinBudget(() => runsOf(text, run.folder, run));''','''				withinBudget(() => runsOf(text, run.folder, run, guess));''')
s=sub(s,'''			const bare = whole ? [] : withinBudget(() => runsOf(stands, run.folder));''','''			const bare = whole
				? []
				: withinBudget(() => runsOf(stands, run.folder, undefined, guess));''')
s=sub(s,'''				if (count === unsure) guesses.add(one);''','''				if (guess) guesses.add(one);''')
# judgedThrough
s=sub(s,'''	const steps = (text: string): Steps => {
		const known = read1.get(text) ?? stepsFor(text, budget);''','''	const steps = (text: string, sum = budget): Steps => {
		const known = read1.get(text) ?? stepsFor(text, sum);''')
s=sub(s,'''	const fills: Fills = (text, words) => {''','''	const fills: Fills = (text, words, guess) => {''')
s=sub(s,'''		spend(budget, text.length);
		const made = handed(text, words, budget);''','''		spend(sumOf(guess), text.length);
		const made = handed(text, words, sumOf(guess));''')
s=sub(s,'''	const placing = { left: reading };''','''	const placing = { left: reading };
	const placingOf = (guess?: boolean) => (guess ? unsurePlacing : placing);''')
s=sub(s,'''	const runsOf: RunsOf = (text, folder, by) =>
		placed(steps(text), folder, placing, guesses).map((one) => {
			const run = by === undefined ? one : sourcedBy(by, one);
			if (run !== one && guesses.has(one)) guesses.add(run);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placing, wordsLength(run.args));
			return run;
		});''','''	const runsOf: RunsOf = (text, folder, by, guess) =>
		placed(steps(text, sumOf(guess)), folder, placingOf(guess), guesses).map(
			(one) => {
				const run = by === undefined ? one : sourcedBy(by, one);
				if (run !== one && guesses.has(one)) guesses.add(run);
				// Words handed on to a sourced file are paid for as its own are.
				if (run !== one) spend(placingOf(guess), wordsLength(run.args));
				return run;
			},
		);''')
s=sub(s,'''	const judge = (text: string, beside: readonly string[]) => {
		const cut = cutShort(budget);''','''	const judge = (text: string, beside: readonly string[], sum = budget) => {
		const cut = cutShort(sum);''')
s=sub(s,'''		if (cutShort(budget) > cut) cutIn.add(text);''','''		if (cutShort(sum) > cut) cutIn.add(text);''')
s=sub(s,'''	const judged = (text: string): ProductionFindings | null | undefined => {''','''	const judged = (text: string, by: ScriptRun) => {''')
s=sub(s,'''		const now = judge(text, named);''','''		const now = judge(text, named, sumOf(guesses.has(by)));''')
s=sub(s,'''		const made = judged(text);''','''		const made = judged(text, run);''')
s=sub(s,'''		const now = judged(text);''','''		const now = judged(text, run);''')
s=sub(s,'''		const paid = spentIn.has(text) ? { left: -1 } : budget;''','''		const paid = spentIn.has(text) ? { left: -1 } : sumOf(guesses.has(run));''')
open(p,'w').write(s)
s=open(p).read()
s=sub(s,'''	const budget = { left: reading };
	let more = false;''','''	const budget = { left: reading };
	// What only a guess runs is read, filled and judged from a sum of
	// its own, and placed from another: it spends none of the rest's.
	const unsure = { left: reading };
	const unsurePlacing = { left: reading };
	const sumOf = (guess?: boolean) => (guess ? unsure : budget);
	let more = false;''')
s=sub(s,'''			judgeProductionCloud(text, { ...judgement, budget }, beside),
		);
		if (cutShort(sum) > cut) cutIn.add(text);''','''			judgeProductionCloud(text, { ...judgement, budget: sum }, beside),
		);
		if (cutShort(sum) > cut) cutIn.add(text);''')
s=sub(s,'''		return placedAtFirst(own, beside, from, spellings, asBash ? asBashToo : []);
	};''','''		// What only a guess runs is read with the words, never at first.
		const sure = beside.filter((one) => !guessed(one));
		return placedAtFirst(own, sure, from, spellings, asBash ? asBashToo : []);
	};''')
s=sub(s,'''	type FirstRun,
	LONGEST_PATH,''','''	type FirstRun,
	guessed,
	LONGEST_PATH,''')
open(p,'w').write(s)
