// plain-eq.mts DIR IN: for each script in IN, the same script with each `$'...'` (as bash ends it) written as a double-quoted word of its text; says how many DIR asks about.
import { readFileSync, writeFileSync } from "node:fs";
const [dir, input] = process.argv.slice(2);
const { judgeProductionCloud } = await import(`../${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const cfg = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const MAP: Record<string, string> = { n: "\n", t: "\t", "'": "'", '"': '"', "\\": "\\" };
function plain(s: string): string {
	let out = "";
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (c === "\\") { out += s.slice(i, i + 2); i += 1; }
		else if (c === "$" && s[i + 1] === "'") {
			let j = i + 2;
			while (j < s.length && s[j] !== "'") j += s[j] === "\\" ? 2 : 1;
			const text = s.slice(i + 2, j).replace(/\\(.)/gs, (all, ch) => MAP[ch] ?? all);
			out += `"${text.replace(/[\\"$`]/g, "\\$&")}"`;
			i = j;
		} else if (c === "'") { const j = s.indexOf("'", i + 1); const e = j < 0 ? s.length : j; out += s.slice(i, e + 1); i = e; }
		else if (c === '"') { let j = i + 1; while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1; out += s.slice(i, j + 1); i = j; }
		else out += c;
	}
	return out;
}
const rows = JSON.parse(readFileSync(input, "utf8"));
const left = rows.filter((r: any) => { try { return judgeProductionCloud(plain(r.script), cfg) === null; } catch { return false; } });
console.log(rows.length, "scripts;", rows.length - left.length, "asked about by", dir, "with each $'...' written as a plain quoted word;", left.length, "not");
writeFileSync("plain-eq-left.json", JSON.stringify(left.map((r: any) => ({ script: r.script, plain: plain(r.script) }))));
