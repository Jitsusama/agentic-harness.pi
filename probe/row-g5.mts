const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const far = (n: number, between: string) => [`cd ${"l".repeat(300)}`, ...Array.from({ length: n }, (_, at) => `cd n${at}`)].join(between);
const files: Record<string, string> = { "run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "list.sh": "gcloud projects describe acme-prod\n", "a0.sh": "echo hi\n" };
const rows: Record<string, string> = {
	a: `${guess(far(400, "; "))}\nbash list.sh\n`,
	b: `${guess(`${far(400, "; ")}; bash a0.sh`)}\nbash list.sh\n`,
	c: `${guess(`${far(400, "; ")}; bash a0.sh`)}\nbash run.sh del.sh\n`,
	d: "bash e.sh\n",
	e: "bash e.sh x\n",
};
files["e.sh"] = rows.c as string;
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(rows)) for (const reading of [2000, 100_000, 16_000_000]) {
		const f = judgeWithScripts(command, PROD as never, (path: string) => files[path], reading) as Record<string, unknown> | null;
		console.log(dir.padEnd(6), name, String(reading).padEnd(9), f === null ? "null" : JSON.stringify({ grave: f.grave, unread: f.unread, scripts: f.scripts, graveIn: f.graveIn }).slice(0, 230));
	}
}
