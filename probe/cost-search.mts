// cost-search.mts TRUE MUT...: random units; prints those the true reader keeps cheap and a mutant does not.
const [truth, ...muts] = process.argv.slice(2);
const load = async (d: string) => (await import(`${d}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
const T = ['"$(# )" ', '#"\n', '"${ x" ', '$\\\n(x\n', '$\\\n{ x\n', '$(: ', ')', '( ', '"$(case x in x)" ', '; }', '${ ', '"', '\n', 'x ', '$(', '`', '{ ', '}', "' "];
let seed = 5;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const spent = (f: any, s: string) => { const b = { left: 3e7 }; try { f(s, 0, b); } catch { return Infinity; } return 3e7 - b.left; };
const t = await load(truth);
const ms = await Promise.all(muts.map(load));
const hits: Record<string, string[]> = {};
for (let i = 0; i < 4000; i++) {
	const unit = Array.from({ length: 2 + rnd(5) }, () => T[rnd(T.length)]).join("");
	for (const wrap of ["", "pad(", "pad$("]) {
		const make = (n: number) => wrap === "" ? unit.repeat(n) : `: ${"x".repeat(3000)}\n${wrap.slice(3)}${unit.repeat(n)})`;
		const a = spent(t, make(150)), b = spent(t, make(300));
		if (!(b < 2.5 * a && b < 40 * make(300).length)) continue;
		ms.forEach((m, k) => {
			const ma = spent(m, make(150)), mb = spent(m, make(300));
			if (mb >= 2.5 * ma || mb >= 40 * make(300).length) (hits[muts[k]] ??= []).push(`${wrap}|${JSON.stringify(unit)} true ${(b / make(300).length).toFixed(1)}x mut ${(mb / make(300).length).toFixed(1)}x ratio ${(mb / ma).toFixed(1)}`);
		});
	}
}
for (const [k, v] of Object.entries(hits)) { console.log(k.split("/").at(-1), v.length); v.sort((x, y) => x.length - y.length).slice(0, 6).forEach((l) => console.log("  ", l)); }
