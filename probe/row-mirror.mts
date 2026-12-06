// row-mirror.mts DIR...: the text's own runs spend the rest's sums and counts; a guess runs the delete. Spans of the sum where it is found.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const far = (n: number, between: string) => [`cd ${"l".repeat(300)}`, ...Array.from({ length: n }, (_, at) => `cd n${at}`)].join(between);
const files: Record<string, string> = {
	"run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "mid.sh": "bash run.sh del.sh\n",
	"words.sh": '"$@"\n', "rw.sh": `bash words.sh ${DELETE}\n`,
	"g.sh": "bash run.sh del.sh\n",
	"src.sh": ". run.sh\n",
};
for (let i = 0; i < 40; i++) { files[`big${i}.sh`] = `# ${i}\n${"echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa $1\n".repeat(20)}`; files[`a${i}.sh`] = `echo hi ${i}\n`; }
const bigs = many(8, (at) => `bash big${at}.sh x`);
files["bigs.sh"] = `${bigs}\n`;
files["far.sh"] = `${far(400, "\n")}\n`;
files["gfar.sh"] = `${far(400, "\n")}\nbash run.sh del.sh\n`;
files["many-src.sh"] = `${Array.from({ length: 60 }, (_, at) => `. a${at % 40}.sh`).join("\n")}\n`;
const rows: Record<string, string> = {
	"sum-mid": `${bigs}\n${guess("bash mid.sh")}\n`,
	"sum-hand": `${bigs}\n${guess("bash run.sh del.sh")}\n`,
	"sum-file": `bash e1.sh\n`,
	"sum-stand": `${bigs}\n${guess("bash g.sh")}\n`,
	"place-cmd": `${far(400, "; ")}\n${guess("bash run.sh del.sh")}\n`,
	"place-file": `bash e2.sh\n`,
	"place-far": `bash far.sh\n${guess("bash mid.sh")}\n`,
	"place-src": `bash many-src.sh ${"w ".repeat(40)}\n${guess(`bash src.sh del.sh`)}\n`,
	"place-gfar": `bash far.sh\n${guess("bash gfar.sh")}\n`,
	"read-1100": `${many(1100, (at) => `bash a0.sh w${at}`)}\n${guess("bash rw.sh")}\n`,
	"count-15": `${many(15, (at) => `bash a${at}.sh`)}\n${guess("bash g.sh")}\n`,
	"count-src": `bash e3.sh w\n`,
	"read-again": `${many(1100, (at) => `bash words.sh w${at}`)}\n${guess(`bash words.sh ${DELETE}`)}\n`,
	"deep-a": "bash words.sh; bash p.sh; bash q.sh\n",
	"deep-b": "bash words.sh; bash q.sh; bash p.sh\n",
	"g5-a": `${guess(far(400, "; "))}\nbash a0.sh\n`,
	"g5-b": "bash e5.sh\n",
	"g5-c": `${guess(`${far(400, "; ")}; bash a1.sh`)}\nbash a0.sh\n`,
	"g5-d": "bash e6.sh\n",
	"pl-two": "bash far.sh; bash e7.sh\n",
	"count-16w": `${many(16, (at) => `bash a${at}.sh`)}\n${guess("bash run.sh del.sh")}\n`,
};
files["e5.sh"] = `${guess(far(400, "; "))}\nbash a0.sh\n`;
files["e6.sh"] = `${guess(`${far(400, "; ")}; bash a1.sh`)}\nbash a0.sh\n`;
files["e7.sh"] = `${guess("bash run.sh del.sh")}\n`;
files["p.sh"] = `${guess("bash m2.sh")}\n`; files["m2.sh"] = "bash m3.sh\n"; files["m3.sh"] = "bash m4.sh\n"; files["m4.sh"] = `bash words.sh ${DELETE}\n`;
files["q.sh"] = "bash c2.sh\n"; files["c2.sh"] = "bash c3.sh\n"; files["c3.sh"] = "bash c4.sh\n"; files["c4.sh"] = `${many(4200, (at) => `bash words.sh w${at}`)}\n`;
files["e1.sh"] = rows["sum-hand"] as string;
files["e2.sh"] = rows["place-cmd"] as string;
files["e3.sh"] = `${many(15, (at) => `. a${at}.sh`)}\n${guess(". g.sh")}\n`;
const only = new RegExp(process.env.ONLY ?? ".");
const sums = process.env.SUMS ? process.env.SUMS.split(",").map(Number) : Array.from({ length: 81 }, (_, at) => at * 250);
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(rows)) {
		if (!only.test(name)) continue;
		let last = ""; let from = 0; const spans: string[] = [];
		for (const reading of [...sums, 16_000_000]) {
			const f = judgeWithScripts(command, PROD as never, (path: string) => files[path], reading) as { grave: string[]; unread: string[] } | null;
			const now = f === null ? "null" : `${f.grave.includes(DELETE) ? "DEL" : "no"}${f.grave.length > 1 ? `+${f.grave.length - 1}` : ""}${f.unread.length ? `u${f.unread.length}` : ""}${(f as never as {scripts: string[]}).scripts.includes("a1.sh") ? "a1" : ""}`;
			if (now !== last) { if (last) spans.push(`${from}:${last}`); last = now; from = reading; }
		}
		spans.push(`${from}:${last}`);
		console.log(dir.padEnd(6), name.padEnd(11), spans.join(" "));
	}
}
