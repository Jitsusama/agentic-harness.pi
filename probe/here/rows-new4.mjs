import { writeFileSync } from "node:fs";
const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const bracket = (inside) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const rows = [
	["piped", `echo '{}' | http ${URL}`],
	["unpiped", `http ${URL}`],
	["both", `K=http\n${bracket(`K='gcloud a list'; http ${URL}`)}\necho '{}' | $K ${URL}`],
	["both-noguess", `K=http\necho '{}' | $K ${URL}`],
];
writeFileSync(process.argv[2], JSON.stringify(rows.map(([name, script]) => ({ owner: "is read", name, body: "", script }))));
