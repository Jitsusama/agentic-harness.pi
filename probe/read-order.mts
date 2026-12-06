// read-order.mts DIR...: for each case of CASES, the files read in order (runs of a/b files shortened).
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
for (const dir of process.argv.slice(2)) {
	const judge = (await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts;
	for (const line of readFileSync(process.env.CASES!, "utf8").trim().split("\n")) {
		const c = JSON.parse(line);
		const order: string[] = [];
		const found = judge(c.command, PROD as never, (path: string) => { const p = path.replace(/^\.\//, ""); order.push(p); return c.fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); });
		console.log(dir, c.name, found === null ? "null" : "grave", order.join(" ").replace(/((?:[ab]\d+\.sh ?){3,})/g, (m) => `[${m.trim().split(" ").length} of ${m[0]}] `));
	}
}
