import { readFileSync } from "node:fs";
const dir = process.argv[2];
const { shellCommands } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
for (const s of JSON.parse(readFileSync(process.argv[3], "utf8"))) console.log(JSON.stringify(shellCommands(s).map((c: any) => c.words.map((w: any) => w.text).join(" "))));
