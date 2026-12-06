// fuzz-soon.mts N SEED OLD NEW: scripts of quotes, brackets and `$'...'`; says each OLD asks about and NEW lets by (none may be), each bash ran the delete of and NEW lets by, and how many NEW asks about more, with how many of those bash ran.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const [n, seed, old, now] = process.argv.slice(2);
const here = "/world/trees/wcjqsg-1205124927-1765835e/probe/here";
const tmp = mkdtempSync("/world/trees/wcjqsg-1205124927-1765835e/.tmp/fz-");
let s = Number(seed) >>> 0;
const rnd = (k: number) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 4294967296) * k); };
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const D = "gcloud projects delete acme-prod";
const cfg = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const judge = async (d: string) => (await import(`./${d}/lib/core/internal/guardian/production-cloud-gate.ts`)).judgeProductionCloud as (t: string, c: never) => unknown;
const [was, is] = [await judge(old), await judge(now)];
const parts = [D, D, D, "$'", "'", "\\'", '"', "$(", "(", ")", ")", "${x#(}", "${x#)}", " # (", " # it's", " # )", "\n", "\n", "; ", "; ", " ", " ", "echo ", "echo a", "bash -c ", "eval ", " | bash", "x=", "`", "\\n", "\\\\", '\\"', "{ ", "; }", "case x in ", "x) ", ";; ", "esac", " && ", "$'\\''", "$'a'", "it's"];
const ran = (script: string) => {
	const f = `${tmp}/s.sh`; writeFileSync(f, script); const log = `${tmp}/log`; rmSync(log, { force: true });
	spawnSync(`${here}/stub/bash`, [f], { cwd: tmp, env: { PATH: `${here}/stub`, HOME: tmp, PROBE_LOG: log }, timeout: 5000 });
	return existsSync(log) && readFileSync(log, "utf8").split("\n").includes("projects delete acme-prod");
};
let judged = 0, lost = 0, missed = 0, more = 0, moreRan = 0, asked = 0, tried = 0; const shown: string[] = [], misses: string[] = [];
for (let i = 0; i < Number(n); i++) {
	const got = [] as string[]; for (let k = 2 + rnd(9); k > 0; k--) got.push(pick(parts));
	const script = `${got.join("")}\n`;
	if (!script.includes("gcloud")) continue;
	let a: unknown, b: unknown; try { a = was(script, cfg); } catch { a = "threw"; } try { b = is(script, cfg); } catch { b = "threw"; }
	judged++; if (b) asked++;
	if (a && !b) { lost++; if (shown.length < 8) shown.push(`LOST: ${JSON.stringify(script)}`); }
	if (b && !a) { more++; if (ran(script)) moreRan++; }
	if (b) continue;
	tried++; if (ran(script)) { missed++; misses.push(script); }
}
const glued = misses.filter((m) => /[`)}'"\\]gcloud/.test(m)).length;
const rest = misses.filter((m) => !/[`)}'"\\]gcloud/.test(m));
const gl = misses.filter((m) => /[`)}'"\\]gcloud/.test(m)).sort((x, y) => x.length - y.length); for (const m of gl.slice(0, 25)) console.log(`GLUED: ${JSON.stringify(m)}`);
misses.length = 0; misses.push(...rest);
misses.sort((x, y) => x.length - y.length);
console.log(`misses with the name glued to what stands before: ${glued}; others: ${rest.length}`);
for (const line of shown) console.log(line);
for (const m of misses.slice(0, 12)) console.log(`MISS: ${JSON.stringify(m)}`);
console.log(`scripts ${n}, judged ${judged}, ${now} asks about ${asked}; ${old} asks and ${now} lets by ${lost}; ${now} asks about ${more} more, bash ran the delete in ${moreRan} of them; run under bash ${tried}, ${now} lets by ${missed} that bash ran the delete of`);
rmSync(tmp, { recursive: true, force: true });
