// asks-file.mts DIR CASES OUT: each script as the file `t.sh` run by `bash t.sh`: whether the guard with scripts asks (1), answers nothing (0) or throws (2).
import { readFileSync, writeFileSync } from "node:fs";
const [dir, cases, out] = process.argv.slice(2);
const { judgeWithScripts } = await import(`../${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const rows = JSON.parse(readFileSync(cases, "utf8"));
const res = rows.map((r: any) => {
  const read = (path: string) => (path.replace(/^\.\//, "") === "t.sh" ? r.script : undefined);
  try { return judgeWithScripts("bash t.sh", judged, read) === null ? 0 : 1; } catch { return 2; }
});
writeFileSync(out, JSON.stringify(res));
console.log(dir, res.length, "judged;", res.filter((r: number) => r === 1).length, "asked;", res.filter((r: number) => r === 2).length, "threw");
