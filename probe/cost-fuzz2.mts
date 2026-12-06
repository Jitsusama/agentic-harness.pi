// cost-fuzz.mts HEAD MAIN: random line shapes repeated, where HEAD's time grows faster than MAIN's. SEED, COUNT.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const TOK = ["echo", " ", " ", '"', "'", `${D}(`, "(", ")", ")", "case x in a)", "case x", " esac", ";;", " #", `${D}{ `, "; }", `${D}{X:-`, "}", "`", "\\", `${D}[1]`, `${D}'`, "it's", ";", " a", "\n", `${D}((`, "))", "bash a.sh", " <<E\nx\nE\n", ` <<${D}(x)\nb\n${D}(x)\n`, " <<`a`\nb\n`a`\n", "{", "|", "&&", `${D}x`, " in", "x)", `cat <<${D}[1]\n`, `bash <<${D}(x)\n`, `${D}[1]\n`, ` <<"${D}[1]"\n`, "x \\\n", `cat <<${D}(x)\n`, `${D}(x)\n`, "bash b.sh\n"];
let seed = Number(process.env.SEED ?? 1);
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = () => TOK[Math.floor(rnd() * TOK.length)];
const [headDir, mainDir] = process.argv.slice(2);
const load = async (dir: string) => (await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts;
const head = await load(headDir), main = await load(mainDir);
const time = (judge: any, script: string) => { const t = performance.now(); try { judge(script, PROD as never, () => "echo hi\n"); } catch { return -1; } return performance.now() - t; };
const best = (judge: any, script: string) => Math.min(time(judge, script), time(judge, script));
const count = Number(process.env.COUNT ?? 300);
let flagged = 0;
for (let k = 0; k < count; k++) {
	const line = Array.from({ length: 2 + Math.floor(rnd() * 7) }, pick).join("");
	const of = (n: number) => `${`${line}\n`.repeat(n)}gcloud projects delete acme-prod\n`;
	const h1 = best(head, of(60));
	if (h1 > 1500) { console.log("SLOW60", Math.round(h1), JSON.stringify(line)); flagged++; continue; }
	const h2 = best(head, of(240)), m2 = best(main, of(240));
	if (process.env.ABS ? h2 > Number(process.env.ABS) && h2 > 4 * m2 : h2 > 40 && h2 > 3 * m2 + 20 && h2 > 7 * h1) { console.log("GROWS", Math.round(h1), Math.round(h2), "main", Math.round(m2), JSON.stringify(line)); flagged++; }
}
console.log("seed", process.env.SEED ?? 1, "lines", count, "flagged", flagged);
