// mains-said.mts DIR: what the readings' all, own and mains say for a few scripts.
const HELD = `echo "\${ (echo case x); } it's"`;
const SOON = 'echo "$(echo a # (\n)"';
const S: string[] = [
	`: "$(${HELD}; echo in)"; echo out\n`,
	`${HELD}; echo out\n`,
	`: "\${ (echo case x); }"; echo out\n`,
	`: "$(echo "\${ (echo case x); }")"; echo out\n`,
	`: "$(echo a; echo in)"; echo out\n`,
	`${SOON}; echo out\n`,
	`: "$(echo \${ (echo case x); } )"; echo out\n`,
	`: "$(echo \${ echo case x; } )"; echo out\n`,
	': "$(echo case x in y) ; echo in; esac)"; echo out\n',
];
const { shellReadings } = await import(`./${process.argv[2]}/lib/core/internal/guardian/cloud-shell-readings.ts`);
const w = (cs: any[] | undefined) => cs === undefined ? "-" : JSON.stringify(cs.map((c) => c.words.map((x: any) => x.text).join(" ")));
for (const s of S) {
	console.log(JSON.stringify(s));
	for (const r of shellReadings(s)) console.log("   all", w(r.all), "own", w(r.own), r.lines ? "lines" : "");
}
