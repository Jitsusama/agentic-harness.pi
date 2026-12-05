// asks.mts DIR CASES OUT: for each script, whether the guard asks at all (1), answers nothing (0) or throws (2).
import { readFileSync, writeFileSync } from "node:fs";
const [dir, cases, out] = process.argv.slice(2);
const { judgeProductionCloud } = await import(`../${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const rows = JSON.parse(readFileSync(cases, "utf8"));
const res = rows.map((r: any) => { try { return judgeProductionCloud(r.script, judged) === null ? 0 : 1; } catch { return 2; } });
writeFileSync(out, JSON.stringify(res));
console.log(dir, res.length, "judged;", res.filter((r: number) => r === 1).length, "asked;", res.filter((r: number) => r === 2).length, "threw");
