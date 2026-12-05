// r3.mts DIR: for each r3/*.sh, how many delete calls the reader at DIR finds.
import { readdirSync, readFileSync } from "node:fs";
const dir = process.argv[2];
const { shellReadings } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const out: Record<string, number> = {};
for (const f of readdirSync("r3").filter((x) => x.endsWith(".sh")).sort()) {
	const script = readFileSync(`r3/${f}`, "utf8");
	let n = 0;
	try {
		for (const reading of shellReadings(script)) {
			let k = 0;
			for (const c of (reading.all ?? reading)) {
				const w = c.words.map((x: { text: string }) => x.text);
				const i = w.findIndex((x: string) => x === "gcloud" || x.endsWith("/gcloud"));
				if (i >= 0 && w.slice(i + 1, i + 4).join(" ") === "projects delete acme-prod") k += 1;
			}
			n = Math.max(n, k);
		}
	} catch (e) { n = -1; }
	out[f.replace(".sh", "")] = n;
}
console.log(JSON.stringify(out));
