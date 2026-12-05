const dq = (t: string) => t.replace(/[\\"$`]/g, "\\$&");
const esc = (t: string) => t.replace(/[\\`$]/g, "\\$&");
const nest = (w: (t: string, k: number) => string, n: number, pay: string) => { let t = pay; for (let i = 0; i < n; i++) t = w(t, i); return t; };
const pay = `\${ $(# )\n${"x ".repeat(1500)}`;
const shapes: [string, string][] = [
	["bash<<eval x4", nest((t, k) => `bash <<E${k}\neval "${dq(t)}"\nE${k}\n`, 4, pay)],
	["bash<<eval x3", nest((t, k) => `bash <<E${k}\neval "${dq(t)}"\nE${k}\n`, 3, pay)],
	["eval x8", nest((t) => `eval "${dq(t)}"`, 8, pay)],
	["eval x7 in sub", nest((t) => `$(eval "${dq(t)}")`, 4, pay)],
	["pair eval x4", nest((t) => `"\`\\" \\" eval "${dq(esc(t))}"\`"`, 4, pay)],
	["pair eval x3", nest((t) => `"\`\\" \\" eval "${dq(esc(t))}"\`"`, 3, pay)],
	["eval pair x3", nest((t) => `eval "${dq(`\`${esc(t)}\``)}"`, 3, pay)],
	["eval braces x4", nest((t) => `eval "\\\${ ${dq(t)}; }"`, 4, pay)],
	["eval bracket x7", nest((t) => `eval "${dq(`"$(# )" ${t}`)}"`, 7, pay)],
];
for (const dir of process.argv.slice(2)) {
	const f = (await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
	console.log(dir.split("/").pop());
	for (const [name, t] of shapes) {
		const b = { left: 3e9 }; let n = -1; const from = performance.now();
		try { n = f(t, 0, b).length; } catch {}
		console.log("  ", name.padEnd(18), "len", String(t.length).padStart(6), ((3e9 - b.left) / t.length).toFixed(0).padStart(6) + "x", (performance.now() - from).toFixed(0).padStart(6) + " ms", n, "commands");
	}
}
