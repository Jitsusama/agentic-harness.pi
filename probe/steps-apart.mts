// steps-apart.mts DIR...: for each text of TEXTS (a JSON list), each reading's kind, guess level and the files it runs, in order.
import { readFileSync } from "node:fs";
const texts = JSON.parse(readFileSync(process.env.TEXTS!, "utf8")) as string[];
for (const dir of process.argv.slice(2)) {
	const m = await import(`./${dir}/lib/core/internal/guardian/cloud-script-steps.ts`);
	for (const text of texts) {
		console.log(dir, JSON.stringify(text).slice(0, 70));
		const apart = m.stepsApart(text);
		for (const kind of ["asEver", "asBash", "late"]) for (const one of apart[kind] ?? [])
			console.log("  ", kind, m.guessed(one), one.map((s: any) => ("run" in s ? s.run.path : `cd ${s.to}`)).join(" ").slice(0, 150));
	}
}
