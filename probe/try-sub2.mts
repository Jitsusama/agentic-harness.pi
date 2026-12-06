const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"plain hash word": `(echo a\\ #b); ${D}`,
	"braced hash word": `echo "\${ (echo a\\ #b); ${D}; }"`,
	"braced hash word 2": `echo "\${ (echo a\\ #b); }"; ${D}`,
	"braced case word": `echo "\${ (echo case x in y); }; ${D}; }"`,
	"braced bracket case": `x=}; echo "\${ (case $x in a) :;; }) ${D};; esac); }"`,
	"braced comment": `echo "\${ (echo a #b)\n); ${D}; }"`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	for (const [name, script] of Object.entries(C)) {
		const r = shellReadings(script);
		console.log(dir, "|", name, "|", r.map((x: any) => x.all.map((c: any) => (c.piped ? "|" : "") + c.words.map((w: any) => w.text).join(" ")).join(" ; ") + " /own " + x.own.length).join(" ## ").slice(0, 200));
	}
}
