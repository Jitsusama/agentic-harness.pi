import { readFileSync } from "node:fs";
const { shellReadings } = await import(`./${process.argv[3]}/lib/core/internal/guardian/cloud-shell.ts`);
const rs = shellReadings(readFileSync(process.argv[2], "utf8"));
rs.forEach((r: any, i: number) => console.log(i, "all", r.all.length, r.all.filter((c: any) => c.words[0]?.text === "gcloud").length, "own", r.own?.length, Object.keys(r).join(",")));
