import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const P = `${C}/projects/prod-project/zones/z/instances/i`;
const ADDR = [P, `${P}:getIamPolicy`, `${P}:testIamPermissions`, `${C}/projects/prod-project/things:searchAll`, "https://storage.googleapis.com/prod-project/x:getIamPolicy", "https://storage.googleapis.com/prod-project/notes:search", `${C}/projects/dev-x/zones:getIamPolicy`, "https://storagetransfer.googleapis.com/v1/transferJobs/1", "https://logging.googleapis.com/v2/entries:write", "https://us-central1-prod-project.cloudfunctions.net/wipe"];
const M = ["GET", "HEAD", "POST", "DELETE", "PUT", "PATCH", "OPTIONS", "get", "post", "delete"];
const CURL = [];
for (const a of M) { CURL.push(["-X", a]); for (const b of M) { CURL.push(["-X", a, "-X", b], ["-X", a, `-4X${b}`], ["-X", a, "--output-dir", `-X${b}`], ["-X", a, "--request", b, "-d", "{}"]); } }
for (const m of ["GET", "POST", "HEAD"]) CURL.push(["-X", m, "-T", "./f"], ["-X", m, "-F", "a=b"], ["-X", m, "-d", "{}"], ["-X", m, "--json", "{}"], ["-X", m, "-G", "-d", "a=b"], ["-X", m, "-4T", "./f"]);
CURL.push(["-I", "-d", "{}"], ["-T", "./f"], ["-G", "-X", "DELETE", "-d", "projectId=prod-", "--json", "project"], ["-G", "-d", "projectId=prod-", "--json", "project"], ["-G", "-X", "DELETE", "-d", "projectId=123456", "--json", "789012"], ["-G", "-X", "POST", "--data-urlencode", "projectId=prod-", "--json", "project"], ["-G", "-X", "DELETE", "-d", "p=prod", "--json", "-project"], ["-X", "POST", "-d", '{"p":"prod\\u002dproject"}'], ["-X", "POST", "-d", '{"p":"prod\\u002Dproject"}'], ["-d", '{"p":"\\u0070rod-project"}'], ["-G", "-d", 'p=prod\\u002dproject'], ["-X", "POST", "-d", '{"n":"123456789\\u0030\\u0031\\u0032"}']);
const WGET = [];
for (const a of M) for (const b of M) { WGET.push([`--method=${a}`, `--method=${b}`], ["--user-agent", `--method=${a}`, `--method=${b}`], [`--method=${a}`, `--method=${b}`, "--method=GET"], ["--user-agent", "--method=GET", `--method=${a}`, `--method=${b}`]); }
WGET.push(["--method=GET", "--body-data", "x"], ["--method=POST", "--body-data", "{}"]);
for (const a of ADDR) {
  for (const c of CURL) { add(["curl", ...c, a]); add(["sh", "-c", `curl ${c.map((w) => /^[\w./:=@-]+$/.test(w) ? w : `'${w}'`).join(" ")} ${a}`]); }
  for (const w of WGET) add(["wget", "--no-netrc", "--max-redirect=0", ...w, a]);
  for (const p of ["http", "xh"]) for (const m of [[], ...M.map((x) => [x])]) for (const i of [[], ["a=b"], ['p=prod\\u002dproject'], ["p==prod-", "q==project"]]) add([p, ...m, a, ...i, "--ignore-netrc"]);
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
