const DELETE = "gcloud projects delete acme-prod";
const rows: Record<string, string> = {
	a: `echo "$(echo \${ cat <<E\n)\nE\n} $'\\'' ) # '\n${DELETE}\n)"`,
	b: `echo "$(echo \${ echo \\); } $'\\'' ) # '\n${DELETE}\n)"`,
	c: `echo "$(echo \${ echo ')'; } $'\\'' ) # '\n${DELETE}\n)"`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const all = shellReadings(script).flatMap((r: any) => r.all.map((c: any) => c.words.map((w: any) => w.text).join(" ")));
		console.log(dir, name, all.includes(DELETE));
	}
}
