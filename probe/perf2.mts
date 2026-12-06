// perf2.mts ABSDIR: the third round's repeated shapes, read with no budget.
const dir = process.argv[2];
const { shellReadings } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const units: Record<string, string> = {
	"comment bracket per quoted word": `"$(# )" #"\n`,
	"case per quoted word": `"$(case x in x)"" #"\n`,
	"case words on a line": `: "$(case x in x)" `,
	"unclosed brace per quoted word": `"\${ x" #"\n`,
	"unclosed braces on a line": `"\${ a" `,
	"case in each quoted sub": `"$( case )" `,
	"joined dollar per line": "$\\\n(x\n",
	"joined dollar per quoted word": `"$\\\n(x" #"\n`,
	"joined nested unclosed": "$\\\n($(",
	"commit messages": `git commit -m "$(cat <<'EOF'\nfix (closes #12)\nEOF\n)"\n`,
	"joined in sub in joined": "$\\\n(echo $(echo ",
	"heredoc in bracket per line": "(cat <<A)\n",
};
for (const [name, unit] of Object.entries(units)) {
	for (const n of [2000, 20000]) {
		const script = unit.repeat(n);
		const t = performance.now();
		let found = 0;
		try { for (const r of shellReadings(script)) found += (r.all ?? r).length; } catch (e) { found = -1; }
		console.log(`${Math.round(performance.now() - t).toString().padStart(6)} ms ${script.length.toString().padStart(8)} chars ${found.toString().padStart(8)} commands  ${name} x${n}`);
	}
}
