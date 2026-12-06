// time-case.mts FILE DIR...: how long each DIR takes to judge the one case in FILE ({command, fill}), five times.
import { readFileSync } from "node:fs";
const [file, ...dirs] = process.argv.slice(2);
const row = JSON.parse(readFileSync(file, "utf8"));
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
for (const d of dirs) {
	const { judgeWithScripts } = await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`);
	const ms: number[] = [];
	let found: unknown;
	let reads = 0;
	for (let i = 0; i < 5; i++) {
		reads = 0;
		const t = performance.now();
		found = judgeWithScripts(row.command, PROD, (path: string) => {
			reads++;
			return row.fill[path] ?? (/^[ab]\d+\.sh$/.test(path) ? "echo hi\n" : undefined);
		});
		ms.push(Math.round(performance.now() - t));
	}
	console.log(d.padEnd(5), found === null ? "null " : "grave", "reads", reads, "ms", ms.join(" "));
}
