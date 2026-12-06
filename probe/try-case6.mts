// try-case6.mts [--write DIR] DIRS...: more places a case may start in a ${ command; }.
const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"function's group": `x=}; echo "\${ function f { case $x in a) :;; }) ${D};; esac; }; f; }"`,
	"f() group": `x=}; echo "\${ f() { case $x in a) :;; }) ${D};; esac; }; f; }"`,
	"subshell": `x=}; echo "\${ (case $x in a) :;; }) ${D};; esac); }"`,
	"after a command": `x=}; echo "\${ true; case $x in a) :;; }) ${D};; esac; }"`,
	"after a fi": `x=}; echo "\${ if :; then :; fi; case $x in a) :;; }) ${D};; esac; }"`,
	"nested then case": `x=}; echo "\${ if :; then case $x in }) if :; then case $x in }) ${D};; esac; fi;; esac; fi; }"`,
	"second case": `x=}; echo "\${ case $x in a) :;; esac; case $x in }) ${D};; esac; }"`,
	"case after a pattern": `x=}; echo "\${ case $x in }) case $x in }) ${D};; esac;; esac; }"`,
	"elif case": `x=}; echo "\${ if false; then :; elif case $x in a) false;; }) ${D};; esac; then :; fi; }"`,
	"until case": `x=}; echo "\${ until case $x in a) :;; }) ${D};; esac; do :; done; }"`,
	"then then": `x=}; echo "\${ if :; then if :; then case $x in a) :;; }) ${D};; esac; fi; fi; }"`,
	"then, a line below": `x=}; echo "\${ if :; then\ncase $x in a) :;; }) ${D};; esac; fi; }"`,
	"blank and then in": `x=}; echo "\${ if :; then case $x\n\nin a) :;; }) ${D};; esac; fi; }"`,
	"case in a group after a case ends": `x=}; echo "\${ case a in a) :;; esac; { case $x in a) :;; }) ${D};; esac; }; }"`,
	"group in case": `x=}; echo "\${ case $x in }) { ${D}; };; esac; }"`,
	"not a case: then echo case, a closing brace": `echo "\${ if :; then echo case x in; fi; }; ${D}; }"`,
	"not a case: case as a pattern word": `x=}; echo "\${ case case in case) :;; esac; }; ${D}; }"`,
	"not a case: blank line and no in": `echo "\${ echo case x\n\n}; ${D}; }"`,
};
import { writeFileSync } from "node:fs";
if (process.argv[2] === "--write") {
	let n = 0;
	for (const [name, command] of Object.entries(C)) writeFileSync(`${process.argv[3]}/cg-${++n}.sh`, `# ${name}\n${command}\n`);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	let n = 0;
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(String(++n).padEnd(2), name.padEnd(44), "|", j ? JSON.stringify(j.writes).slice(0, 80) : "null");
	}
}
