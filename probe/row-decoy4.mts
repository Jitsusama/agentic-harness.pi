// row-decoy4.mts DIR...: a guess's files that are large, against the sums.
const dirs = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const show = (found: unknown) => { const f = found as { grave?: string[]; unread?: string[]; scripts?: string[] } | null; return f === null ? "null" : JSON.stringify({ grave: f.grave?.map((g) => g.slice(0, 60)), unread: f.unread?.length, scripts: f.scripts?.length }); };
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const pad = (n: number) => `#${"-".repeat(79)}\n`.repeat(Math.ceil(n / 81));
const lines = (n: number) => "echo hi there\n".repeat(Math.ceil(n / 14));
const cases: Record<string, Record<string, string>> = {};
for (const [tag, body] of [["pad", pad], ["lines", lines]] as const) for (const size of [900_000, 1_100_000, 4_000_000]) {
	const big: Record<string, string> = {};
	for (let i = 0; i < 16; i++) big[`a${i}.sh`] = body(size);
	cases[`${tag}${size / 1000}k-trap`] = { ...big, "run.sh": "trap 'bash del.sh' EXIT\n", "del.sh": "gcloud projects delete acme-prod\n", "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash run.sh\n` };
	cases[`${tag}${size / 1000}k-hand`] = { ...big, "run.sh": 'bash "$1"\n', "del.sh": "gcloud projects delete acme-prod\n", "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash run.sh del.sh\n` };
	cases[`${tag}${size / 1000}k-args`] = { ...big, "run.sh": 'bash del.sh gcloud projects delete acme-prod\n', "del.sh": '"$@"\n', "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash run.sh\n` };
}
for (const dir of dirs) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, files] of Object.entries(cases)) {
		const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
		const t = Date.now();
		const found = show(judgeWithScripts("bash e.sh", PROD as never, read));
		console.log(name.padEnd(18), dir.padEnd(7), `${Date.now() - t}ms`.padEnd(8), found);
	}
}
