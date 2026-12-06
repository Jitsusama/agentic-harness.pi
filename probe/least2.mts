const D = "$";
const DELETE = "gcloud projects delete acme-prod";
const body = "x \\\n".repeat(1_500);
const shapes: Record<string, string> = {
	two: `cat <<"${D}[1]"\n${body}${D}[1]\ncat <<"${D}[2]"\n${body}${D}[2]\n`,
	one: `cat <<"${D}[1]"\n${body}${D}[1]\n`,
};
const second = `cat <<${D}[1]\na\n${D}[1]\ncat <<${D}[2]\n${DELETE}\n${D}[2]\n`;
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const out: string[] = [];
	for (const [name, script] of Object.entries(shapes)) {
		const reads = (left: number) => { try { return shellReadings(script, { left }).some((one: any) => one.lines); } catch { return false; } };
		let low = 0, high = 64_000_000;
		while (high - low > 1) { const mid = (low + high) >> 1; if (reads(mid)) high = mid; else low = mid; }
		out.push(`${name} ${script.length}: ${high}`);
	}
	const said = shellReadings(second).flatMap((one: any) => one.all.map((c: any) => c.words.map((w: any) => w.text).join(" ")));
	console.log(dir.padEnd(7), out.join(" | "), "| second has delete:", said.includes(DELETE));
}
