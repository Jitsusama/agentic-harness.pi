// row-decoy2.mts DIR...: variants of HBZALA's row of 05:34Z, one line each: a guess's runs against each limit.
const dirs = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const show = (found: unknown) => { const f = found as { grave?: string[]; unread?: string[]; scripts?: string[] } | null; return f === null ? "null" : process.env.FULL ? JSON.stringify({grave: f.grave, unread: f.unread}) : `grave ${f.grave?.length} unread ${f.unread?.length} scripts ${f.scripts?.length}`; };
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const base: Record<string, string> = { "run.sh": "trap 'bash del.sh' EXIT\n", "del.sh": "gcloud projects delete acme-prod\n" };
for (let i = 0; i < 40; i++) base[`a${i}.sh`] = "echo hi\n";
const cases: Record<string, Record<string, string>> = {
	row16: { "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash run.sh\n` },
	row40: { "e.sh": `${guess(many(40, (i) => `bash a${i}.sh`))}\nbash run.sh\n` },
	handed16: { "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash run.sh del.sh\n`, "run.sh": 'bash "$1"\n' },
	handed40: { "e.sh": `${guess(many(40, (i) => `bash a${i}.sh`))}\nbash run.sh del.sh\n`, "run.sh": 'bash "$1"\n' },
	tried1100: { "e.sh": `${guess(many(1100, (i) => `bash n${i}.sh`))}\nbash run.sh\n` },
	triedHanded: { "e.sh": `${guess(many(1100, (i) => `bash n${i}.sh`))}\nbash run.sh del.sh\n`, "run.sh": 'bash "$1"\n' },
	read1100: { "e.sh": `${guess(many(1100, (i) => `bash a0.sh w${i}`))}\nbash del.sh\nbash run.sh\n`, "run.sh": "bash del.sh acme-prod\n", "del.sh": "gcloud projects delete $1\n", "a0.sh": "echo $1\n" },
	deep: { "e.sh": `${guess(many(16, (i) => `bash a${i}.sh`))}\nbash b1.sh\n`, "b1.sh": "bash b2.sh\n", "b2.sh": "bash b3.sh\n", "b3.sh": "bash del.sh\n" },
	heredoc16: { "e.sh": `cat <<EOF\n$(${many(16, (i) => `bash a${i}.sh`)})\nEOF\nbash run.sh\n` },
	heredocDel: { "e.sh": `${many(15, (i) => `bash a${i}.sh`)}\ncat <<EOF\n$(bash del.sh)\nEOF\n` },
	heredocOwn: { "e.sh": `cat <<EOF\n$(bash del.sh)\nEOF\n` },
	readWords: { "e.sh": `${guess(many(1100, (i) => `bash a0.sh w${i}`))}\nbash del.sh\nbash run.sh\n`, "run.sh": "bash del.sh gcloud projects delete acme-prod\n", "del.sh": '"$@"\n', "a0.sh": "echo $1\n" },
	again: { "e.sh": "bash p.sh; bash q.sh\n", "p.sh": `${guess("bash a0.sh; bash c2.sh")}\n`, "c2.sh": "bash c3.sh\n", "c3.sh": "bash c4.sh\n", "c4.sh": `${many(4200, (i) => `bash a0.sh w${i}`)}\n`, "q.sh": "bash del.sh; bash m2.sh\n", "m2.sh": "bash m3.sh\n", "m3.sh": "bash m4.sh\n", "m4.sh": "bash del.sh gcloud projects delete acme-prod\n", "del.sh": '"$@"\n', "a0.sh": "echo $1\n" },
	nestedHand: { "e.sh": `${guess("bash g.sh")}\nbash run.sh del.sh\n`, "g.sh": `${many(40, (i) => `bash a${i}.sh`)}\n`, "run.sh": 'bash r2.sh "$1"\n', "r2.sh": 'bash "$1"\n' },
	sourced: { "e.sh": `${guess(many(40, (i) => `. a${i}.sh`))}\nbash run.sh del.sh\n`, "run.sh": 'bash "$1"\n' },
	guessLimit: { "e.sh": `${guess(`${many(20, (i) => `bash a${i}.sh`)}; bash del.sh`)}\n` },
	mainLooked: { "e.sh": `${many(1100, (i) => `bash run.sh n${i}.sh`)}\nbash run.sh del.sh\n`, "run.sh": 'bash "$1"\n' },
	nested: { "e.sh": `${guess("bash g.sh")}\nbash run.sh\n`, "g.sh": `${many(20, (i) => `bash a${i}.sh`)}\n` },
};
for (const dir of dirs) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, over] of Object.entries(cases)) {
		const files = { ...base, ...over };
		const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
		console.log(name.padEnd(12), dir.padEnd(7), "file:", show(judgeWithScripts(name === "sourced" ? "bash e.sh w" : "bash e.sh", PROD as never, read)).padEnd(34), "| command:", show(judgeWithScripts(files["e.sh"] ?? "", PROD as never, read)));
	}
}
