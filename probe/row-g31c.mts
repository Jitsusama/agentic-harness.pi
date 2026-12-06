const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const files: Record<string, string> = { "run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "mid.sh": "bash run.sh del.sh\n" };
for (let i = 0; i < 40; i++) files[`a${i}.sh`] = "echo hi\n";
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const word of ["", " x"]) for (const reading of [100, 200, 300, 400, 500, 600]) {
		const text = `${many(15, (at) => `bash a${at}.sh${word}`)}\n`;
		const show = (command: string) => { const f = judgeWithScripts(command, PROD as never, (path: string) => files[path], reading) as { unread: string[] } | null; return f === null ? "null" : f.unread.length; };
		console.log(dir.padEnd(6), JSON.stringify(word), reading, "alone", show(text), "with", show(`${text}${guess("bash mid.sh")}\n`));
	}
}
