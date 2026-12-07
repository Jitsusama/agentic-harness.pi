/**
 * How much reading a caller allows the production cloud gate, where
 * the words read are a stranger's, and the sum of its own that the
 * readings made as bash has a dollar-quoted string are paid from.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { ShellWord } from "./cloud-shell.ts";

/**
 * How much reading a caller allows, where the words read are a
 * stranger's. A script within a script is read again a level deeper,
 * so words chosen to nest cost far more than their length: each script
 * read spends its length here, each command that hands a script on
 * its words, and a text said again as it was read its commands. A
 * reader given a budget stops with `ReadBudgetSpent`
 * once it is spent; one given none reads on, as a session's guard does.
 */
export interface ReadBudget {
	left: number;
	/** What its readings as bash are paid from ({@link sumAsBash}). */
	asBash?: AsBashBudget;
	/** What its readings more are paid from ({@link readSooner}). */
	sooner?: ReadBudget;
}

/** What readings as bash are paid from, and how many it cut short. */
interface AsBashBudget extends ReadBudget {
	cut: number;
}

/** A reader's budget ran out before its script was read whole. */
export class ReadBudgetSpent extends Error {}

/** How many readings ran out of their sum under one caller. */
interface Tally {
	ranOut: number;
}

/**
 * The tally of the caller reading now, where one keeps one
 * ({@link tallied}): its own for as long as its reading runs, and
 * nobody's after, so no two callers share a count.
 */
const TALLIES = new AsyncLocalStorage<Tally>();

/**
 * What `reads` finds, or nothing where its budget ran out first,
 * which a caller that keeps a tally then hears of.
 */
export function withinBudget<Found>(reads: () => Found): Found | undefined {
	try {
		return reads();
	} catch (error) {
		if (!(error instanceof ReadBudgetSpent)) throw error;
		const tally = TALLIES.getStore();
		if (tally !== undefined) tally.ranOut += 1;
		return undefined;
	}
}

/**
 * What `reads` finds, and how many readings under it ran out of
 * their sum, whichever budget each was paid from. Most are left out
 * where they stand and said nowhere ({@link aside}), so a caller
 * that must know nothing was left out of what it read reads so. A
 * tally kept within another's counts for both, where the reading
 * ends by a throw too. The count is read as `reads` returns, so a
 * reading that goes on past that (a promise's) is heard by nobody.
 */
export function tallied<Found>(reads: () => Found): {
	found: Found;
	ranOut: number;
} {
	const outer = TALLIES.getStore();
	const tally = { ranOut: 0 };
	try {
		return { found: TALLIES.run(tally, reads), ranOut: tally.ranOut };
	} finally {
		if (outer !== undefined) outer.ranOut += tally.ranOut;
	}
}

/**
 * Tells the caller reading now that `count` readings ran out under
 * what it is handed: readings kept from an earlier making, said
 * again as they were made, are still without what was left out of
 * them then, and {@link tallied} heard of it only that once.
 */
export function ranOutBefore(count: number): void {
	const tally = TALLIES.getStore();
	if (tally !== undefined) tally.ranOut += count;
}

/**
 * What `reads` finds paid for from a sum of its own, as large as what
 * is left of `budget`, and what it cost; nothing where that sum ran
 * out. What is read beside a text's own reading is paid for so: the
 * text's own then costs `budget` what it did, and no more.
 */
export function aside<Found>(
	budget: ReadBudget | undefined,
	reads: (sum?: ReadBudget) => Found,
): { found: Found | undefined; cost: number } {
	const sum = budget && { left: budget.left };
	const found = withinBudget(() => reads(sum));
	return { found, cost: (budget?.left ?? 0) - (sum?.left ?? 0) };
}

/** How many characters `words` hold, with a space after each. */
export function lengthOf(words: readonly ShellWord[]): number {
	return words.reduce((sum, word) => sum + word.text.length + 1, 0);
}

/** Takes `cost` from a budget, where there is one, and stops past it. */
export function spend(budget: ReadBudget | undefined, cost: number): void {
	if (budget === undefined) return;
	budget.left -= cost;
	if (budget.left < 0) throw new ReadBudgetSpent("more than may be read");
}

function paysAsBash(budget: ReadBudget): budget is AsBashBudget {
	return "cut" in budget;
}

/**
 * The sum every reading as bash under `budget` is paid from, so that
 * none costs the readings made as ever their own and all of them cost
 * no more than those may: as large as `budget` stands when first
 * asked for, and itself for what is read from it.
 */
export function sumAsBash(
	budget: ReadBudget | undefined,
): ReadBudget | undefined {
	if (budget === undefined || paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}

/**
 * What `reads` finds, paid from the sum for readings as bash, or
 * nothing where that ran out, which `cutShort` then counts: a caller
 * that hears of it judges what was read as nobody's reading.
 */
export function readAsBash<Found>(
	budget: ReadBudget | undefined,
	reads: (sum: ReadBudget | undefined) => Found,
): Found | undefined {
	const sum = sumAsBash(budget);
	const found = withinBudget(() => reads(sum));
	if (found === undefined && sum !== undefined && paysAsBash(sum)) sum.cut += 1;
	return found;
}

/**
 * What `reads` finds, paid from a sum kept under `budget` for every
 * reading that ends a bracket where bash may: as large as `budget`
 * stands when it is first asked for, and nothing where it ran out.
 * Main made no such reading, so it costs no other reading its sum,
 * and one left out is counted nowhere.
 */
export function readSooner<Found>(
	budget: ReadBudget | undefined,
	reads: (sum: ReadBudget | undefined) => Found,
): Found | undefined {
	if (budget !== undefined) budget.sooner ??= { left: budget.left };
	return withinBudget(() => reads(budget?.sooner));
}

/**
 * The sum readings as bash under `budget` are paid from, which pays
 * for every reading of a file only such a reading led to.
 */
export function paidAsBash(budget: ReadBudget): ReadBudget {
	return sumAsBash(budget) ?? budget;
}

/**
 * What `reads` makes of a text, kept, and paid for from `sum`, and
 * from the sum its readings as bash have ({@link paidAsBash}), each
 * time it is asked for as it was the first: main read a file again,
 * and paid again, for each path it came to it by, so what is followed
 * for nothing is no more than main paid to follow. A `sum` that is
 * itself that of the readings as bash is one sum, and pays once.
 */
export function paidEach<Read>(
	sum: ReadBudget,
	reads: (text: string) => Read,
): (text: string) => Read {
	const known = new Map<string, { read: Read; cost: number; asBash: number }>();
	const bash = paidAsBash(sum);
	const one = bash === sum;
	return (text) => {
		const held = known.get(text);
		if (held !== undefined) {
			// One sum that can't pay for the whole reads it again, as main
			// read it: stopped past its own reading alone, its reading as
			// bash left out and counted.
			if (one && sum.left < held.cost) return reads(text);
			spend(sum, held.cost);
			// A reading as bash is left out past its sum, never stopped, and
			// is made only past its own, as main made it.
			if (!one) bash.left -= held.asBash;
			return held.read;
		}
		const before = sum.left;
		const asBash = bash.left;
		const read = reads(text);
		known.set(text, {
			read,
			cost: before - sum.left,
			asBash: asBash - bash.left,
		});
		return read;
	};
}

/** How many readings as bash under `budget` ran out and were left out. */
export function cutShort(budget: ReadBudget | undefined): number {
	const sum = sumAsBash(budget);
	return sum !== undefined && paysAsBash(sum) ? sum.cut : 0;
}

/**
 * The most reading one command's own words are given where a guard
 * judges them as they stand: a session's, before it runs them, and a
 * room's ask, before a person is shown it. Words that nest cost far
 * more than their length (a row of `eval` doubles with each), and
 * past this a guard says it has not read them whole rather than
 * reading on: about a second of reading.
 */
export const MOST_OWN_READING = 6_000_000;

/** What {@link readWithin} came to: what was found, or that not all was read. */
export type Within<Found> =
	| { readonly found: Found }
	| { readonly unread: true };

/**
 * What `reads` finds given `most` to read, or that it was not read
 * whole: its budget ran out, or a reading under it was left out
 * where its own sum ran out, one as bash or one beside
 * ({@link tallied} counts both). Either may hold the one call a
 * caller judges by, so neither is read as nothing found.
 */
export function readWithin<Found>(
	most: number,
	reads: (budget: ReadBudget) => Found,
): Within<Found> {
	const budget: ReadBudget = { left: most };
	const { found, ranOut } = tallied(() => withinBudget(() => reads(budget)));
	// Nothing ran out, so what was found is what `reads` gave.
	return ranOut > 0 ? { unread: true } : { found: found as Found };
}
