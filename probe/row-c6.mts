// row-c6.mts DIR...: guesses as bash and the judgement as bash (c6), and a guess only the judgement as ever comes to (c11).
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const amp = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join(" && ");
const fill: Record<string, string> = {};
for (let i = 0; i < 40; i++) { fill[`a${i}.sh`] = `echo hi ${i}\n`; fill[`b${i}.sh`] = `echo ho ${i}\n`; }
const past = (runs: string) => String.raw`echo $'it\'s' && ${runs}; echo it\'s`;
const base = { ...fill, "run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "q.sh": "bash run.sh del.sh\n", "w.sh": "cat <<EOF\n$(bash del.sh)\nEOF\n" };
const rows: Record<string, string> = {
	c6: `${guess(`echo $'a'; bash run.sh del.sh; ${many(16, (at) => `bash a${at}.sh`)}`)}\n${past("bash q.sh")}\n`,
	c11a: `${past(amp(16, (at) => `bash b${at}.sh`))}\nbash w.sh\n`,
	c11b: `${past(amp(16, (at) => `bash b${at}.sh`))}\nbash run.sh w.sh\n`,
	c11c: `bash run.sh w.sh\n${past(amp(16, (at) => `bash b${at}.sh`))}\n`,
};
if (process.env.EMIT) {
	const { writeFileSync } = await import("node:fs");
	for (const [name, command] of Object.entries(rows)) {
		const parts = Object.entries(base).map(([path, text]) => `cat > ${path} <<'XEOF'\n${text}XEOF\n`);
		writeFileSync(`${process.env.EMIT}/council-${name}.sh`, `${parts.join("")}cat > the-command.sh <<'XEOF'\n${command}XEOF\nbash the-command.sh\n`);
	}
}
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(rows)) {
		const f = judgeWithScripts(command, PROD as never, (path: string) => (base as Record<string, string>)[path]) as { grave: string[]; unread: string[]; scripts: string[] } | null;
		console.log(dir.padEnd(7), name.padEnd(6), f === null ? "null" : `grave ${JSON.stringify(f.grave)} unread ${JSON.stringify(f.unread).slice(0, 60)} scripts ${f.scripts.length}`);
	}
}
