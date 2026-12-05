const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const SEND = `curl -X DELETE ${URL}`;
const many = Array.from({ length: 12 }, (_, at) => `gcloud a${at} list --project acme-prod`).join("; ");
const C: Record<string, [string, Record<string, string>]> = {
	calls: ["bash t.sh", { "t.sh": `cat <<EOF\n$(${many})\nEOF\n${SEND}\n` }],
	calls2: ["bash t.sh; bash u.sh", { "t.sh": `cat <<EOF\n$(${many})\nEOF\necho hi\n`, "u.sh": `${SEND}\n` }],
	direct: [`cat <<EOF\n$(${many})\nEOF\n${SEND}`, {}],
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, [command, kept]] of Object.entries(C)) {
		const ask = (r: number) => { try { const j = name === "direct" ? judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }], budget: { left: r } } as never) : judgeWithScripts(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never, (p: string) => kept[p.replace(/^\.\//, "")], r); return j ? JSON.stringify(j.writes) : "null"; } catch (e) { return "THREW"; } };
		let least = -1; for (let r = 50; r < 9000; r++) if (ask(r).includes("DELETE")) { least = r; break; }
		let gaps = 0; for (let r = least; r < 9000; r++) if (!ask(r).includes("DELETE")) gaps++;
		console.log(dir, name, "least", least, "nulls above", gaps, "| at least:", ask(least).slice(0, 200), "| one less:", ask(least - 1).slice(0, 60));
	}
}
