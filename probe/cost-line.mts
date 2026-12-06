// cost-line.mts DIR...: LINEJSON (a JSON string) repeated N times, then the delete; the time each takes.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const line = JSON.parse(process.env.LINEJSON ?? '"echo"');
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const n of (process.env.NS ?? "15,30,60").split(",").map(Number)) {
		const script = `${`${line}\n`.repeat(n)}gcloud projects delete acme-prod\n`;
		let reads = 0;
		const t = performance.now();
		const f = judgeWithScripts(script, PROD as never, () => { reads++; return "echo hi\n"; });
		out.push(`${n}: ${Math.round(performance.now() - t)} ms ${f === null ? "null" : "grave"} reads ${reads}`);
	}
	console.log(dir.padEnd(7), out.join(" | "));
}
