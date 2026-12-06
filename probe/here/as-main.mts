import { readFileSync, writeFileSync } from "node:fs";
const [dir, cases, out] = process.argv.slice(2);
const guardian = `../${dir}/lib/core/internal/guardian`;
const { shellAsMain } = await import(`${guardian}/cloud-shell-readings.ts`).catch(() => import(`${guardian}/cloud-shell.ts`));
const rows = JSON.parse(readFileSync(cases, "utf8"));
const res = rows.map((r: any) => {
  try { return shellAsMain(r.script).map((c: any) => (c.piped ? "|" : "") + c.words.map((w: any) => (w.quoted ? "q:" : "") + w.text).join("\u0001")).join("\u0002"); }
  catch (e) { return "THREW " + String(e); }
});
writeFileSync(out, JSON.stringify(res));
console.log(dir, res.length, "read;", res.filter((r: string) => r.startsWith("THREW")).length, "threw");
