// own-stands.mts DIR CASES: for each script, whether each reading's `all` says each command of its `own`, in order.
import { readFileSync } from "node:fs";
const [dir, cases] = process.argv.slice(2);
const { shellReadings } = await import(`../${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const rows = JSON.parse(readFileSync(cases, "utf8"));
const text = (one: any) => `${one.piped ? "|" : ""}${one.words.map((w: any) => (w.quoted ? `'${w.text}'` : w.text)).join(" ")}`;
let not = 0, threw = 0, guessed = 0;
for (const r of rows) {
	try {
		for (const { all, own } of shellReadings(r.script)) {
			if (all !== own) guessed++;
			let at = 0;
			for (const one of all) if (at < own.length && text(one) === text(own[at])) at += 1;
			if (at !== own.length) { if (not++ < 5) console.log("NOT", JSON.stringify(r.script).slice(0, 300), "| own", own.length, "said", at); break; }
		}
	} catch { threw++; }
}
console.log(dir, cases, rows.length, "scripts;", guessed, "readings with something beside;", not, "whose own is not said whole in order;", threw, "threw");
