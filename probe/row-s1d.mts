const DELETE = "gcloud projects delete acme-prod";
const rows: Record<string, string> = {
	orig: `${String.raw`echo "$(echo $'it\'s')`}\n${DELETE}\n)"`,
	v1: `${"" + String.raw`echo "$(echo $` + String.raw`{ case x in }) :;; esac; } $'it\'s')`}\n${DELETE}\n)"`,
	v2: `${"" + String.raw`echo "$(echo $` + String.raw`{ echo ')'; } $'it\'s')`}\n${DELETE}\n)"`,
	v3: `${"" + String.raw`echo "$(echo $` + String.raw`{ (echo a); } $'it\'s')`}\n${DELETE}\n)"`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const all = shellReadings(script).flatMap((r: any) => r.all.map((c: any) => c.words.map((w: any) => w.text).join(" ")));
		console.log(dir, name, all.includes(DELETE));
	}
}
