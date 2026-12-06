// row-f15.mts DIR...: a quote or a $'...' met only in a guess, and the sum at which each tree first asks.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const pad = "echo hi there; ".repeat(400);
const tails: Record<string, string> = { word: "bash run.sh del.sh\n", plain: "bash del.sh\n", hid: "bash run.sh hid.sh\n" };
const heads: Record<string, string> = {
	none: "cat <<EOF\n$(echo a)\nEOF\n",
	torn: "cat <<EOF\n$(echo ${X:-'}'})\nEOF\n",
	met: "cat <<EOF\n$(echo $'a')\nEOF\n",
	both: "cat <<EOF\n$(echo ${X:-'}'} $'a')\nEOF\n",
	quoted: `: "$(echo case x in y) ; echo $'a' \${X:-'}'}; esac)"\n`,
};
const show = (f: { grave: string[]; unread: string[]; writes: string[] } | null) => (f === null ? "null" : `${f.grave.includes(DELETE) ? "GRAVE" : f.grave.length ? "grave-other" : f.writes?.length ? "writes" : "found"}${f.unread.length ? "+unread" : ""}`);
for (const [tail, last] of Object.entries(tails)) for (const [head, top] of Object.entries(heads)) {
	const files: Record<string, string> = { "f.sh": `${top}${pad}\n${last}`, "run.sh": 'bash "$1"\n', "del.sh": `${DELETE}\n`, "hid.sh": `K=gcloud; $K projects delete acme-prod\n` };
	const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
	const len = files["f.sh"].length;
	for (const dir of process.argv.slice(2)) {
		const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
		let last = ""; let from = 0; const spans: string[] = [];
		for (let reading = 0; reading <= 8 * len; reading += Math.ceil(len / 40)) {
			const now = show(judgeWithScripts("bash f.sh", PROD as never, read, reading));
			if (now !== last) { if (last) spans.push(`${(from / len).toFixed(2)}:${last}`); last = now; from = reading; }
		}
		spans.push(`${(from / len).toFixed(2)}:${last}`);
		console.log(tail.padEnd(6), head.padEnd(7), dir.padEnd(7), spans.join("  "));
	}
}
