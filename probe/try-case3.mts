const D = "gcloud projects delete acme-prod";
const tail = "; " + D + "; }";
const INNER: Record<string, string> = {
	"case first": "${ case x in x}) :;; esac" + tail,
	"then case": "${ if true; then case x in x}) :;; esac; fi" + tail,
	"do case": "${ for i in 1; do case x in x}) :;; esac; done" + tail,
	"brace case": "${ { case x in x}) :;; esac; }" + tail,
	"bang case": "${ ! case x in x}) :;; esac" + tail,
	"blank in": "${ case x\n\nin x}) :;; esac" + tail,
	"else case": "${ if false; then :; else case x in x}) :;; esac; fi" + tail,
	"and case": "${ true && case x in x}) :;; esac" + tail,
	"pipe case": "${ true | case x in x}) :;; esac" + tail,
	"comment in": "${ case x # c\nin x}) :;; esac" + tail,
	"no case": "${ :" + tail,
};
const OUTER: Record<string, (s: string) => string> = {
	"quoted $( )": (s) => `echo "$( echo ${s} )"`,
	"quoted ticks": (s) => "echo \"` echo " + s + " `\"",
	"body $( )": (s) => `cat <<EOF\n$( echo ${s} )\nEOF`,
	"default $( )": (s) => `echo "\${x:-$( echo ${s} )}"`,
};
import { writeFileSync } from "node:fs";
const all: [string, string][] = [];
for (const [o, wrap] of Object.entries(OUTER)) for (const [i, s] of Object.entries(INNER)) all.push([`${o} / ${i}`, wrap(s)]);
if (process.argv[2] === "--write") {
	all.forEach(([name, command], n) => writeFileSync(`${process.argv[3]}/casec-${n + 1}.sh`, `# ${name}\n${command}\n`));
	console.log(all.length);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, command] of all) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir.padEnd(8), "|", name.padEnd(26), "|", j ? "asks" : "null");
	}
}
