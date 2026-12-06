const DELETE = "gcloud projects delete acme-prod";
const script = `$\\\n($\\\n{ $($\\\n(${DELETE}`;
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const all = shellReadings(script).flatMap((r: any) => r.all.map((c: any) => c.words.map((w: any) => w.text).join(" ")));
	console.log(dir, all.filter((one: string) => one === DELETE).length, shellReadings(script).length);
}
