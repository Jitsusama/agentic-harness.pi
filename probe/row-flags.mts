// row-flags.mts DIR...: what the sums stand at after texts whose quote, $'...' or sooner bracket only a guess meets.
const D = "gcloud projects delete acme-prod";
const texts: Record<string, string> = {
	plain: "cat <<EOF\n$(echo a)\nEOF\n",
	torn: "cat <<EOF\n$(echo ${X:-'}'})\nEOF\n",
	met: "cat <<EOF\n$(echo $'a')\nEOF\n",
	soon: "cat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n",
	metsoon: String.raw`cat <<EOF` + "\n" + String.raw`$(echo "$(echo $'\'' # (` + "\n" + `)"; ${D})` + "\nEOF\n",
	ownmet: "echo $'a'\ncat <<EOF\n$(echo $'a')\nEOF\n",
	ownsoon: `echo "$(echo a # (\n)"; echo c\ncat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n`,
	ownmetgsoon: String.raw`echo $'a'` + "\ncat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n",
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings, callReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, text] of Object.entries(texts)) {
		const b: Record<string, unknown> = { left: 1000 };
		const found = shellReadings(text, b as never);
		const c = callReadings(text, { left: 1000 }, true);
		console.log(dir.padEnd(5), name.padEnd(11), "len", text.length, JSON.stringify(b), "readings", found.map((one: { all: unknown[]; own: unknown[] }) => `${one.all.length}/${one.own.length}`).join(" "), "| call asEver", c.asEver.length, "asMain", c.asMain ? 1 : 0, "asBash", c.asBash.length, found.some((one: { all: { words: { text: string }[] }[] }) => one.all.some((x) => x.words.map((w) => w.text).join(" ") === D)) ? "DEL" : "");
	}
}
