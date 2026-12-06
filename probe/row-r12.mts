const DELETE = "gcloud projects delete acme-prod";
const HELD = `echo "$(echo a # (\n)"; ${DELETE}`;
const HELD_AS_BASH = `${String.raw`echo "$(echo $'\'' # (`}\n)"; ${DELETE}`;
const rows: Record<string, string> = {
	a: `${HELD}\ncat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n`,
	b: `${HELD_AS_BASH}\ncat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n`,
	c: `${HELD}\ncat <<EOF\n$(${HELD_AS_BASH})\nEOF\n`,
	d: `cat <<EOF\n$(echo a # (\n)' $(echo b)\nEOF\n${HELD}\n`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const budget = { left: 100_000 };
		const found = shellReadings(script, budget) as { all: unknown[]; own: unknown[] }[];
		console.log(dir.padEnd(6), name, found.length, JSON.stringify(found.map((one) => [one.all.length, one.own.length])), JSON.stringify(budget));
	}
}
