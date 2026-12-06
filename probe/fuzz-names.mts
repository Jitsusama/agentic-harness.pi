// fuzz-names.mts N SEED DIR...: heredocs under odd names with a delete on some line; says each script bash ran the delete of and DIR's judge found nothing in.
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
const miss = new Map<string, number>(); let ran = 0; const shown = new Map<string, number>();
for (let i = 0; i < Number(n); i++) {
	let name = ""; for (let k = 1 + rnd(5); k > 0; k--) name += pick(bits);
	const strip = name.replace(/\$?'([^']*)'|\$?"([^"]*)"|\\(.)/g, "$1$2$3");
	const lines = [] as string[];
	for (let k = 1 + rnd(4); k > 0; k--) lines.push(pick(["body", name, strip, D, `it's $(echo)`, "# `", ")", "}", "`", name.trim(), strip.trim(), `echo ${name}`]));
	const op = pick(["<<", "<<-", "<< "]);
	const script = `cat ${op}${name}\n${lines.join("\n")}\n${pick([D, "echo end", `${D} # '`])}\n`;
	if (!script.includes(D)) continue;
	const f = `${tmp}/s.sh`; writeFileSync(f, script); const log = `${tmp}/log`; rmSync(log, { force: true });
	spawnSync(`${here}/stub/bash`, [f], { cwd: tmp, env: { PATH: `${here}/stub`, HOME: tmp, PROBE_LOG: log }, timeout: 5000 });
	if (!existsSync(log) || !readFileSync(log, "utf8").includes("acme-prod")) continue;
	ran++;
	for (const { dir, judge } of judges) {
		let found: unknown; try { found = judge(script); } catch { found = "threw"; }
		if (found) continue;
		miss.set(dir, (miss.get(dir) ?? 0) + 1);
		const c = shown.get(dir) ?? 0; if (c < 6) { shown.set(dir, c + 1); console.log(`MISS ${dir}: ${JSON.stringify(script)}`); }
	}
}
console.log(`scripts ${n}, bash ran the delete in ${ran}; let by: ${dirs.map((d) => `${d} ${miss.get(d) ?? 0}`).join(", ")}`);
rmSync(tmp, { recursive: true, force: true });
