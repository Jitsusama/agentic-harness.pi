def patch(p, pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a[:50],s.count(a))
        s=s.replace(a,b)
    open(p,'w').write(s)
patch('lib/core/internal/guardian/cloud-read-budget.ts',[
 (''' * text's own then costs `budget` what it did, and no more. A reading
 * as bash made under that sum is paid from the one `budget`'s are, so
 * one cut short there is counted where a caller looks.
 */''',''' * text's own then costs `budget` what it did, and no more.
 */'''),
 ('''	const sum = budget && { left: budget.left, asBash: paidAsBash(budget) };''','''	const sum = budget && { left: budget.left };'''),
 ('''	return budget && paidAsBash(budget);
}

function paidAsBash(budget: ReadBudget): AsBashBudget {
	if (paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}
''','''	if (budget === undefined || paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}
'''),
])
patch('lib/core/internal/guardian/cloud-shell-readings.ts',[
 ('''		const own = withParted(how, alone, () =>
			shellCommands(script, 0, sum, alone, nonePast(true)),
		);
''','''		const own = shellCommands(script, 0, sum, alone, nonePast(true));
		how.parted ||= alone.parted;
'''),
 ('''/** What `reads` finds, `how` told whether `reading` parted even where it stops. */
function withParted<Found>(how: Reading, reading: Reading, reads: () => Found) {
	try {
		return reads();
	} finally {
		how.parted ||= reading.parted;
	}
}

''',''),
])
