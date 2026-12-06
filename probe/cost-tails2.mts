const dir = process.argv[2];
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const cfg = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
for (const n of process.argv.slice(3).map(Number)) {
	for (const [what, line] of [["plain", "echo one two three four five"], ["quote", "echo 'one two"]] as const) {
		const script = `cat <<$(x)\n${Array(n).fill(line).join("\n")}\n`;
		const t = performance.now(); let r: unknown; try { r = judgeProductionCloud(script, cfg); } catch (e) { r = String(e).slice(0, 60); }
		console.log(dir, n, what, script.length, "chars", Math.round(performance.now() - t), "ms", r ? "asks" : "lets by");
	}
}
