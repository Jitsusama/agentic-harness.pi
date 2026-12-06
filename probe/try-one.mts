// try-one.mts DIR...: each line of CASES (JSON {name?, command, fill}) judged by each DIR, a row per case.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const cases = readFileSync(process.env.CASES!, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const judges = await Promise.all(process.argv.slice(2).map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
cases.forEach((c, at) => {
	const read = (path: string) => { const p = path.replace(/^\.\//, ""); return c.fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
	console.log(String(c.name ?? at).padEnd(28), judges.map((j) => { const f = j(c.command, PROD as never, read); return f === null ? "null " : f.grave.length ? "grave" : "other"; }).join(" "));
});
