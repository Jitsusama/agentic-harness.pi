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
	const { judgeWithScripts } = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
	const from = performance.now(); let j: unknown = "threw";
	try { j = judgeWithScripts(t, judged, () => undefined); } catch (e) { j = String(e).slice(0, 60); }
	console.log(dir.split("/").pop(), "len", t.length, (performance.now() - from).toFixed(0) + " ms judged", j === null ? "null" : typeof j === "string" ? j : "asks");
}
