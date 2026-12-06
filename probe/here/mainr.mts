import { readFileSync, writeFileSync } from "node:fs";
const [dir, name, cases, out] = process.argv.slice(2);
const shell = await import(`../${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const reads = shell[name];
const rows = JSON.parse(readFileSync(cases, "utf8"));
const said = (found: any) => found.map((reading: any) => reading.map((c: any) => (c.piped ? "|" : "") + c.words.map((w: any) => (w.quoted ? "q:" : "") + w.text).join("\u0001")).join("\u0002")).join("\u0003");
const one = (script: string, left?: number) => {
  const budget: any = left === undefined ? undefined : { left };
  let made: string;
  try { made = said(reads(script, budget)); } catch (e) { made = "THREW " + String(e); }
  return made + "\u0004" + JSON.stringify(budget ?? null);
};
const res = rows.map((r: any) => {
  const texts = [r.script, ...Object.values(r.files ?? {})].filter((t) => typeof t === "string") as string[];
  return texts.map((t) => [one(t), one(t, 2 * t.length + 4), one(t, Math.floor(1.5 * t.length))].join("\u0005")).join("\u0006");
});
writeFileSync(out, JSON.stringify(res));
console.log(dir, name, res.length, "read;", res.filter((r: string) => r.includes("THREW")).length, "threw");
