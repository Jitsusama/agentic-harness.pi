const dirs = process.argv.slice(2);
const fs = await Promise.all(dirs.map(async (d) => (await import(`${d}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands));
const units: string[] = [`"$(# )" #"\n`, `"$(case x in x)"" #"\n`, `"\${ x" #"\n`, "$\\\n(x\n", `"$\\\n(x" #"\n`, `"\${ "$(case x in x)"; }" `, `"$(# )" "\${ x" #"\n`, `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n`, "$\\\n{ $\\\n(x; }\n"];
const wraps: [string, (u: string, n: number) => string][] = [
	["pad (", (u, n) => `: ${"x".repeat(3000)}\n(${u.repeat(n)})`],
	["pad $(", (u, n) => `: ${"x".repeat(3000)}\n$(${u.repeat(n)})`],
	["pad echo $(", (u, n) => `: ${"x".repeat(3000)}\necho $(${u.repeat(n)})`],
	["each $(", (u, n) => `$(${u}`.repeat(n)],
	["each (", (u, n) => `(${u}`.repeat(n)],
	["each $( )", (u, n) => `$(${u})\n`.repeat(n)],
	["each ( )", (u, n) => `(${u})\n`.repeat(n)],
	["nest8 $(", (u, n) => `${"$(".repeat(7)}${u.repeat(n)}`],
	["$( per unit pair", (u, n) => `$(${u}${u}`.repeat(n)],
];
const spent = (f: any, s: string) => { const b = { left: 5e6 }; try { f(s, 0, b); } catch { return 9e9; } return 5e6 - b.left; };
for (const [w, make] of wraps) for (const u of units) {
	const row = fs.map((f) => { const a = spent(f, make(u, 40)), b = spent(f, make(u, 80)); return `${(b / make(u, 80).length).toFixed(0)}x/${(b / a).toFixed(1)}`; });
	if (new Set(row).size > 1) console.log(w.padEnd(16), JSON.stringify(u).padEnd(40), row.join("  "));
}
