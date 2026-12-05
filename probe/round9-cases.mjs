import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = ["https://logging.googleapis.com/v2/entries:write", `${C}/projects/dev-x/zones`, `${C}/projects/dev-x/zones:getIamPolicy`, "https://example.com/x"];
// each name with one inner letter written as JSON's escape, or whole
const NAMES = ["test-prod", "note-prod", "ua11ce-prod", "beta-prod", "face-prod", "r2d2-prod", "prod-project", "123456789012", "dev-x"];
const inner = (n) => [n, n.replace("-", "\\u002d"), n.replace("-", "\\u002D"), n.slice(0, -1) + "\\u00" + n.charCodeAt(n.length - 1).toString(16), n.replace("-", "%2D"), n[0] + "\\u00" + n.charCodeAt(1).toString(16) + n.slice(2)];
const LEADS = ["\\\\", "\\\\\\\\", "\\\\\\", "%", "%%", "%25", "\\\\%", "%5C%5C", "\\u005c\\u005c", "\\\\u005c", "\\\\n", "\\\\\\n", "\\\\t", "\\\"", "\\/", "\\\\\\\"", "%\\\\", "a%", "\\\\u00", "\\\\u", "%u"];
const PRE = [[], ["-X", "DELETE"], ["-G"], ["-X", "GET"]];
for (const a of ADDR) for (const n of NAMES) for (const w of inner(n)) for (const l of LEADS) {
  for (const pre of PRE) for (const o of ["--json", "-d"]) { add(["curl", ...pre, o, `{"q":"a${l}${w}"}`, a]); add(["curl", ...pre, o, `{"q":"a${l}`, "--json", `${w}"}`, a]); }
  add(["curl", "-X", "DELETE", `${a}?q=a${l}${w}`]);
  add(["sh", "-c", `curl --json '{"q":"a${l}${w}"}' ${a}`]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--post-data", `{"q":"a${l}${w}"}`, a]);
  for (const p of ["http", "xh"]) { add([p, "POST", a, `q:="a${l}${w}"`, "--ignore-netrc"]); add([p, a, `q:="a${l}${w}"`, "--ignore-netrc"]); add([p, "POST", a, "--raw", `{"q":"a${l}${w}"}`, "--ignore-netrc"]); }
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
