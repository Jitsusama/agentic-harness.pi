const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"case first": 'echo "${ case x in x}) :;; esac; ' + D + '; }"',
	"then case": 'echo "${ if true; then case x in x}) :;; esac; fi; ' + D + '; }"',
	"do case": 'echo "${ for i in 1; do case x in x}) :;; esac; done; ' + D + '; }"',
	"brace case": 'echo "${ { case x in x}) :;; esac; }; ' + D + '; }"',
	"bang case": 'echo "${ ! case x in x}) :;; esac; ' + D + '; }"',
	"blank in": 'echo "${ case x\n\nin x}) :;; esac; ' + D + '; }"',
	"else case": 'echo "${ if false; then :; else case x in x}) :;; esac; fi; ' + D + '; }"',
	"time case": 'echo "${ time case x in x}) :;; esac; ' + D + '; }"',
	"and case": 'echo "${ true && case x in x}) :;; esac; ' + D + '; }"',
	"pipe case": 'echo "${ true | case x in x}) :;; esac; ' + D + '; }"',
	"comment in": 'echo "${ case x # c\nin x}) :;; esac; ' + D + '; }"',
};
import { writeFileSync } from "node:fs";
if (process.argv[2] === "--write") {
	let n = 0;
	for (const [name, command] of Object.entries(C)) writeFileSync(`${process.argv[3]}/caseq-${++n}.sh`, `# ${name}\n${command}\n`);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir.padEnd(8), "|", name.padEnd(11), "|", j ? JSON.stringify(j.writes).slice(0, 120) : "null");
	}
}
