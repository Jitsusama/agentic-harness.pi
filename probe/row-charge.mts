// row-charge.mts DIR...: what every reading costs against main's own, for texts where a reading beside adds nothing.
const texts: Record<string, string> = {
	heredoc: "bash <<EOF\necho $(date)\nEOF",
	heredoc2: "bash <<EOF\necho $(date) $(id)\nEOF\n",
	cat: "cat <<EOF\necho $(date)\nEOF",
	braces: "echo ${ }",
	bracesq: 'echo "${ }"',
	plain: "echo a; echo b",
	sub: "echo $(echo a)",
	tick: "echo `date`",
	tickq: 'echo "`date`"',
	def: "echo ${a:-$(date)}",
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings, mainReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, text] of Object.entries(texts)) {
		const a = { left: 1_000_000 }; const all = shellReadings(text, a);
		const b = { left: 1_000_000 }; mainReadings(text, b);
		console.log(dir.padEnd(5), name.padEnd(9), "all", 1_000_000 - a.left, "main", 1_000_000 - b.left, "readings", all.length, "len", text.length);
	}
}
