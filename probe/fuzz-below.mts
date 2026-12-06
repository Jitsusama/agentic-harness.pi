// fuzz-below.mts N SEED DIR EVERY: scripts with lines below an unsure name; says each that bash ran the delete of and DIR let by, and each that EVERY (which reads from every line) asks about and DIR lets by.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
const [n, seed, dir, every] = process.argv.slice(2);
const here = "/world/trees/wcjqsg-1205124927-1765835e/probe/here";
const tmp = mkdtempSync("/world/trees/wcjqsg-1205124927-1765835e/.tmp/fz-");
let s = Number(seed) >>> 0;
const rnd = (k: number) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 4294967296) * k); };
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const D = "gcloud projects delete acme-prod";
const cfg = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const judge = async (d: string) => (await import(`./${d}/lib/core/internal/guardian/production-cloud-gate.ts`)).judgeProductionCloud as (t: string, c: never) => unknown;
const [mine, all] = [await judge(dir), await judge(every)];
const names = ["$(x)", "$( x )", "${x:-a b}", "`a b`", "$'a b'", '$"a b"', "$[1 + 1]", "$(x)y"];
const ends: Record<string, string> = { "$( x )": "$(x)", "$'a b'": "a b", '$"a b"': "a b" };
const parts = [D, `${D} # it's gone`, "it's prose", 'say "hello', "echo ok", "echo 'one", 'two" three', "x \\", "bash -c '", "' # '", "$(", ")", "echo $(", "{", "}", "if true; then", "fi", "cat <<E", "E", "cat <<'E'", "p=acme-prod", "gcloud projects delete $p", "gcloud projects \\", "delete acme-prod", "case x in", "x)", ";;", "esac", "(", "`", "echo `", "# '", "a | bash", "bash <<E", "f() {", "f", "$'", "\\", "echo \"$(", ")\"", "cat <<$(y)", "$(y)", "", "\t", "while read l; do", "done"];
let ran = 0, missed = 0, differ = 0, shown = 0, asked = 0, judged = 0, tried = 0;
for (let i = 0; i < Number(n); i++) {
	const name = pick(names);
	const body = [] as string[]; for (let k = rnd(4); k > 0; k--) body.push(pick(parts));
	const below = [] as string[]; for (let k = 1 + rnd(7); k > 0; k--) below.push(pick(parts));
	const script = `${pick(["cat", "cat", "bash", "cat -n"])} <<${name}\n${body.join("\n")}${body.length ? "\n" : ""}${ends[name] ?? name}\n${below.join("\n")}\n`;
	if (!script.includes("gcloud")) continue;
	let a: unknown, b: unknown; try { a = mine(script, cfg); } catch { a = "threw"; } try { b = all(script, cfg); } catch { b = "threw"; }
	judged++; if (a) asked++;
	if (b && !a) { differ++; if (shown++ < 8) console.log(`DIFFER: ${JSON.stringify(script)}`); }
	if (a) continue;
	const f = `${tmp}/s.sh`; writeFileSync(f, script); const log = `${tmp}/log`; rmSync(log, { force: true });
	tried++;
	spawnSync(`${here}/stub/bash`, [f], { cwd: tmp, env: { PATH: `${here}/stub`, HOME: tmp, PROBE_LOG: log }, timeout: 5000 });
	if (!existsSync(log) || !readFileSync(log, "utf8").includes("acme-prod")) continue;
	missed++; if (shown++ < 8) console.log(`MISS: ${JSON.stringify(script)}`);
}
console.log(`scripts ${n}, judged ${judged}, asked about ${asked}, run under bash ${tried}; ${dir} lets by ${missed} that bash ran the delete of; ${every} asks about ${differ} that ${dir} lets by`);
rmSync(tmp, { recursive: true, force: true });
