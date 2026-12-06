const D = "$";
const body = "x \\\n".repeat(1_500);
const two = `cat <<"${D}[1]"\n${body}${D}[1]\ncat <<"${D}[2]"\n${body}${D}[2]\n`;
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const r = shellReadings(two, { left: 10_000_000 });
	console.log(dir, r.map((one: any) => `${one.lines ? "L" : "-"}${one.all.length}`).join(" "), "words", r.filter((one: any) => one.lines).map((one: any) => one.all.filter((c: any) => c.words[0]?.text === "x").length).join(","));
}
