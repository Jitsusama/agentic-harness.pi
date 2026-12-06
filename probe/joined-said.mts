// joined-said.mts DIR: what the readings say for joined heredoc names.
const D = "gcloud projects delete acme-prod";
const S: string[] = [
	"`a`gcloud <<\\\n" + D + "\nbody\ngcloud\necho after\n",
	"`a`gcloud <<\\\n" + D + "\n",
	"bash <<\\\nE\necho in\nE\n",
	"cat <<\\\nE\necho in\nE\n",
];
const { shellReadings } = await import(`./${process.argv[2]}/lib/core/internal/guardian/cloud-shell-readings.ts`);
const w = (cs: any[] | undefined) => cs === undefined ? "-" : JSON.stringify(cs.map((c) => c.words.map((x: any) => x.text).join(" ")));
for (const s of S) {
	console.log(JSON.stringify(s));
	for (const r of shellReadings(s)) console.log("   all", w(r.all), "own", w(r.own), "mains", w(r.mains), r.lines ? "lines" : "");
}
