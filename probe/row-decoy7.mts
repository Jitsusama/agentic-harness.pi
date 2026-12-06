// row-decoy7.mts DIR...: a guessed file whose reading as bash is cut short in judging, by the sum.
const dirs = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;
const long = "echo hi; ".repeat(60);
const text = (word: string) => String.raw`echo $'it\'s ${word}'; ${DELETE}; bash -c '${long}'`;
const files: Record<string, string> = { "g.sh": text("guessing"), "deploy.sh": text("starting") };
const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
const len = files["g.sh"].length;
const cases: Record<string, string> = { alone: guess("bash g.sh"), both: `${guess("bash g.sh")}; bash deploy.sh` };
for (const dir of dirs) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(cases)) {
		let last = ""; let from = 0;
		for (let reading = len; reading <= 6 * len; reading += 4) {
			const f = judgeWithScripts(command, PROD as never, read, reading) as { grave: string[]; unread: string[] } | null;
			const now = f === null ? "null" : `unread ${f.unread.join(",")} grave ${f.grave.map((g) => (g === DELETE ? "D" : g.includes(" in ") ? `in:${g.split(" in ")[1]?.slice(0, 9)}` : "?")).join(",")}`;
			if (now !== last) { if (last) console.log(name.padEnd(6), dir.padEnd(7), `${from}..${reading - 4}`.padEnd(12), last); last = now; from = reading; }
		}
		console.log(name.padEnd(6), dir.padEnd(7), `${from}..`.padEnd(12), last, "len", len);
	}
}
