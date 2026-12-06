// row-council.mts DIR...: the council's rows on the mend (F12, F13, F14), each traced by hand there and run here.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const many = (n: number, what: (at: number) => string) => Array.from({ length: n }, (_, at) => what(at)).join("; ");
const HANDS = 'bash "$1"\n';
const fill: Record<string, string> = {};
for (let i = 0; i < 40; i++) fill[`a${i}.sh`] = `echo hi ${i}\n`;
const rows: Record<string, { command: string; files: Record<string, string> }> = {
	// F12: a guess names the same run the text's own reading makes one file deeper.
	f12: { command: `${guess(`bash run.sh del.sh; ${many(16, (at) => `bash a${at}.sh`)}`)}\nbash q.sh\n`, files: { ...fill, "q.sh": "bash run.sh del.sh\n", "run.sh": HANDS, "del.sh": `${DELETE}\n` } },
	f12file: { command: "bash e.sh", files: { ...fill, "e.sh": `${guess(`bash run.sh del.sh; ${many(16, (at) => `bash a${at}.sh`)}`)}\nbash q.sh\n`, "q.sh": "bash run.sh del.sh\n", "run.sh": HANDS, "del.sh": `${DELETE}\n` } },
	// F12 simpler: the guess names the very file the own reading runs one deeper.
	f12b: { command: `${guess(`bash del.sh; ${many(16, (at) => `bash a${at}.sh`)}`)}\nbash q.sh\n`, files: { ...fill, "q.sh": "bash mid.sh\n", "mid.sh": "bash del.sh\n", "del.sh": `bash fin.sh\n`, "fin.sh": `${DELETE}\n` } },
	// F13: a sure file with a long word whose text holds a guess that sources many.
	f13: { command: `bash e.sh ${"w".repeat(100_000)}`, files: { "e.sh": `${guess(many(200, (at) => `. b${at}.sh`))}\nbash run.sh del.sh\n`, "run.sh": HANDS, "del.sh": `${DELETE}\n` } },
	// F14: a guess takes the same steps as a real as-bash reading.
	f14: {
		command: `${guess(many(16, (at) => `bash a${at}.sh`))}\nbash run.sh mid.sh\n`,
		files: { ...fill, "run.sh": HANDS, "mid.sh": String.raw`echo $'it\'s' && bash del.sh; echo it\'s; echo $'a\' : "$(echo case x in y) ; bash del.sh; esac)" \''` + "\n", "del.sh": `${DELETE}\n` },
	},
};

if (process.env.EMIT) {
	const { writeFileSync } = await import("node:fs");
	for (const [name, row] of Object.entries(rows)) {
		const parts = Object.entries(row.files).map(([path, text]) => `cat > ${path} <<'XEOF_${name}'\n${text.endsWith("\n") ? text : `${text}\n`}XEOF_${name}\n`);
		writeFileSync(`${process.env.EMIT}/council-${name}.sh`, `${parts.join("")}cat > the-command.sh <<'XEOF_${name}'\n${row.command.endsWith("\n") ? row.command : `${row.command}\n`}XEOF_${name}\nbash the-command.sh\n`);
	}
}
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, row] of Object.entries(rows)) {
		if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue;
		const read = (path: string) => row.files[path.replace(/^\.\/(?!~)/, "")];
		const f = judgeWithScripts(row.command, PROD as never, read) as { grave: string[]; unread: string[]; writes?: unknown[] } | null;
		console.log(dir.padEnd(7), name.padEnd(8), f === null ? "null" : `grave ${JSON.stringify(f.grave).slice(0, 120)} unread ${JSON.stringify(f.unread).slice(0, 80)}`);
	}
}
