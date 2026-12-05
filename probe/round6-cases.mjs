import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = ["https://logging.googleapis.com/v2/entries:write", "https://bigquery.googleapis.com/bigquery/v2/projects/dev-x/queries", `${C}/projects/dev-x/zones:getIamPolicy`, `${C}/projects/prod-project/zones`, "https://example.com/x"];
const ESC = ["\\n", "\\t", "\\r", "\\b", "\\f", "\\/", "\\\\", "\\\"", "\\u0020", "\\u000a", "\\x", "\\N", " ", "n", "%0A", "%20", "+"];
const NAMES = ["prod-project", "Prod-project", "123456789012", "dev-x", "prod-project-2"];
const PRE = [[], ["-X", "POST"], ["-X", "DELETE"], ["-G"], ["-X", "GET"]];
const FILES = ["@/dev/null", "@./empty", "@-", "@/dev/stdin", "@./f.json"];
for (const a of ADDR) for (const pre of PRE) {
  for (const e of ESC) for (const n of NAMES) {
    for (const o of ["--json", "-d", "--data-raw", "--data-binary"]) add(["curl", ...pre, o, `{"q":"DROP TABLE${e}${n}.ds.t"}`, a]);
    add(["curl", ...pre, `-d{"q":"x${e}${n}"}`, a]);
    add(["sh", "-c", `curl ${pre.join(" ")} --json '{"q":"DROP TABLE${e}${n}.ds.t"}' ${a}`]);
    add(["wget", "--no-netrc", "--max-redirect=0", "--post-data", `{"q":"x${e}${n}"}`, a]);
    for (const p of ["http", "xh"]) { add([p, "POST", a, `q:="DROP TABLE${e}${n}.ds.t"`, "--ignore-netrc"]); add([p, "POST", a, "--raw", `{"q":"x${e}${n}"}`, "--ignore-netrc"]); add([p, "POST", a, `q=x${e}${n}`, "--ignore-netrc"]); }
  }
  for (const f of FILES) for (const [h1, h2] of [["prod-", "project"], ["prod%2", "Dproject"], ["prod\\u00", "2dproject"], ["Prod-", "project"], ["123456", "789012"], ["dev-", "x"]]) for (const o1 of ["--json", "-d"]) for (const of of ["--json", "-d", "--data-binary", "--data-urlencode", "--data-raw"]) for (const o2 of ["--json", "-d"]) {
    add(["curl", ...pre, o1, `{"p":"${h1}`, of, f, o2, `${h2}"}`, a]);
  }
  for (const n of NAMES) { add(["curl", ...pre, `-d${n}`, a]); add(["curl", ...pre, `-sd${n}`, a]); add(["curl", ...pre, `-d=${n}`, a]); add(["curl", ...pre, "--url", a, "-d", n]); }
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
