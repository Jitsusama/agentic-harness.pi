const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const files: Record<string, string> = { "run.sh": 'bash "$1"\n', "del.sh": "gcloud projects delete acme-prod\n" };
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const n of [1000, 1020, 1021, 1022, 1023, 1024, 1025, 1100]) {
		const f = judgeWithScripts(`${many(n, (at) => `bash none${at}.sh`)}\nbash run.sh del.sh\n`, PROD as never, (path: string) => files[path]);
		console.log(dir, n, f === null ? "null" : JSON.stringify(f.grave), f === null ? "" : JSON.stringify(f.unread));
	}
}
