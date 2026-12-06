// joined-grave.mts DIR...: what each DIR finds grave for the joined-name rows, and what its readings say.
const D = "gcloud projects delete acme-prod";
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const S: string[] = ["`a`gcloud <<\\\n" + D + "\n", "X=gcl\n${X}oud <<\\\n" + D + "\n", "`a`bash <<\\\nE\n" + D + "\nE\n", "cat <<\\\nEOF\n" + D + "\nEOF\n", "cat <<\\\n'EOF'\n$(" + D + ")\nEOF\n", "bash <<\\\nE\necho in\nE\n", "`a`gcloud <<\\\n" + D + "\nbody\ngcloud\necho hi\n"];
const w = (cs: any[] | undefined) => cs === undefined ? "-" : JSON.stringify(cs.map((c) => c.words.map((x: any) => x.text).join(" ")));
for (const d of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${d}/lib/core/internal/guardian/production-cloud-gate.ts`);
	const { shellReadings } = await import(`./${d}/lib/core/internal/guardian/cloud-shell-readings.ts`);
	for (const s of S) {
		console.log(d, JSON.stringify(s), JSON.stringify(judgeProductionCloud(s, PROD)?.grave));
		for (const r of shellReadings(s)) console.log("     all", w(r.all), "own", w(r.own));
	}
}
