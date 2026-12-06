// show-one.mts NAME DIR...: the whole finding of case NAME of CASES by each DIR, and the files each asked for in order.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [name, ...dirs] = process.argv.slice(2);
const c = readFileSync(process.env.CASES!, "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((one, at) => String(one.name ?? at) === name);
for (const d of dirs) {
	const { judgeWithScripts } = await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`);
	const asked: string[] = [];
	const read = (path: string) => { const p = path.replace(/^\.\//, ""); asked.push(p); return c.fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
	const f = judgeWithScripts(c.command, PROD as never, read);
	console.log(d, JSON.stringify(f));
	console.log(d, "asked:", asked.join(" "));
}
