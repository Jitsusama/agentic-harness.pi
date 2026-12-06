const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const files: Record<string, string> = { "run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "mid.sh": "bash run.sh del.sh\n" };
for (let i = 0; i < 40; i++) files[`a${i}.sh`] = `echo hi ${i}\n`;
const rows: Record<string, string> = {
	"count-15": `${many(15, (at) => `bash a${at}.sh`)}\n${guess("bash mid.sh")}\n`,
	"two": `bash a0.sh\n${guess("bash mid.sh")}\n`,
	"none": `${guess("bash mid.sh")}\n`,
	"hand": `${guess("bash run.sh del.sh")}\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(rows)) for (const reading of [300, 400, 500, 600, 700]) {
		const f = judgeWithScripts(command, PROD as never, (path: string) => files[path], reading) as { grave: string[]; unread: string[] } | null;
		console.log(dir.padEnd(6), name.padEnd(8), reading, f === null ? "null" : `${JSON.stringify(f.grave).slice(0, 40)} unread ${JSON.stringify(f.unread)}`);
	}
}
