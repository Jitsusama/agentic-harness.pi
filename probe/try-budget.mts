const T = "cat <<EOF\n$(true)\nEOF\ncurl -X DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod\n";
const P = "cat <<EOF\nhello\nEOF\ncurl -X DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod\n";
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, text] of [["guess", T], ["plain", P]] as const) {
		const out: string[] = [];
		for (const r of [150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 1000]) {
			let j: any; try { j = judgeWithScripts("bash t.sh", { projects: [{ id: "acme-prod", number: "123456789012" }] } as never, (p: string) => (p.replace(/^\.\//, "") === "t.sh" ? text : undefined), r); } catch (e) { j = "THREW"; }
			out.push(`${r}:${j === "THREW" ? "T" : j ? (j.writes?.length ?? "?") : "null"}`);
		}
		console.log(dir, name, out.join(" "));
	}
}
