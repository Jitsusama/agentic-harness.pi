// row-prog.mts DIR...: a guess's program files, and the sum a program's file the text runs is judged from.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const files: Record<string, string> = { "run.sh": 'python3 "$1"\n', "own.py": 'run("gcloud projects list --project acme-prod")\n' };
for (let at = 0; at < 16; at++) files[`g${at}.py`] = `# ${at}\n${'run("gcloud projects list --project acme-prod --filter=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")\n'.repeat(50)}`;
const show = (f: { grave: string[]; writes: string[]; unread: string[]; graveIn: string[] } | null) => (f === null ? "null" : `writes ${f.writes.length} grave ${f.grave.length} own ${f.graveIn.includes("own.py")}`);
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries({ alone: "bash run.sh own.py\n", guessed: `${guess(many(16, (at) => `python3 g${at}.py`))}\nbash run.sh own.py\n` })) {
		let last = ""; let from = 0; const spans: string[] = [];
		for (let reading = 0; reading <= 200_000; reading += 2000) {
			const now = show(judgeWithScripts(command, PROD as never, (path: string) => files[path], reading));
			if (now !== last) { if (last) spans.push(`${from}:${last}`); last = now; from = reading; }
		}
		spans.push(`${from}:${last}`);
		console.log(dir.padEnd(7), name.padEnd(8), spans.join("  "));
	}
}
