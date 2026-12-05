import { readFileSync } from "node:fs";
const script = readFileSync(process.argv[2], "utf8");
for (const dir of process.argv.slice(3)) {
	const { judgeProductionCloud, cloudCallsFound } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const j = judgeProductionCloud(script, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
	console.log(dir, "|", j ? JSON.stringify(j.writes) : "null");
	try { const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`); for (const r of shellReadings(script)) console.log("   all:", JSON.stringify(r.all.map((c: any) => c.words.join(" ")).slice(0, 12)), "\n   own:", JSON.stringify(r.own?.map((c: any) => c.words.join(" ")).slice(0, 12))); } catch (e) { console.log("  ", String(e).slice(0, 80)); }
}
