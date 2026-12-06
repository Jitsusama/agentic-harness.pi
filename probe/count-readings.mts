// count-readings.mts DIR...: for each text of TEXTS (a JSON list), how many readings each DIR makes, and how many of them are lines.
import { readFileSync } from "node:fs";
const texts = JSON.parse(readFileSync(process.env.TEXTS!, "utf8")) as string[];
const made = await Promise.all(process.argv.slice(2).map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-shell-readings.ts`)).shellReadings));
for (const text of texts) console.log(made.map((m) => { const r = m(text); return `${r.length}/${r.filter((one: any) => one.lines).length}`; }).join("  "), JSON.stringify(text).slice(0, 150));
