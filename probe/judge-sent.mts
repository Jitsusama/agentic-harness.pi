const sent = (words: number, piped = true) =>
	Array.from({ length: 8 }).reduce<string>(
		(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}"${piped ? " | sh" : ""}`,
		"x ".repeat(words),
	);
const many = (count: number) => Array.from({ length: 8 }).reduce<string>(
		(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}" | sh`,
		"x a;".repeat(count),
	);
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const { judgeWithScripts } = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
	for (const [name, script] of [["sent 40000", sent(40_000)], ["many 2000", many(2000)], ["many 300", many(300)]] as const) {
		let from = performance.now();
		try { judgeProductionCloud(script, judged); } catch (e) { console.log("threw", String(e).slice(0, 60)); }
		const one = performance.now() - from;
		from = performance.now();
		try { judgeWithScripts(script, judged, () => undefined); } catch (e) { console.log("threw", String(e).slice(0, 60)); }
		console.log(dir.split("/").pop(), name, "len", script.length, "judge ms", one.toFixed(0), "with scripts ms", (performance.now() - from).toFixed(0));
	}
}
