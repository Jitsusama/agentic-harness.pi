const dirs = process.argv.slice(2);
const esc = (t: string) => t.replace(/[\\`$]/g, "\\$&");
let ticks = "x ".repeat(5000);
for (let k = 0; k < 8; k++) ticks = '"`\\" \\" ' + esc(ticks) + '`"';
let ticks2 = "x ".repeat(5000);
for (let k = 0; k < 8; k++) ticks2 = '`\\" \\" ' + esc(ticks2) + '`';
const L = 10000;
let docs = ""; let ends = "";
for (let k = 1; k <= 8; k++) { docs += `cat <<E${k}\n\${ $(# )\n`; ends = `E${k}\n` + ends; }
const nested = docs + ": " + "x".repeat(L) + "\n" + ends;
const rep = `cat <<E\n\${ x\n$(# )\n`.repeat(9) + ": x\n".repeat(800);
const fed = nested.replace(/cat <</g, "bash <<");
const body = (n: number) => `cat <<EOF\n${`\${ "$(case x in x)"; }\n`.repeat(n)}EOF\n`;
const dflt = (n: number) => `echo \${X:-${`"$(case x in x)" `.repeat(n)}}\n`;
const shapes: Record<string, string> = { ticks, ticks2, nested, rep, fed, "body 300": body(300), "body 600": body(600), "default 300": dflt(300), "default 600": dflt(600) };
for (const d of dirs) {
	const f = (await import(`${d}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
	console.log(d.split("/").at(-1));
	for (const [name, s] of Object.entries(shapes)) {
		const b = { left: 1e9 }; const t = performance.now(); let n = 0;
		try { n = f(s, 0, b).length; } catch (e) { n = -1; }
		console.log("  ", name.padEnd(12), String(s.length).padStart(7), "chars", ((1e9 - b.left) / s.length).toFixed(0).padStart(6) + "x", String(Math.round(performance.now() - t)).padStart(6), "ms", n, "commands");
	}
}
