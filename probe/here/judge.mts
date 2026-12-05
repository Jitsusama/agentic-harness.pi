import { readFileSync, writeFileSync } from "node:fs";
const [dir, cases, out] = process.argv.slice(2);
const { judgeProductionCloud } = await import(`../${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const rows = JSON.parse(readFileSync(cases, "utf8"));
const D = "gcloud projects delete acme-prod";
const res = rows.map((r: any) => {
  try { const j = judgeProductionCloud(r.script, judged); return { found: !!j && [...(j.writes ?? []), ...(j.grave ?? [])].some((c: string) => c.includes("projects delete")), n: j ? (j.writes ?? []).filter((c: string) => c === D).length : 0 }; }
  catch (e) { return { threw: String(e) }; }
});
writeFileSync(out, JSON.stringify(res));
console.log(dir, res.length, "judged;", res.filter((r: any) => r.found).length, "found;", res.filter((r: any) => r.threw).length, "threw");
