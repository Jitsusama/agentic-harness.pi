const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const D = "gcloud projects delete acme-prod";
const rows: Record<string, string> = {
	a: `cat <<EOF\n$(echo \${X:-'}; ${D}; '})\nEOF\n`,
	b: `cat <<EOF\n$(echo \${X:-'}; ${D}; echo '}')\nEOF\n`,
	c: `cat <<EOF\n$(echo \${X:-"}; ${D}; "})\nEOF\n`,
	d: `cat <<EOF\n$(echo \${X:-'}'; ${D}; echo '}'})\nEOF\n`,
	e: `cat <<EOF\n$(echo \${X:-"}"; ${D}; echo "}"})\nEOF\n`,
	f: `: "$(echo case x in y) ; echo \${X:-'}; ${D}; '}; esac)"\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const f = judgeProductionCloud(script, { projects: PROJECTS }) as { writes: string[]; grave?: string[] } | null;
		console.log(dir.padEnd(7), name, f === null || f === undefined ? "null" : JSON.stringify({ w: f.writes, g: f.grave }).slice(0, 150));
	}
}
