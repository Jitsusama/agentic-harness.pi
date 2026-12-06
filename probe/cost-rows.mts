const dir = process.argv[2];
const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const cost = (script: string) => { const budget = { left: 1e9 }; const t = performance.now(); shellReadings(script, budget); return `${1e9 - budget.left} of ${script.length} chars, ${Math.round(performance.now() - t)} ms`; };
console.log(dir, "once", cost(`cat <<$(x)\nit's prose\n${"echo one two\n".repeat(400)}`));
console.log(dir, "cap", cost(`cat <<$'a b'\n${"x \\\n".repeat(4_000)}`));
console.log(dir, "whole", cost(`cat <<$'a b'\n${"x \\\n".repeat(70_000)}a b\ngcloud projects delete acme-prod\n`));
