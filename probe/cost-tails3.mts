const dir = process.argv[2];
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const cfg = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
for (const n of process.argv.slice(3).map(Number)) {
	for (const [what, line] of [["joined", "echo one two \\"], ["names", "cat <<$(x)"], ["open", "echo $( one"], ["hands", "bash -c 'echo one; echo two' \\"], ["plain", "echo one two"]] as const) {
		const script = `cat <<$(x)\n${Array(n).fill(line).join("\n")}\n`;
		const t = performance.now(); let r: unknown; try { r = judgeProductionCloud(script, cfg); } catch (e) { r = String(e).slice(0, 60); }
		const ms = Math.round(performance.now() - t);
		const budget = { left: 1e9 }; let spent = "threw"; try { shellReadings(script, budget); spent = String(1e9 - budget.left); } catch {}
		console.log(dir, n, what, script.length, "chars", ms, "ms", r ? "asks" : "lets by", "spent", spent);
	}
}
