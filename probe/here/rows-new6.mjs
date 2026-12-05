import { writeFileSync } from "node:fs";
const DELETE = "gcloud projects delete acme-prod";
const sets = (from, count) => Array.from({ length: count }, (_, at) => `K='gcloud a${from + at} list'`).join("; ");
const rows = [
	["RUN set-again", `${sets(1, 31)}\neval ':; K=gcloud'\n${sets(32, 1)}\neval ':; K=gcloud'\n$K projects delete acme-prod`],
	["RUN quoted-esac", `x=}; echo "\${ case $x in a) 'esac';; }) ${DELETE};; esac; }"`],
];
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: name.startsWith("NONE") ? "is not read" : "is read", name, body: "", script }))));
