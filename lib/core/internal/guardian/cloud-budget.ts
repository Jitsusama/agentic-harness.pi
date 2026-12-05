/**
 * How much of a stranger's words a reader may read before it stops,
 * and how that is paid for: the budget the readers in `cloud-shell.ts`
 * and the script files' in `cloud-scripts.ts` spend from.
 */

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
}

/** A reader's budget ran out before its script was read whole. */
export class ReadBudgetSpent extends Error {}

/** What `reads` finds, or nothing where its budget ran out first. */
export function withinBudget<Found>(reads: () => Found): Found | undefined {
	try {
		return reads();
	} catch (error) {
		if (error instanceof ReadBudgetSpent) return undefined;
		throw error;
	}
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
