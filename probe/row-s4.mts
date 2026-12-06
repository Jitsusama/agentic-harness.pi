const DELETE = "gcloud projects delete acme-prod";
const rows: Record<string, string> = {
	s4b: `x=}; echo "\${ (echo hi; case $x in a) :;; }) ${DELETE};; esac); }"`,
	h2b: "cat <<`x`\n# a note\n`x`\necho hi\n",
	h2c: "cat <<`x`\necho a\n`x`\necho hi\n",
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const found = shellReadings(script);
		console.log(dir, name, JSON.stringify(found.map((r: any) => ({ own: r.own.map((c: any) => c.words.map((w: any) => w.text).join(" ")), all: r.all === r.own ? "same" : r.all.map((c: any) => c.words.map((w: any) => w.text).join(" ")), guess: r.guess }))).slice(0, 600));
	}
}
