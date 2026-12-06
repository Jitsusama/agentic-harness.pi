const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const bigs = Array.from({ length: 8 }, (_, at) => `big${at}.sh`);
const files: Record<string, string> = { "del.sh": `${DELETE}\n`, ...Object.fromEntries(bigs.map((path) => [path, `# ${path}\n${"echo a $1\n".repeat(100)}`])) };
const large = `${bigs.map((path) => `bash ${path} x`).join("; ")}\n`;
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const n of [200, 600, 1000]) for (const reading of [2_000, 4_000, 6_000, 10_000]) {
		files["pad.sh"] = `# ${"-".repeat(n)}\nbash "$1"\n`;
		const f = judgeWithScripts(`${large}${guess("bash pad.sh del.sh")}\n`, PROD as never, (path: string) => files[path], reading) as { grave: string[]; unread: string[] } | null;
		console.log(dir.padEnd(6), n, reading, f === null ? "null" : `${JSON.stringify(f.grave).slice(0, 40)} unread ${f.unread.length} pad ${f.unread.includes("pad.sh")}`);
	}
}
