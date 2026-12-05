import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = ["https://logging.googleapis.com/v2/entries:write", `${C}/projects/dev-x/zones`, `${C}/projects/dev-x/zones:getIamPolicy`, "https://example.com/x"];
const NAMES = ["test-prod", "note-prod", "ua11ce-prod", "beta-prod", "face-prod", "r2d2-prod", "prod-project", "Test-prod"];
const BEFORE = ["%5C", "\\u005c", "\\u005C", "\\\\", "\\", "%5c", "%255C", "\\n", "\\t", "\\u000a", "%0A", "%20", " ", "/", "%2F", "\\/", "%5C%5C", "\\\\\\\\", "%5Cu005c", "C%3A%5C", "a", "-", "%2D", "\\u002d"];
const PRE = [[], ["-X", "POST"], ["-X", "DELETE"], ["-G"], ["-X", "GET"]];
for (const a of ADDR) for (const n of NAMES) for (const b of BEFORE) {
  for (const pre of PRE) {
    for (const o of ["-d", "--json", "--data-raw"]) { add(["curl", ...pre, o, `q=a${b}${n}`, a]); add(["curl", ...pre, o, `{"q":"a${b}${n}.ds.t"}`, a]); }
    add(["curl", ...pre, `${a}?q=a${b}${n}`]);
    add(["curl", ...pre, "-d", `q=a${b}`, "--json", n, a]);
  }
  add(["curl", "-X", "DELETE", `https://storage.googleapis.com/storage/v1/b/x${b}${n}/o/y`]);
  add(["sh", "-c", `curl -d 'q=a${b}${n}' ${a}`]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--post-data", `q=a${b}${n}`, a]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--method=DELETE", `${a}?q=a${b}${n}`]);
  for (const p of ["http", "xh"]) { add([p, "POST", a, `q=a${b}${n}`, "--ignore-netrc"]); add([p, "POST", a, `q:="a${b}${n}"`, "--ignore-netrc"]); add([p, "DELETE", a, `q==a${b}${n}`, "--ignore-netrc"]); add([p, "DELETE", `${a}?q=a${b}${n}`, "--ignore-netrc"]); }
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
