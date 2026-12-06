const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"plain subshell case": `(case x in a) :;; x) ${D};; esac)`,
	"plain subshell case, brace pattern": `x=}; (case $x in a) :;; }) ${D};; esac)`,
	"braced: subshell case": `echo "\${ (case x in a) :;; x) ${D};; esac); }"`,
	"braced: subshell case, first pattern": `echo "\${ (case x in x) ${D};; esac); }"`,
	"braced: subshell case, bracketed patterns": `echo "\${ (case x in (a) :;; (x) ${D};; esac); }"`,
	"braced: subshell case, brace pattern": `x=}; echo "\${ (case $x in a) :;; }) ${D};; esac); }"`,
	"braced: subshell case, bracketed brace pattern": `x=}; echo "\${ (case $x in (a) :;; (}) ${D};; esac); }"`,
	"braced: subshell, delete after": `echo "\${ (case x in a) :;; esac); ${D}; }"`,
	"braced: subshell plain": `echo "\${ (${D}); }"`,
	"braced: subshell then delete": `echo "\${ (echo a); ${D}; }"`,
	"dollar bracket in braced: case": `echo "\${ echo $(case x in a) :;; x) ${D};; esac); }"`,
	"dollar bracket in braced: brace pattern": `x=}; echo "\${ echo $(case $x in a) :;; }) ${D};; esac); }"`,
};
import { writeFileSync } from "node:fs";
if (process.argv[2] === "--write") {
	let n = 0;
	for (const [name, command] of Object.entries(C)) writeFileSync(`${process.argv[3]}/ch-${++n}.sh`, `# ${name}\n${command}\n`);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	let n = 0;
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir.split("/").pop()!.padEnd(8), String(++n).padEnd(2), name.padEnd(46), "|", j ? JSON.stringify(j.writes).slice(0, 80) : "null");
	}
}
