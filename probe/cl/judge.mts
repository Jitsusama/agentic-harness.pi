import { readFileSync } from "node:fs";
const dir = process.argv[2];
const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const c = JSON.parse(readFileSync("cl/cases.json", "utf8"));
const o: Record<string, number> = {};
for (const [k, s] of Object.entries(c)) { let n = -1; try { const j = judgeProductionCloud(s as string, judged); n = j ? j.writes.length : 0; } catch { n = -2; } o[k] = n; }
console.log(JSON.stringify(o));
