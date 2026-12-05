import { writeFileSync } from "node:fs";
const DELETE = "gcloud projects delete acme-prod";
const sets = (from, count) => Array.from({ length: count }, (_, at) => `K='gcloud a${from + at} list'`).join("; ");
const plain = (inside) => `( : \${ ${inside}; } )`;
const rows = [
	["RUN in-below-then-brace", `x=}; echo "\${ case $x\nin\n}) ${DELETE};; esac; }"`],
	["RUN esac-arg", `x=}; echo "\${ case $x in a) echo esac;; }) ${DELETE};; esac; }"`],
	["RUN plain-braces-guess", `${plain(sets(1, 31))}\nK=gcloud\n${plain(sets(32, 1))}\n$K projects delete acme-prod`],
	["RUN set-again", `${sets(1, 31)}\neval 'K=gcloud'\n${sets(32, 1)}\neval 'K=gcloud'\n$K projects delete acme-prod`],
	["NONE quoted-case", `echo "\${ 'case' x in; }; ${DELETE}; }"`],
	["NONE in-command", `echo "\${ in; }; ${DELETE}; }"`],
	["NONE stray-esac", `x=}; echo "\${ esac; case $x in a) :;; }) ${DELETE};; esac; }"`],
];
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: name.startsWith("NONE") ? "is not read" : "is read", name, body: "", script }))));
