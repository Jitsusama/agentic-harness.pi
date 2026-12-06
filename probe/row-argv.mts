// row-argv.mts DIR...: every reading of the argv row's text, and what each holds.
const argv = [
			"gcloud",
			"a b",
			"it's",
			"",
			"$(rm -rf /)",
			"`x`",
			"a\nb",
			"#c",
			"~",
			"*",
			"a;b",
			"a|b",
			"a&b",
			">o",
			"<<EOF",
			"\\",
			"'",
			"''",
			'"q"',
			"-- x",
			"{a,b}",
			"!h",
			"é",
			"a\tb",
		];
for (const dir of process.argv.slice(2)) {
	const { shellTextOf } = await import(`./${dir}/lib/core/internal/guardian/cloud-argv.ts`);
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const text = shellTextOf(argv);
	const found = shellReadings(text);
	console.log(dir, found.length, found.map((one: { all: unknown[]; own: unknown[] }) => `${one.all.length}/${one.own.length}`).join(" "));
}
