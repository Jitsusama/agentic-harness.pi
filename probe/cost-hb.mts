const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const n = Number(process.env.N ?? 200);
const line = process.env.LINE ?? `echo "${D}{ (echo case x); } it's"`;
const script = `${`${line}\n`.repeat(n)}gcloud projects delete acme-prod\n`;
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const t = performance.now();
	const f = judgeWithScripts(script, PROD as never, () => undefined);
	console.log(dir, n, Math.round(performance.now() - t), "ms", f === null ? "null" : "grave", JSON.stringify((globalThis as any).BES ?? {}));
}
