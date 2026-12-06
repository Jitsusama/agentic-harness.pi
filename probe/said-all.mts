// said-all.mts DIR: each reading of each text of TEXTS (a JSON list), as its commands' words; and `more`/`guessed` of the whole held as main held it.
import { readFileSync } from "node:fs";
const [dir] = process.argv.slice(2);
const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
const { shellCommands } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const { UNREAD } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-beside.ts`);
for (const text of JSON.parse(readFileSync(process.env.TEXTS!, "utf8")) as string[]) {
	const reading = { ...UNREAD, less: true };
	shellCommands(text, 0, undefined, reading);
	console.log(JSON.stringify(text), "more", reading.more, "guessed", reading.guessed);
	for (const r of shellReadings(text)) console.log("   ", JSON.stringify(r.all.map((c: any) => c.words.map((w: any) => w.text).join(" "))), r.own.length === 0 ? "late" : "");
}
