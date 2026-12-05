const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const nest = (n: number): string => (n === 0 ? "true" : `echo "$(${nest(n - 1)})"`);
const T: Record<string, string> = {
	light: `cat <<EOF\n$(true)\nEOF\ncurl -X DELETE ${URL}\n`,
	heavy: `cat <<EOF\n$(${nest(6)})\nEOF\ncurl -X DELETE ${URL}\n`,
	torn: `cat <<EOF\n$(${nest(6)})\nEOF\necho \${X:-"}"}\ncurl -X DELETE ${URL}\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, text] of Object.entries(T)) {
		const ask = (r: number) => { try { return judgeWithScripts("bash t.sh", { projects: [{ id: "acme-prod", number: "123456789012" }] } as never, (p: string) => (p.replace(/^\.\//, "") === "t.sh" ? text : undefined), r) !== null; } catch { return false; } };
		let least = -1; for (let r = 50; r < 5000; r++) if (ask(r)) { least = r; break; }
		const gaps: number[] = []; for (let r = least; r < 5000; r++) if (!ask(r)) gaps.push(r);
		console.log(dir, name, "len", text.length, "least", least, "nulls above", gaps.length, gaps.slice(0, 5).join(","));
	}
}
