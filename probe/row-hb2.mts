// row-hb2.mts DIR...: a file main's guess runs one deeper, sixteen runs below an unsure name beside it.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const D = "$";
const fill: Record<string, string> = { "del.sh": `${DELETE}\n`, "mid.sh": "bash del.sh\n", "mid2.sh": "bash mid.sh\n", "run.sh": 'bash "$1"\n' };
for (let i = 0; i < 40; i++) fill[`a${i}.sh`] = "echo hi\n";
const runs = (n: number) => Array.from({ length: n }, (_, at) => `bash a${at}.sh`).join("; ");
const rows: Record<string, string> = {
	deep1: `cat <<${D}[1]\n${runs(16)}\n${D}(bash mid.sh)\n${D}[1]\n`,
	deep2: `cat <<${D}[1]\n${runs(16)}\n${D}(bash mid2.sh)\n${D}[1]\n`,
	handed: `cat <<${D}[1]\n${runs(16)}\n${D}(bash run.sh del.sh)\n${D}[1]\n`,
	plain1: `cat <<E\n${D}(bash mid.sh)\nE\n`,
	two: `cat <<${D}[1]\n${runs(16)}\n${D}[1]\ncat <<E\n${D}(bash mid.sh)\nE\n`,
	twoBefore: `cat <<E\n${D}(bash mid.sh)\nE\ncat <<${D}[1]\n${runs(16)}\n${D}[1]\n`,
	infile: "bash e.sh",
};
fill["e.sh"] = rows.deep1;
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const [name, command] of Object.entries(rows)) {
		const read = (path: string) => fill[path.replace(/^\.\/(?!~)/, "")];
		const f = judgeWithScripts(command, PROD as never, read) as { grave: string[]; unread: string[] } | null;
		out.push(`${name}:${f === null ? "null" : "grave"}`);
	}
	console.log(dir.padEnd(7), out.join(" "));
}
