// budget-far.mts DIR...: how many readings a text held farther has, by the budget it is read under.
const dirs = process.argv.slice(2);
const S = 'echo "${ (echo case x); }" "; echo in; "\n';
for (const d of dirs) {
	const { shellReadings } = await import(`./${d}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const { withinBudget } = await import(`./${d}/lib/core/internal/guardian/cloud-read-budget.ts`);
	const out: string[] = [];
	for (const n of [20, 40, 60, 80, 100, 120, 160, 1000]) {
		const budget = { left: n };
		let len = -1;
		try { len = withinBudget(() => shellReadings(S, budget)).length; } catch (e) { len = -9; }
		out.push(`${n}:${len}/${budget.left}`);
	}
	console.log(d, S.length, out.join(" "));
}
