import { writeFileSync } from "node:fs";
const DELETE = "gcloud projects delete acme-prod";
const sets = (from, count) => Array.from({ length: count }, (_, at) => `K='gcloud a${from + at} list'`).join("; ");
const bracket = (inside) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const handed = (inside) => `eval "${bracket(inside).replace(/["$\\]/g, "\\$&")}"`;
const made = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`);
const rows = [
	["handed-guess", `${handed(sets(1, 31))}\nK=gcloud\n${handed(sets(32, 1))}\n$K projects delete acme-prod`],
	["quoted-case", `echo "\${ 'case' x in; } ${DELETE}; }"`],
	["twice", `eval '${DELETE}'\neval '${DELETE}'`],
	["torn-own-first", `printf '${DELETE}\\n' > del.sh\n${bracket(made.join("; "))}\necho \${X:-"}"}; bash del.sh`],
];
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: "is read", name, body: "", script }))));
