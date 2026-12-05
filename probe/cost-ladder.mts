const bs = (n: number) => "\\".repeat(n);
const ladder = (levels: number, fill: number, most: number, quoted: boolean) => {
	let text = "x ".repeat(fill) + Array.from({ length: most }, (_, n) => `${bs(n + 1)}" `).join("");
	for (let j = levels - 1; j >= 0; j--) text = `${bs(2 ** j - 1)}\`${text}${bs(2 ** j - 1)}\``;
	return quoted ? `echo "${text}"` : `echo ${text}`;
};
for (const dir of process.argv.slice(2)) {
	const shell = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [levels, fill, most, quoted] of [[8, 3000, 127, true], [8, 3000, 127, false], [8, 3000, 255, true], [8, 0, 255, true], [7, 3000, 127, true], [8, 3000, 16, true]] as const) {
		const script = ladder(levels, fill, most, quoted);
		const budget = { left: 3e9 };
		let count = 0;
		try { for (const r of shell.shellReadings(script, budget)) count += (r.all ?? r).length + (r.own && r.own !== r.all ? r.own.length : 0); } catch (e) { count = -1; }
		const from = performance.now();
		judgeProductionCloud(script, { projects: [{ id: "acme-prod", number: "123456789012" }] });
		console.log(dir.split("/").pop(), JSON.stringify([levels, fill, most, quoted]), "len", script.length, "spend x", ((3e9 - budget.left) / script.length).toFixed(0), "commands", count, "judge ms", (performance.now() - from).toFixed(0));
	}
}
