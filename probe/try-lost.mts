// try-lost.mts DIR...: each case of ../.tmp/lost-files.jsonl (or CASES) judged by each DIR.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const cases = readFileSync(process.env.CASES ?? "../.tmp/lost-files.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out = cases.map(({ command, fill }) => {
		const read = (path: string) => { const p = path.replace(/^\.\//, ""); return fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
		const f = judgeWithScripts(command, PROD as never, read);
		return f === null ? "null" : "grave";
	});
	console.log(dir.padEnd(6), out.join(" "));
}
