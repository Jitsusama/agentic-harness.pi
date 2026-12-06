// row-decoy6.mts DIR...: sixteen large guessed files, no two alike, above a file handed its name two files down.
const dirs = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const show = (found: unknown) => { const f = found as { grave?: string[]; unread?: string[]; scripts?: string[] } | null; return f === null ? "null" : JSON.stringify({ grave: f.grave?.map((g) => g.slice(0, 50)), unread: f.unread?.length, scripts: f.scripts?.length }); };
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const bodies: Record<string, (i: number) => string> = {
	pad: (i) => `# ${i}\n${`#${"-".repeat(79)}\n`.repeat(13_581)}`,
	lines: (i) => `echo ${i}\n${"echo hi there\n".repeat(78_572)}`,
	quoted: (i) => `echo ${i}\n${"echo \"$(echo hi there)\"\n".repeat(45_834)}`,
	dollar: (i) => `echo ${i}\n${"echo $'it\\'s' there\n".repeat(57_895)}`,
};
const BASE = { "mid.sh": "bash run.sh del.sh\n", "run.sh": 'bash "$1"\n', "del.sh": "gcloud projects delete acme-prod\n" };
for (const dir of dirs) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, body] of Object.entries(bodies)) for (const word of ["", " x"]) {
		const files: Record<string, string> = { ...BASE, "e.sh": `${guess(many(16, (i) => `bash a${i}.sh${word}`))}\nbash mid.sh\n` };
		for (let i = 0; i < 16; i++) files[`a${i}.sh`] = body(i);
		const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
		const t = Date.now();
		const found = show(judgeWithScripts("bash e.sh", PROD as never, read));
		console.log(`${name}${word}`.padEnd(10), dir.padEnd(7), `${Date.now() - t}ms`.padEnd(8), found);
	}
}
