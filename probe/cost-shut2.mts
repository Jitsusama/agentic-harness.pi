// cost-shut2.mts DIR...: 8,000 lines of `echo "$(echo a # (` below `cat <<$[1]`, the name's line, then the delete.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const text = readFileSync("../.tmp/runs/soon-8000.sh", "utf8");
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const t0 = performance.now();
	const f = judgeWithScripts(text, PROD as never, () => undefined);
	console.log(dir.padEnd(6), Math.round(performance.now() - t0), "ms", f === null ? "null" : JSON.stringify(f.grave));
}
