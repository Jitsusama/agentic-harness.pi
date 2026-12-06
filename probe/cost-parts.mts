const dirs = process.argv.slice(2);
const three = `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n`;
const parts = [`: ${"x".repeat(3000)}\n(${three.repeat(100)})`, `$(${three}`.repeat(100), `(${three}`.repeat(100)];
for (const d of dirs) { const f = (await import(`${d}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
  console.log(d.split("/").at(-1), parts.map((s) => { const b = { left: 1e6 }; try { f(s, 0, b); } catch { return "spent"; } return ((1e6 - b.left) / s.length).toFixed(0) + "x"; }).join(" ")); }
const f = (await import(`${dirs[0]}/lib/core/internal/guardian/cloud-shell.ts`)).shellCommands;
const s = `echo "\${ ${"{ ".repeat(200_000)}`; const t = performance.now(); f(s); console.log("groups ms", Math.round(performance.now() - t));
