// reduce-lost.mts DIR MAIN: each case of ../.tmp/lost-files.jsonl cut down while MAIN asks and DIR lets by.
import { readFileSync } from "node:fs";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [dir, main] = process.argv.slice(2);
const [jd, jm] = await Promise.all([dir, main].map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
const holds = (c: { command: string; fill: Record<string, string> }) => {
	const read = (path: string) => { const p = path.replace(/^\.\//, ""); return c.fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
	try { return jm(c.command, PROD as never, read) !== null && jd(c.command, PROD as never, read) === null; } catch { return false; }
};
const cases = readFileSync(process.env.CASES ?? "../.tmp/lost-files.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const start of cases) {
	let c = structuredClone(start);
	for (let changed = true; changed; ) {
		changed = false;
		for (const key of ["command", ...Object.keys(c.fill)]) {
			const get = () => (key === "command" ? c.command : c.fill[key]);
			const set = (v: string) => { const n = structuredClone(c); if (key === "command") n.command = v; else n.fill[key] = v; return n; };
			if (key !== "command" && key !== "del.sh") { const n = structuredClone(c); delete n.fill[key]; if (holds(n)) { c = n; changed = true; continue; } }
			for (const sep of [/(\n)/, /(; )/, /( )/]) {
				let parts = get().split(sep);
				for (let i = 0; i < parts.length; i += 2) {
					const next = [...parts.slice(0, i), ...parts.slice(i + 2)];
					const n = set(next.join(""));
					if (next.length && holds(n)) { c = n; parts = next; i -= 2; changed = true; }
				}
			}
		}
	}
	console.log(JSON.stringify(c));
}
