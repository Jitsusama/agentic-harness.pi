// reduce-lines.mts DIR MAIN: for each case of CASES that MAIN asks about and DIR lets by, drops lines and `; ` parts of the command and its files while that stays so; prints the reduced case as JSON.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [dir, main] = process.argv.slice(2);
const [jd, jm] = await Promise.all([dir, main].map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
const lost = (c: { command: string; fill: Record<string, string> }) => {
	const read = (path: string) => { const p = path.replace(/^\.\//, ""); return c.fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
	try { return jm(c.command, PROD as never, read) !== null && jd(c.command, PROD as never, read) === null; } catch { return false; }
};
for (const line of readFileSync(process.env.CASES!, "utf8").trim().split("\n")) {
	let c = JSON.parse(line) as { command: string; fill: Record<string, string> };
	if (!lost(c)) { console.log("NOT LOST"); continue; }
	for (let changed = true; changed; ) {
		changed = false;
		for (const key of ["command", ...Object.keys(c.fill)]) {
			const get = () => (key === "command" ? c.command : c.fill[key]);
			const set = (text: string) => (key === "command" ? { ...c, command: text } : { ...c, fill: { ...c.fill, [key]: text } });
			for (const sep of ["\n", "; "]) {
				for (let at = 0; ; at++) {
					const parts = get().split(sep);
					if (at >= parts.length || parts.length < 2) break;
					const next = set(parts.filter((_, i) => i !== at).join(sep));
					if (lost(next)) { c = next; changed = true; at--; }
				}
			}
			if (key !== "command" && key !== "del.sh") { const { [key]: _gone, ...rest } = c.fill; const next = { ...c, fill: rest }; if (lost(next)) { c = next; changed = true; } }
		}
	}
	console.log(JSON.stringify(c));
}
