import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = ["https://logging.googleapis.com/v2/entries:write", "https://storagetransfer.googleapis.com/v1/transferJobs", `${C}/projects/dev-x/zones`, `${C}/projects/dev-x/zones:getIamPolicy`, `${C}/projects/prod-project/zones`, "https://example.com/x"];
const HALVES = [["prod-", "project"], ["prod", "-project"], ["p", "rod-project"], ["Prod-", "project"], ["123456", "789012"], ["prod%2D", "project"], ["prod\\u002d", "project"], ["prod-", "project-staging"], ["dev-", "x"], ["projects%2Fprod-", "project"], ["prod-project", ""], ["", "prod-project"]];
const DATA = ["-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "--data-ascii", "--json"];
const PRE = [[], ["-G"], ["-X", "POST"], ["-X", "DELETE"], ["-G", "-X", "DELETE"], ["-X", "GET"], ["-I"]];
for (const a of ADDR) for (const [h1, h2] of HALVES) for (const pre of PRE) {
  for (const o1 of DATA) for (const o2 of ["--json", "-d", "--data-urlencode"]) {
    add(["curl", ...pre, o1, `{"p":"${h1}`, o2, `${h2}"}`, a]);
    add(["curl", ...pre, o1, `p=${h1}`, o2, h2, a]);
  }
  add(["curl", ...pre, "--json", `{"p":"${h1}`, "--json", "", "--json", `${h2}"}`, a]);
  add(["curl", ...pre, "--json", `{"p":"${h1}`, "-H", "X: y", "--json", `${h2}"}`, a]);
  add(["curl", a, ...pre, "--json", `{"p":"${h1}`, "--json", `${h2}"}`]);
  add(["sh", "-c", `curl ${pre.join(" ")} --json '{"p":"${h1}' --json '${h2}"}' ${a}`]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--post-data", `p=${h1}`, "--post-data", h2, a]);
  add(["wget", "--no-netrc", "--max-redirect=0", "-T", "5", "--post-data", `p=${h1}${h2}`, a]);
  for (const p of ["http", "xh"]) for (const m of [[], ["POST"], ["GET"]]) { add([p, ...m, a, `p=${h1}`, `q=${h2}`, "--ignore-netrc"]); add([p, ...m, a, `p:="${h1}${h2}"`, "--ignore-netrc"]); }
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
