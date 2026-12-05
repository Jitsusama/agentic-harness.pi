const D = "gcloud projects delete acme-prod";
const scripts = [
 'echo $\\\n(case$\\\n{ $($\\\n(\\\ngcloud projects delete acme-prod\nEOF\n; }',
 'echo $\\\n(case$\\\n{ $($\\\n(gcloud projects delete acme-prod\n; }',
 '$\\\n(: $\\\n{ $($\\\n(gcloud projects delete acme-prod',
 '$\\\n($\\\n{ $($\\\n(gcloud projects delete acme-prod',
 '$\\\n{ $($\\\n(gcloud projects delete acme-prod',
 '$\\\n($($\\\n(gcloud projects delete acme-prod',
 '$\\\n(x $\\\n{ $(gcloud projects delete acme-prod',
];
for (const dir of process.argv.slice(2)) {
	const m = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	console.log(dir.split("/").pop(), scripts.map((s) => m.shellReadings(s).flat().filter((c: any) => c.words.map((w: any) => w.text).join(" ") === D).length).join(" "));
}
