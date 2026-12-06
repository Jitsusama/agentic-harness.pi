// cost-sent.mts DIRS...: how long the three clock rows' script takes, and whether a delete in its innermost text is found.
const DELETE = "gcloud projects delete acme-prod";
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const sent = (words: number, last = "") =>
	Array.from({ length: 8 }).reduce<string>(
		(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}" | sh`,
		`${"x ".repeat(words)}${last}`,
	);
for (const dir of process.argv.slice(2)) {
	const shell = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const gate = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const scripts = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const last of ["", `; ${DELETE}`]) {
		const script = sent(40_000, last);
		const time = (run: () => unknown) => { const from = performance.now(); const got = run(); return [Math.round(performance.now() - from), got] as const; };
		const [a, commands] = time(() => shell.shellCommands(script, 0, { left: 100 * script.length }));
		const [b, judged] = time(() => gate.judgeProductionCloud(script, { projects: PROJECTS }));
		const [c, withScripts] = time(() => scripts.judgeWithScripts(script, { projects: PROJECTS }, () => undefined));
		const said = (commands as any[]).filter((one) => one.words.map((w: any) => w.text).join(" ") === DELETE).length;
		console.log(dir, last ? "with a delete" : "plain", script.length, "chars |", a, "ms read, delete said", said, "|", b, "ms judged", JSON.stringify((judged as any)?.writes), "|", c, "ms with scripts", JSON.stringify((withScripts as any)?.writes));
	}
}
