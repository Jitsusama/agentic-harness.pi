const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"quoted $( case )": `echo "$( case x in x) ${D};; esac )"`,
	"bare $( case )": `echo $( case x in x) ${D};; esac )`,
	"quoted $( case ) after": `echo "$( case x in x) :;; esac; ${D} )"`,
	"bare $( case ) after": `echo $( case x in x) :;; esac; ${D} )`,
	"quoted $( case (x) )": `echo "$( case x in (x) :;; esac; ${D} )"`,
	"quoted $( ${ case } )": `echo "$( echo \${ case x in x}) :;; esac; ${D}; } )"`,
	"quoted $( ${ case x} } )": `echo "$( echo \${ case x in x}y) :;; esac; ${D}; } )"`,
	"quoted $( ${ case (x}) } )": `echo "$( echo \${ case x in (x}) :;; esac; ${D}; } )"`,
	"quoted ${ case (x}) }": `echo "\${ case x in (x}) :;; esac; ${D}; }"`,
	"quoted $( ${ then case (x}) } )": `echo "$( echo \${ if true; then case x in (x}) :;; esac; fi; ${D}; } )"`,
	"bare $( ${ then case (x}) } )": `echo $( echo \${ if true; then case x in (x}) :;; esac; fi; ${D}; } )`,
};
import { writeFileSync } from "node:fs";
if (process.argv[2] === "--write") {
	Object.entries(C).forEach(([name, command], n) => writeFileSync(`${process.argv[3]}/cased-${n + 1}.sh`, `# ${name}\n${command}\n`));
	console.log(Object.keys(C).length);
	process.exit(0);
}
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir.padEnd(8), "|", name.padEnd(32), "|", j ? "asks" : "null");
	}
}
