const D = "gcloud projects delete acme-prod";
const dq = (t: string) => t.replace(/[\\"$`]/g, "\\$&");
const sent = (n: number) => Array.from({ length: 8 }).reduce<string>((inside) => `eval "${dq(inside)}" | sh`, "x ".repeat(n));
const up = Array.from({ length: 8 }).reduce<string>((inside) => `$(${inside})`, `eval "${D}"`);
const up7 = Array.from({ length: 7 }).reduce<string>((inside) => `$(${inside})`, `eval "${D}"`);
for (const dir of process.argv.slice(2)) {
	const m = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const has = (s: string) => m.shellReadings(s).flat().filter((c: any) => c.words.map((w: any) => w.text).join(" ") === D).length;
	const t = (s: string) => { const from = performance.now(); m.shellCommands(s); return (performance.now() - from).toFixed(0) + " ms"; };
	console.log(dir.split("/").pop(), "up8", has(up), "up7", has(up7), "sent1000", t(sent(1000)), "sent4000", t(sent(4000)), "sent40000", t(sent(40000)));
}
