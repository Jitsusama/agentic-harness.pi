g='harness3/lib/core/internal/guardian/'
def sub(s, old, new, n=1):
    assert s.count(old)==n, (old[:70], s.count(old))
    return s.replace(old,new)
p=g+'cloud-script-steps.ts'; s=open(p).read()
s=sub(s,''' * be all `cd`s. A run only a guess makes ({@link guessed}) is kept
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
				const key = `${place}\\0${runKey(run)}`;
				if (!guess) sure.add(key);
				found.set(key, run);
			}
		}
	}
	for (const [key, run] of found) if (!sure.has(key)) guesses?.add(run);
	return [...found.values()];
}
''',''' * be all `cd`s. A reading that guesses ({@link guessed}) is paid for
 * from `beside` and left where that runs out, so it costs the rest
 * nothing, and a run only such a reading makes is kept in `guesses`.
 */
export function placed(
	steps: Steps,
	folder: string,
	budget?: ReadBudget,
	guesses?: Set<ScriptRun>,
	beside?: ReadBudget,
): ScriptRun[] {
	const found = new Map<string, ScriptRun>();
	const sure = new Set<string>();
	for (const reading of steps) {
		const guess = guessed(reading);
		const runs = guess
			? withinBudget(() => placedIn(reading, folder, beside))
			: placedIn(reading, folder, budget);
		for (const [key, run] of runs ?? []) {
			if (!guess) sure.add(key);
			found.set(key, run);
		}
	}
	for (const [key, run] of found) if (!sure.has(key)) guesses?.add(run);
	return [...found.values()];
}

/** The files one `reading` runs from `folder`, each by its place and words. */
function placedIn(
	reading: readonly Step[],
	folder: string,
	budget?: ReadBudget,
): [string, ScriptRun][] {
	const found: [string, ScriptRun][] = [];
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
			found.push([`${place}\\0${runKey(run)}`, run]);
		}
	}
	return found;
}
''')
s=sub(s,'''	type ShellWord,
	spend,
} from "./cloud-shell.ts";''','''	type ShellWord,
	spend,
	withinBudget,
} from "./cloud-shell.ts";''')
open(p,'w').write(s)
p=g+'cloud-scripts.ts'; s=open(p).read()
s=sub(s,'''		placed(steps(text, sumOf(guess)), folder, placingOf(guess), guesses).map(
			(one) => {
				const run = by === undefined ? one : sourcedBy(by, one);
				if (run !== one && guesses.has(one)) guesses.add(run);
				// Words handed on to a sourced file are paid for as its own are.
				if (run !== one) spend(placingOf(guess), wordsLength(run.args));
				return run;
			},
		);''','''		placed(
			steps(text, sumOf(guess)),
			folder,
			placingOf(guess),
			guesses,
			unsurePlacing,
		).map((one) => {
			const run = by === undefined ? one : sourcedBy(by, one);
			if (run !== one && guesses.has(one)) guesses.add(run);
			// Words handed on to a sourced file are paid for as its own are.
			if (run !== one) spend(placingOf(guess), wordsLength(run.args));
			return run;
		});''')
s=sub(s,'''	const ownRuns = withinBudget(() => placed(typed, "", placing, guesses));''','''	const ownRuns = withinBudget(() =>
		placed(typed, "", placing, guesses, unsurePlacing),
	);''')
open(p,'w').write(s)
