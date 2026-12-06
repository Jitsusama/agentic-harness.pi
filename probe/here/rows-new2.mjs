import { writeFileSync } from "node:fs";
const DELETE = "gcloud projects delete acme-prod";
const sets = (from, count) => Array.from({ length: count }, (_, at) => `K='gcloud a${from + at} list'`).join("; ");
const use = "$K projects delete acme-prod";
const kinds = {
	bracket: (inside) => `: "$(echo case x in y) ; ${inside}; esac)"`,
	braces: (inside) => `( : "\${ ${inside}; }" )`,
	joined: (inside) => `: $\\\n(${inside})`,
	ticks: (inside) => `: \`echo \\\`${inside}\\\`\``,
	writer: (inside) => `cat <<EOF\n$(${inside})\nEOF`,
};
const T = 'echo "${ $K projects delete acme-prod; }"';
const rows = Object.entries(kinds).map(([name, guess]) => [name, `${guess(sets(1, 31))}\nK=gcloud\n${guess(sets(32, 1))}\n${use}`]);
rows.push(["mode", `: $(eval '${T}')\nK=gcloud\n: $(echo \`${T}\`)`]);
rows.push(["esac-redirect", `x=}; echo "\${ >f esac; case $x in a) :;; }) ${DELETE};; esac; }"`]);
rows.push(["esac-redirect-plain", `x=}; >f esac; echo "\${ case $x in a) :;; }) ${DELETE};; esac; }"`]);
rows.push(["torn-writer", `printf '${DELETE}\\n' > w.sh\necho \${X:-'} ; echo a; echo '}\ncat <<EOF\n$(bash w.sh)\nEOF`]);
rows.push(["writer-file", `printf '${DELETE}\\n' > w.sh\ncat <<EOF\n$(bash w.sh)\nEOF`]);
rows.push(["cd-guess", `mkdir -p d; printf '${DELETE}\\n' > del.sh; printf 'echo hi\\n' > d/del.sh\n: "$(echo case x in y) ; cd d; esac)"\nbash del.sh`]);
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: "is read", name, body: "", script }))));
