// fuzz-names-asks.mts N SEED NEW OLD...: the same heredocs as fuzz-names.mts, bash not run; says each script an OLD judge asks about and NEW lets by.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
const [n, seed, ...dirs] = process.argv.slice(2);
const here = "/world/trees/wcjqsg-1205124927-1765835e/probe/here";
const tmp = mkdtempSync("/world/trees/wcjqsg-1205124927-1765835e/.tmp/fz-");
let s = Number(seed) >>> 0;
const rnd = (k: number) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 4294967296) * k); };
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const D = "gcloud projects delete acme-prod";
const bits = ["$(", ")", "${", "}", "$[", "]", "`", "$'", "'", '$"', '"', "a", "b", " ", "\\", "x", "$", "((", "))", ":-", "EOF", "-", "#", ";", "|", "&"];
const judges = [] as { dir: string; judge: (t: string) => unknown }[];
for (const dir of dirs) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	judges.push({ dir, judge: (t) => judgeProductionCloud(t, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never) });
}
const lost = new Map<string, number>(); const shown = new Map<string, number>(); let made = 0, asked = 0;
const [fresh, ...olds] = judges;
for (let i = 0; i < Number(n); i++) {
	let name = ""; for (let k = 1 + rnd(5); k > 0; k--) name += pick(bits);
	const strip = name.replace(/\$?'([^']*)'|\$?"([^"]*)"|\\(.)/g, "$1$2$3");
	const lines = [] as string[];
	for (let k = 1 + rnd(4); k > 0; k--) lines.push(pick(["body", name, strip, D, `it's $(echo)`, "# `", ")", "}", "`", name.trim(), strip.trim(), `echo ${name}`]));
	const op = pick(["<<", "<<-", "<< "]);
	const script = `cat ${op}${name}\n${lines.join("\n")}\n${pick([D, "echo end", `${D} # '`])}\n`;
	if (!script.includes(D)) continue;
	made++;
	let now: unknown; try { now = fresh.judge(script); } catch { now = "threw"; }
	if (now) { asked++; continue; }
	for (const { dir, judge } of olds) {
		let found: unknown; try { found = judge(script); } catch { found = "threw"; }
		if (!found) continue;
		lost.set(dir, (lost.get(dir) ?? 0) + 1);
		const c = shown.get(dir) ?? 0; if (c < 8) { shown.set(dir, c + 1); console.log(`LOST from ${dir}: ${JSON.stringify(script)}`); }
	}
}
console.log(`scripts ${n}, with a delete ${made}, ${fresh.dir} asks about ${asked}; asked by another and let by here: ${olds.map((d) => `${d.dir} ${lost.get(d.dir) ?? 0}`).join(", ")}`);
