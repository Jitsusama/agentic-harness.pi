// read-list.mts DIR...: the files read, in order, for commands a guess stays in (env CASES).
import { readFileSync } from "node:fs";
const dirs = process.argv.slice(2);
const rows = readFileSync(process.env.CASES!, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
for (const d of dirs) {
	const { judgeWithScripts } = await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const row of rows) {
		const read: string[] = [];
		const found = judgeWithScripts(row.command, PROD, (path: string) => {
			read.push(path);
			return row.fill[path] ?? (/^[ab]\d+\.sh$/.test(path) ? "echo hi\n" : undefined);
		});
		const counts: Record<string, number> = {};
		for (const p of read) counts[p] = (counts[p] ?? 0) + 1;
		const most = Math.max(0, ...Object.values(counts));
		console.log(d.padEnd(5), row.name.padEnd(8), found === null ? "null " : "grave", read.length, "reads, most", most, JSON.stringify(counts).slice(0, 120));
	}
}
