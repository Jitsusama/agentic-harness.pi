// cost-hand.mts DIR...: what a chain of scripts handed on costs to read, by how deep.
const D = "gcloud projects delete acme-prod";
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const leafs: Record<string, string> = {
	braces: `echo "\${ ${D}; }"`,
	ticks: "echo `echo \\`echo a\\``; " + D,
	heredoc: `cat <<EOF\n$(${D})\nEOF`,
	many: `${"echo `a` \"${ b; }\" $(c); ".repeat(200)}`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	for (const [name, leaf] of Object.entries(leafs)) {
		for (const how of ["eval", "bash -c"]) {
			const out: string[] = [];
			for (const deep of [1, 2, 3, 5, 8, 9]) {
				let script = leaf;
				for (let i = 0; i < deep; i++) script = `${how} ${q(script)}`;
				const budget = { left: 50_000_000 };
				const from = performance.now();
				let n = -1, del = 0;
				try { const r = shellReadings(script, budget); n = r.reduce((s: number, x: any) => s + x.all.length, 0); del = r.reduce((s: number, x: any) => s + x.all.filter((c: any) => c.words.map((w: any) => w.text).join(" ") === D).length, 0); } catch (e) { n = -2; }
				out.push(`${deep}:${script.length}c/${n}cmd/${del}del/${50_000_000 - budget.left}sp/${Math.round(performance.now() - from)}ms`);
			}
			console.log(dir, "|", name, "|", how, "|", out.join("  "));
		}
	}
}
