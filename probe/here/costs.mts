// costs.mts DIR CASES OUT: what main's readings of each script cost, from each of its two sums.
// On main's tree those are shellReadings; on the base's and the head's, mainReadings.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const [dir, cases, out] = process.argv.slice(2);
const g = `../${dir}/lib/core/internal/guardian`;
const has = (f: string) => existsSync(new URL(`${g}/${f}.ts`, import.meta.url));
const bud = await import(`${g}/${has("cloud-read-budget") ? "cloud-read-budget" : "cloud-shell"}.ts`);
const sh = await import(`${g}/${has("cloud-shell-readings") ? "cloud-shell-readings" : "cloud-shell"}.ts`);
const reads = sh.mainReadings ?? sh.shellReadings;
const rows = JSON.parse(readFileSync(cases, "utf8"));
const SUM = 200_000;
const res = rows.map((r: any) => {
  const b = { left: SUM };
  const ab = bud.sumAsBash(b);
  let n = "spent";
  try { n = String(reads(r.script, b).length); } catch (e) { if (!String(e).includes("more than may be read")) n = "THREW " + String(e); }
  return `${n} ${SUM - b.left} ${SUM - ab.left} ${bud.cutShort(b)}`;
});
writeFileSync(out, JSON.stringify(res));
console.log(dir, res.length, "read;", res.filter((r: string) => r.startsWith("THREW")).length, "threw;", res.filter((r: string) => r.startsWith("spent")).length, "spent");
