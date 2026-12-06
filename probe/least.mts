// least.mts DIR...: the least budget with which the lines below a name are read at all, for some shapes.
const D = "$";
const shapes: Record<string, string> = {
	fifteen: `cat <<${D}(x)\nb\n${D}(x)\n`.repeat(15),
	cased: `cat <<${D}(x)\nb\n${D}(x)\nbash a.sh)${D}(case x in a)\n`.repeat(40),
	joined: `cat <<${D}'a b'\n${"x \\\n".repeat(4_000)}`,
	prose: `cat <<${D}(x)\n${"it's prose\n".repeat(30)}${"echo one two\n".repeat(400)}`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const out: string[] = [];
	for (const [name, script] of Object.entries(shapes)) {
		const reads = (left: number) => { try { const r = shellReadings(script, { left }); return r.length > 1 && (r.some((one: any) => one.lines) || r.at(-1).all.length > r[0].all.length); } catch { return false; } };
		let low = 0, high = 64_000_000;
		if (!reads(high)) { out.push(`${name} ${script.length}: never`); continue; }
		while (high - low > 1) { const mid = (low + high) >> 1; if (reads(mid)) high = mid; else low = mid; }
		out.push(`${name} ${script.length}: ${high}`);
	}
	console.log(dir.padEnd(7), out.join(" | "));
}
