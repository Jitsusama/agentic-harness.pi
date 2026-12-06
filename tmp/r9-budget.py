p='lib/core/internal/guardian/cloud-read-budget.ts'
s=open(p).read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a[:60],s.count(a))
    s=s.replace(a,b)
rep(''' * readings made as bash has a dollar-quoted string are paid from.
 */
''',''' * readings made as bash has a dollar-quoted string are paid from.
 */

import type { ShellWord } from "./cloud-shell.ts";
''')
rep(''' * read spends its length here, and each command that hands a script on
 * its words. A reader given a budget stops with `ReadBudgetSpent`
''',''' * read spends its length here, each command that hands a script on
 * its words, and a text said again as it was read its commands. A
 * reader given a budget stops with `ReadBudgetSpent`
''')
rep('''/** Takes `cost` from a budget, where there is one, and stops past it. */''','''/**
 * What `reads` finds paid for from a sum of its own, as large as what
 * is left of `budget`, and what it cost; nothing where that sum ran
 * out. What is read beside a text's own reading is paid for so: the
 * text's own then costs `budget` what it did, and no more. A reading
 * as bash made under that sum is paid from the one `budget`'s are, so
 * one cut short there is counted where a caller looks.
 */
export function aside<Found>(
	budget: ReadBudget | undefined,
	reads: (sum?: ReadBudget) => Found,
): { found: Found | undefined; cost: number } {
	const sum = budget && { left: budget.left, asBash: paidAsBash(budget) };
	const found = withinBudget(() => reads(sum));
	return { found, cost: (budget?.left ?? 0) - (sum?.left ?? 0) };
}

/** How many characters `words` hold, with a space after each. */
export function lengthOf(words: readonly ShellWord[]): number {
	return words.reduce((sum, word) => sum + word.text.length + 1, 0);
}

/** Takes `cost` from a budget, where there is one, and stops past it. */''')
rep('''export function sumAsBash(
	budget: ReadBudget | undefined,
): ReadBudget | undefined {
	if (budget === undefined || paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}
''','''export function sumAsBash(
	budget: ReadBudget | undefined,
): ReadBudget | undefined {
	return budget && paidAsBash(budget);
}

function paidAsBash(budget: ReadBudget): AsBashBudget {
	if (paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}
''')
open(p,'w').write(s)
for p,a,b in [
 ('lib/core/internal/guardian/cloud-shell-hands.ts','from "./cloud-budget.ts";','from "./cloud-read-budget.ts";'),
 ('lib/core/internal/guardian/production-cloud-gate.ts','import { aside } from "./cloud-budget.ts";\n',''),
 ('lib/core/internal/guardian/production-cloud-gate.ts','import { readAsBash } from "./cloud-read-budget.ts";','import { aside, readAsBash } from "./cloud-read-budget.ts";'),
]:
    s=open(p).read(); assert s.count(a)==1,(p,a); open(p,'w').write(s.replace(a,b))
