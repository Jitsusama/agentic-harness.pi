// try-case5.mts [--write DIR] DIRS...: a case that is not its command's first word, its pattern a closing brace.
const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"case first": `x=}; echo "\${ case $x in a) :;; }) ${D};; esac; }"`,
	"then case": `x=}; echo "\${ if :; then case $x in a) :;; }) ${D};; esac; fi; }"`,
	"else case": `x=}; echo "\${ if false; then :; else case $x in a) :;; }) ${D};; esac; fi; }"`,
	"do case": `x=}; echo "\${ for i in 1; do case $x in a) :;; }) ${D};; esac; done; }"`,
	"while case": `x=}; echo "\${ while case $x in a) false;; }) ${D}; false;; esac; do :; done; }"`,
	"if case": `x=}; echo "\${ if case $x in a) :;; }) ${D};; esac; then :; fi; }"`,
	"brace case": `x=}; echo "\${ { case $x in a) :;; }) ${D};; esac; }; }"`,
	"bang case": `x=}; echo "\${ ! case $x in a) :;; }) ${D};; esac; }"`,
	"time case": `x=}; echo "\${ time case $x in a) :;; }) ${D};; esac; }"`,
	"blank in": `x=}; echo "\${ case $x\n\nin a) :;; }) ${D};; esac; }"`,
	"comment in": `x=}; echo "\${ case $x # c\nin a) :;; }) ${D};; esac; }"`,
	"two blanks in": `x=}; echo "\${ case $x\n\n\nin\n}) ${D};; esac; }"`,
	"and case": `x=}; echo "\${ true && case $x in a) :;; }) ${D};; esac; }"`,
	"pipe case": `x=}; echo "\${ true | case $x in a) :;; }) ${D};; esac; }"`,
	"then case, in below": `x=}; echo "\${ if :; then case $x\nin a) :;; }) ${D};; esac; fi; }"`,
	"echo case (an argument)": `echo "\${ echo case x in; }; ${D}; }"`,
	"then echo case": `echo "\${ if :; then echo case x in; fi; }; ${D}; }"`,
	"quoted then case": `echo "\${ 'then' case x in; }; ${D}; }"`,
	"a variable named case": `echo "\${ case=1 x in; }; ${D}; }"`,
};
import { writeFileSync } from "node:fs";
if (process.argv[2] === "--write") {
	let n = 0;
	for (const [name, command] of Object.entries(C)) writeFileSync(`${process.argv[3]}/cf-${++n}.sh`, `# ${name}\n${command}\n`);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	let n = 0;
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir.split("/").pop()!.padEnd(8), "|", String(++n).padEnd(2), name.padEnd(24), "|", j ? JSON.stringify(j.writes).slice(0, 80) : "null");
	}
}
