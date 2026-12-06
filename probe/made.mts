const D = "$";
const { shellReadings } = await import(`./fupw/lib/core/internal/guardian/cloud-shell-readings.ts`);
const scripts: Record<string, string> = {
	dq: `echo ${D}'a'\ncat <<${D}(x)\nbody\n${D}(x)\necho one\n`,
	bs: `echo "a\\"b"\ncat <<${D}(x)\nbody\n${D}(x)\necho one\n`,
};
for (const [name, script] of Object.entries(scripts)) {
	for (const budget of [{ left: 100_000 }, { left: 100_000, asBash: { left: 0, cut: 0 } }] as any[]) {
		const r = shellReadings(script, budget);
		console.log(name, "readings", r.length, "lines own", JSON.stringify(r.filter((one: any) => one.lines).map((one: any) => one.own.length)), "left", budget.left);
	}
}
