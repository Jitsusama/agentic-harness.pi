// time-read.mts FILE DIR...: how long each DIR takes to make the readings of the one case's command, and how many.
import { readFileSync } from "node:fs";
const [file, ...dirs] = process.argv.slice(2);
const row = JSON.parse(readFileSync(file, "utf8"));
for (const d of dirs) {
	const { shellReadings } = await import(`./${d}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	const steps = await import(`./${d}/lib/core/internal/guardian/cloud-script-steps.ts`);
	const ms: number[] = [];
	let n = 0;
	for (let i = 0; i < 5; i++) {
		const t = performance.now();
		n = shellReadings(row.command + " ".repeat(i)).length;
		ms.push(Math.round(performance.now() - t));
	}
	const ms2: number[] = [];
	for (let i = 0; i < 5; i++) {
		const t = performance.now();
		steps.stepsApart(row.command + " ".repeat(i + 7));
		ms2.push(Math.round(performance.now() - t));
	}
	console.log(d.padEnd(5), "readings", n, "ms", ms.join(" "), "| steps ms", ms2.join(" "));
}
