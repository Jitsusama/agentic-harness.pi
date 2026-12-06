// cost-lt.mts DIR...: how long each judges a line of N `<` (env N, default 80000), with and without a backslash at its end.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const n = Number(process.env.N ?? 80000);
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [what, text] of [["plain", `echo ${"<".repeat(n)}\ngcloud projects delete acme-prod\n`], ["joined", `echo ${"<".repeat(n)}\\\ngcloud projects delete acme-prod\n`], ["many lines", `${"echo << a\n".repeat(n / 10)}gcloud projects delete acme-prod\n`]] as const) {
		const t = performance.now();
		let found; try { found = judgeWithScripts(text, PROD as never, () => undefined); } catch (e) { found = String(e).slice(0, 60); }
		console.log(dir, what, Math.round(performance.now() - t), "ms", JSON.stringify(found?.grave ?? found)?.slice(0, 80));
	}
}
