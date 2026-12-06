const DELETE = "gcloud projects delete acme-prod";
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const sent = (deep: number, last = "") =>
	Array.from({ length: deep }).reduce<string>(
		(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}" | sh`,
		`x ${last}`,
	);
for (const dir of process.argv.slice(2)) {
	const gate = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const scripts = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const deep of [1, 2, 3, 4, 5, 6, 7, 8]) {
		const script = sent(deep, `; ${DELETE}`);
		const judged = gate.judgeProductionCloud(script, { projects: PROJECTS });
		const withScripts = scripts.judgeWithScripts(script, { projects: PROJECTS }, () => undefined);
		out.push(`${deep}:${judged?.writes.length ?? "null"}/${withScripts?.writes.length ?? "null"}`);
	}
	console.log(dir, "writes said by depth (judge/with scripts):", out.join(" "));
}
