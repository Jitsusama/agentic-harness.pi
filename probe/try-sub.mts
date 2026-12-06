const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"case in sub": `(case x in x) :;; esac); ${D}`,
	"case in sub, delete inside": `(case x in x) ${D};; esac)`,
	"case in sub, after esac": `(case x in x) :;; esac; ${D})`,
	"case word arg": `(echo case x in y); ${D}; (echo z)`,
	"case word arg piped": `(echo case x in y) | cat; echo '${D}' | bash`,
	"comment": `(echo a #)\n${D}\n)`,
	"hash word": `(echo a #b); ${D}`,
	"hash word, later bracket": `(echo a #b); ${D}; (echo z)`,
	"case arg heredoc": `(cat case in y) <<EOF\nhi\nEOF\n${D}`,
	"case arg cd": `(cd /tmp; echo case in y); bash del.sh`,
	"case arg then sub pipe sh": `(echo case in y); echo ${D} | (bash)`,
};
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	for (const [name, script] of Object.entries(C)) {
		const r = shellReadings(script);
		console.log(dir, "|", name, "|", r.map((x: any) => x.all.map((c: any) => (c.piped ? "|" : "") + c.words.map((w: any) => w.text).join(" ")).join(" ; ") + " /own " + x.own.length).join(" ## ").slice(0, 200));
	}
}
