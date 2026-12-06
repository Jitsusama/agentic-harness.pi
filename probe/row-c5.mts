import { readFileSync } from "node:fs";
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const rows = JSON.parse(readFileSync(process.env.ROWS ?? "../.tmp/runs/c5.json", "utf8")) as Record<string, string>;
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const f = judgeProductionCloud(script, { projects: PROJECTS }) as { writes: string[]; grave?: string[] } | null;
		console.log(dir.padEnd(7), name.padEnd(10), f === null || f === undefined ? "null" : JSON.stringify({ w: f.writes, g: f.grave }).slice(0, 150));
	}
}
