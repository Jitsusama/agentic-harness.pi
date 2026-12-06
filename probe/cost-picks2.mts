// cost-picks.mts PICKS(comma) [PAYLOAD_REPEAT] DIRS...: build the cost-nest script from picks and measure it on each dir.
const picks = process.argv[2].split(",").map(Number); const rep = Number(process.argv[3]); const dirs = process.argv.slice(4);
const esc = (t: string) => t.replace(/[\\`$]/g, "\\$&");
const dq = (t: string) => t.replace(/[\\"$`]/g, "\\$&");
const W: ((t: string, k: number) => string)[] = [
	(t) => `$(${t})`, (t) => `echo "$(${t})"`, (t) => `"$(# )" ${t}`, (t) => `\${ ${t}; }`, (t) => `echo "\${ ${t}; }"`,
	(t, k) => `cat <<E${k}\n${t}\nE${k}\n`, (t, k) => `bash <<E${k}\n${t}\nE${k}\n`, (t, k) => `cat <<E${k} | sh\n${t}\nE${k}\n`,
	(t) => `"\`\\" \\" ${esc(t)}\`"`, (t) => `\`${esc(t)}\``, (t) => `echo \${X:-${t}}`, (t) => `echo "\${X:-${t}}"`, (t) => `(${t})`,
	(t) => `$\\\n(${t})`, (t) => `$\\\n{ ${t}; }`, (t) => `bash -c "${dq(t)}"`, (t) => `eval "${dq(t)}"`, (t) => `"$(case x in x) ${t};; esac)"`,
	(t) => `\${ $(# )\n${t}`, (t) => `"$(# )" "\${ x" #"\n${t}`, (t) => `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n${t}`, (t) => `${t}\n${t}`, (t) => `bash <<<"${dq(t)}"`,
];
let t = "x ".repeat(rep); picks.forEach((w, k) => { if (t.length < 60000) t = W[w](t, k); });
if (process.env.SHOW) console.log(JSON.stringify(t.replace(/(x ){20,}/g, "X...")));
for (const dir of dirs) {
	const f = ((m: any) => (t: string, _d: number, b: { left: number }) => m.shellReadings(t, b).flatMap((r: any) => r.all ?? r))(await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`));
	const b = { left: 3e9 }; let n = -1; const from = performance.now();
	try { n = f(t, 0, b).length; } catch {}
	console.log(dir.split("/").pop(), "len", t.length, ((3e9 - b.left) / t.length).toFixed(0) + "x", (performance.now() - from).toFixed(0) + " ms", n, "commands");
}
