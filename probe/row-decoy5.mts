// row-decoy5.mts DIR...: what a guess costs to place, fill and hand on, against the sums.
const dirs = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const show = (found: unknown) => { const f = found as { grave?: string[]; unread?: string[]; scripts?: string[] } | null; return f === null ? "null" : process.env.FULL ? JSON.stringify({ grave: f.grave?.map((g) => g.slice(0, 60)), unread: f.unread, scripts: f.scripts?.slice(-4) }) : `grave ${f.grave?.length} unread ${f.unread?.length} scripts ${f.scripts?.length}`; };
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const pad = (n: number) => `#${"-".repeat(79)}\n`.repeat(Math.ceil(n / 81));
const PAST = "l".repeat(4097);
const cds = (n: number, sep: string) => [`cd ${PAST}`, ...Array.from({ length: n }, (_, at) => `cd n${at}`)].join(sep);
const BASE = { "run.sh": 'bash "$1"\n', "del.sh": "gcloud projects delete acme-prod\n" };
const big: Record<string, string> = {};
for (let i = 0; i < 16; i++) big[`a${i}.sh`] = pad(1_100_000);
const WORD = "w".repeat(100_000);
const cases: Record<string, Record<string, string>> = {
	placeFile: { ...BASE, "far.sh": `${cds(28_000, "\n")}\n`, "e.sh": `${guess("bash far.sh")}\nbash run.sh del.sh\n` },
	placeFileWords: { ...BASE, "far.sh": `${cds(28_000, "\n")}\n`, "e.sh": `${guess("bash far.sh x")}\nbash run.sh del.sh\n` },
	placeReading: { ...BASE, "e.sh": `${guess(cds(28_000, "; "))}\nbash run.sh del.sh\n` },
	fills: { ...BASE, ...big, "e.sh": `${guess(many(16, (i) => `bash a${i}.sh x`))}\nbash run.sh del.sh\n` },
	placeFileDeep: { ...BASE, "mid.sh": "bash run.sh del.sh\n", "far.sh": `${cds(28_000, "\n")}\n`, "e.sh": `${guess("bash far.sh")}\nbash mid.sh\n` },
	placeFileDeepW: { ...BASE, "mid.sh": "bash run.sh del.sh\n", "far.sh": `${cds(28_000, "\n")}\n`, "e.sh": `${guess("bash far.sh x")}\nbash mid.sh m\n` },
	sourcedDeep: { ...BASE, "mid.sh": "bash run.sh del.sh\n", "s.sh": `${Array.from({ length: 200 }, (_, i) => `. b${i}.sh`).join("\n")}\n`, "e.sh": `${guess(`bash s.sh ${WORD}`)}\nbash mid.sh\n` },
	sourcedDeepW: { ...BASE, "mid.sh": "bash run.sh del.sh\n", "s.sh": `${Array.from({ length: 200 }, (_, i) => `. b${i}.sh`).join("\n")}\n`, "e.sh": `${guess(`bash s.sh ${WORD}`)}\nbash mid.sh m\n` },
	sourcedWords: { ...BASE, "s.sh": `${Array.from({ length: 200 }, (_, i) => `. b${i}.sh`).join("\n")}\n`, "e.sh": `${guess(`bash s.sh ${WORD}`)}\nbash run.sh del.sh\n` },
};
for (const dir of dirs) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, files] of Object.entries(cases)) {
		const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
		let t = Date.now();
		const asFile = show(judgeWithScripts("bash e.sh", PROD as never, read));
		const fileMs = Date.now() - t;
		t = Date.now();
		const asCommand = show(judgeWithScripts(files["e.sh"], PROD as never, read));
		console.log(name.padEnd(15), dir.padEnd(7), `file: ${asFile}`.padEnd(40), `${fileMs}ms`.padEnd(8), `| command: ${asCommand}`, `${Date.now() - t}ms`);
	}
}
