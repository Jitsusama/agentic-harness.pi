const picks = process.argv[2].split(",").map(Number); const rep = Number(process.argv[3]); const dir = process.argv[4];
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
const f = (await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
f(t, 0, { left: 3e9 });
const S = (globalThis as any).SITES as Map<string, [number, number]>;
for (const [k, [n, c]] of [...S.entries()].sort((a, b) => b[1][1] - a[1][1]).slice(0, 40)) console.log(String(n).padStart(6), String(c).padStart(9), k);
