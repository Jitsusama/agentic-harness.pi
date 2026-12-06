const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const D = "gcloud projects delete acme-prod";
const line = `: ${"x".repeat(1000)}\n`;
const rows: Record<string, string> = {};
for (const n of [100, 1000, 2500, 3200, 4500, 5800]) {
	rows[`tick${n}`] = "cat <<`a`\n" + line.repeat(n) + D + "\n";
	rows[`sure${n}`] = "cat <<a\nx\na\n" + line.repeat(n) + D + "\n";
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, script] of Object.entries(rows)) {
		let out: string;
		try {
			const f = judgeProductionCloud(script, { projects: PROJECTS }) as any;
			out = f === null || f === undefined ? "null" : JSON.stringify(f).slice(0, 110);
		} catch (e) { out = "THREW " + String(e).slice(0, 80); }
		console.log(dir.padEnd(7), name.padEnd(9), script.length, out);
	}
}
