import { readFileSync } from "node:fs";
const [dir, file] = process.argv.slice(2);
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
for (const row of JSON.parse(readFileSync(file, "utf8")))
	console.log(dir, row.name, JSON.stringify(judgeProductionCloud(row.script, { projects: [{ id: "acme-prod", number: "123456789012" }] })?.writes));
