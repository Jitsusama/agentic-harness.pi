// joined-paid.mts DIR...: what reading a joined-name script leaves of a budget of 1,000.
const S = ["cat <<\\\nEOF\nbody\nEOF\n", "cat <<\\\nEOF\nit's\nEOF\nbash del.sh # '\n", "cat <<EOF\nbody\nEOF\n"];
for (const d of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${d}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	console.log(d, S.map((s) => { const b = { left: 1000 }; const n = shellReadings(s, b).length; return `${n} readings, left ${JSON.stringify(b)}`; }).join(" | "));
}
