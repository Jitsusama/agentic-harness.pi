// try-r3.mts DIR NAMES...: what the session's guard judges of r3/NAME.sh at DIR.
import { readFileSync } from "node:fs";
const dir = process.argv[2];
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
for (const name of process.argv.slice(3)) {
	let j: unknown;
	try { j = judgeProductionCloud(readFileSync(`r3/${name}.sh`, "utf8"), judged); } catch (e) { j = `THREW ${e}`; }
	console.log(name.padEnd(28), j === null ? "null (nothing asked)" : JSON.stringify(j).slice(0, 110));
}
