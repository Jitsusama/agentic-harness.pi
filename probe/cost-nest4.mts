// cost-nest.mts DIR TRIALS SEED: random nestings of up to ten wrappers and junk lines round a payload; prints the dearest.
const [dir, trials, seed0] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
const { judgeWithScripts } = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
let seed = seed0 * 7919 + 17;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const esc = (t: string) => t.replace(/[\\`$]/g, "\\$&");
const dq = (t: string) => t.replace(/[\\"$`]/g, "\\$&");
const W: ((t: string, k: number) => string)[] = [
	(t) => `$(${t})`, (t) => `echo "$(${t})"`, (t) => `"$(# )" ${t}`, (t) => `\${ ${t}; }`, (t) => `echo "\${ ${t}; }"`,
	(t, k) => `cat <<E${k}\n${t}\nE${k}\n`, (t, k) => `bash <<E${k}\n${t}\nE${k}\n`, (t, k) => `cat <<E${k} | sh\n${t}\nE${k}\n`,
	(t) => `"\`\\" \\" ${esc(t)}\`"`, (t) => `\`${esc(t)}\``, (t) => `echo \${X:-${t}}`, (t) => `echo "\${X:-${t}}"`, (t) => `(${t})`,
	(t) => `$\\\n(${t})`, (t) => `$\\\n{ ${t}; }`, (t) => `bash -c "${dq(t)}"`, (t) => `eval "${dq(t)}"`, (t) => `"$(case x in x) ${t};; esac)"`,
	(t) => `\${ $(# )\n${t}`, (t) => `"$(# )" "\${ x" #"\n${t}`, (t) => `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n${t}`, (t) => `${t}\n${t}`, (t) => `bash <<<"${dq(t)}"`,
];
let worst = 0; let slow = 0; const top: [number, string, number][] = [];
for (let i = 0; i < trials; i++) {
	let t = "x ".repeat(1500); const picks: number[] = [];
	const depth = 4 + rnd(7);
	for (let k = 0; k < depth && t.length < 60000; k++) { const w = rnd(W.length); picks.push(w); t = W[w](t, k); }
	const b = { left: 3e8 }; let x = 0; const from = performance.now();
	try { judgeWithScripts(t, judged, () => undefined); } catch {}
	x = (performance.now() - from) * 1000 / t.length;
	const ms = performance.now() - from;
	if (x > worst) { worst = x; console.log(x.toFixed(0) + " us/char", "len", t.length, "picks", picks.join(",")); }
	if (ms > slow) { slow = ms; console.log("  " + ms.toFixed(0) + " ms", x.toFixed(0) + "x", "len", t.length, "picks", picks.join(",")); }
}
console.log("worst", worst.toFixed(0), "slowest ms", slow.toFixed(0));
