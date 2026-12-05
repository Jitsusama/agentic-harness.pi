const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const SEND = `curl -X DELETE ${URL}`;
const nest = (n: number): string => (n === 0 ? "true" : `echo "$(${nest(n - 1)})"`);
const heavy = `cat <<EOF\n$(${nest(6)})\nEOF\n`;
const C: Record<string, [string, Record<string, string>]> = {
	light: ["bash t.sh", { "t.sh": `cat <<EOF\n$(true)\nEOF\n${SEND}\n` }],
	heavy: ["bash t.sh", { "t.sh": `${heavy}${SEND}\n` }],
	torn: ["bash t.sh", { "t.sh": `${heavy}echo \${X:-"}"}\n${SEND}\n` }],
	second: ["bash t.sh", { "t.sh": `${heavy}echo "\${X:-'}"; ${SEND}; echo "'}"\n` }],
	two: ["bash t.sh; bash u.sh", { "t.sh": `${heavy}echo hi\n`, "u.sh": `${SEND}\n` }],
	twolight: ["bash t.sh; bash u.sh", { "t.sh": `cat <<EOF\n$(true)\nEOF\ngcloud projects list\n`, "u.sh": `${SEND}\n` }],
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, [command, kept]] of Object.entries(C)) {
		const ask = (r: number) => { try { const j = judgeWithScripts(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never, (p: string) => kept[p.replace(/^\.\//, "")], r); return j ? JSON.stringify(j.writes) : "null"; } catch (e) { return "THREW"; } };
		let least = -1; for (let r = 50; r < 6000; r++) if (ask(r).includes("DELETE")) { least = r; break; }
		const gaps: number[] = []; for (let r = least; r < 6000; r++) if (!ask(r).includes("DELETE")) gaps.push(r);
		console.log(dir, name, "least", least, "nulls above", gaps.length, "| at least:", ask(least).slice(0, 120), "| one less:", ask(least - 1).slice(0, 60));
	}
}
