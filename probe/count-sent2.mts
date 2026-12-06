const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const sent = (words: number) =>
	Array.from({ length: 8 }).reduce<string>(
		(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}" | sh`,
		"x ".repeat(words),
	);
for (const dir of process.argv.slice(2)) {
	const shell = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const gate = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const scripts = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const words of [40_000, 400]) {
		const script = sent(words);
		const budget = { left: 100 * script.length };
		let found: any[] = [];
		try { found = shell.shellCommands(script, 0, budget); } catch (e) { console.log(dir, "threw", String(e).slice(0, 60)); }
		const first: Record<string, number> = {};
		for (const one of found) { const w = one.words[0]?.text ?? ""; first[w] = (first[w] ?? 0) + 1; }
		const longest = Math.max(0, ...found.map((one: any) => one.words.length));
		console.log(dir, words, "chars", script.length, "| commands", found.length, JSON.stringify(first), "longest", longest, "| spent", 100 * script.length - budget.left, "| judge", JSON.stringify(gate.judgeProductionCloud(script, { projects: PROJECTS }) ?? null), "| scripts", JSON.stringify(scripts.judgeWithScripts(script, { projects: PROJECTS }, () => undefined) ?? null));
	}
}
