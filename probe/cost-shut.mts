// cost-shut.mts DIR...: HBZALA's 88ea34fd shape, pairs of `echo "$(echo a # (` and `)"` then the delete; alone and below an unsure name.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const NS = (process.env.NS ?? "1000,4000,8000").split(",").map(Number);
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const n of NS) {
		const alone = `${Array.from({ length: n }, () => `echo "${D}(echo a # (\n)"`).join("\n")}\ngcloud projects delete acme-prod\n`;
		const below = `cat <<${D}[1]\n${Array.from({ length: n }, (_, i) => `echo "${D}(echo a # (\n)" ${i}`).join("\n")}\ngcloud projects delete acme-prod\n`;
		const out: string[] = [];
		for (const text of [alone, below]) {
			const t0 = performance.now();
			const f = judgeWithScripts(text, PROD as never, () => undefined);
			out.push(`${Math.round(performance.now() - t0)} ms ${f === null ? "null" : "grave"}`);
		}
		console.log(dir.padEnd(6), String(n).padStart(5), "alone", out[0], "| below", out[1]);
	}
}
