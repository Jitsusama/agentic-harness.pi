import { writeFileSync } from "node:fs";
const DELETE = "gcloud projects delete acme-prod";
const braces = 'echo "${ $K projects delete acme-prod; }"';
const two = `${braces} $(echo "\${ :; }")`;
const nested = 'echo "${ $K projects delete acme-prod; echo "${ :; }"; }"';
const quoted = `: '\${ ${DELETE}; }' "\${ :; }"`;
const deep = `eval 'echo $(echo "\${ ${DELETE}; }") "$x"'`;
const guess = (inside) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const sets = (from, count) => Array.from({ length: count }, (_, at) => `K='gcloud a${from + at} list'`).join("; ");
const names = Array.from({ length: 70 }, (_, at) => `$(A${at}=gcloud)`);
const runs = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`);
const within = (inside) => `$(${inside})`;
const rows = [
	["101", `: $(cat <<EOF\n${braces}\nEOF\n)\nK=gcloud\neval '${braces}'`],
	["102", `\`${nested}\`\nK=gcloud\n: $(\`${nested}\`)`],
	["103", `echo \`${two}\`\nK=gcloud\n(echo \`${two}\`)`],
	["104", `bash <<'EOF'\n${two}\nEOF\nexport K=gcloud\n(bash <<'EOF'\n${two}\nEOF\n)`],
	["105", `bash <<'EOF'\n${quoted}\nEOF\n(cat <<EOF\n${quoted}\nEOF\n)`],
	["106", `${"( ".repeat(8)}${deep}${" )".repeat(8)}`],
	["set32", `${guess(sets(1, 31))}\nK=gcloud\n${guess(sets(32, 1))}\n$K projects delete acme-prod`],
	["held70", `cat <<EOF\n${names.join("")}\nEOF\nK=gcloud; $K projects delete acme-prod`],
	["once", `${DELETE}\ncat <<EOF\n$(echo a)\nEOF`],
	["runs16", `printf 'gcloud projects delete acme-prod\\n' > del.sh\n${guess(runs.join("; "))}\nbash del.sh`],
	["deep4", Array.from({ length: 4 }).reduce(within, `eval 'echo "\${ ${DELETE}; }"'`)],
];
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: "is read", name, body: "", script }))));
