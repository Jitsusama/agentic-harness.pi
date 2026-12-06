import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = ["https://logging.googleapis.com/v2/entries:write", `${C}/projects/dev-x/zones`, `${C}/projects/dev-x/zones:getIamPolicy`, "https://example.com/x"];
const EMPTY = [["--data-urlencode", "@/dev/null"], ["--data-urlencode", "p@/dev/null"], ["--data-urlencode", "@./empty"], ["--data-urlencode", "@-"], ["--data-urlencode", "="], ["--data-urlencode", ""], ["--data-urlencode", "p="], ["-d", ""], ["-d", "@/dev/null"], ["--json", ""], ["--json", "@/dev/null"], ["--data-binary", "@/dev/null"], ["--data-raw", ""], ["--data-raw", "@/dev/null"], ["--data-ascii", "@./empty"]];
const HALVES = [["prod-", "project"], ["Prod-", "project"], ["123456", "789012"], ["test-", "prod"], ["prod%2", "Dproject"], ["dev-", "x"]];
const PRE = [[], ["-X", "POST"], ["-X", "DELETE"], ["-G"], ["-G", "-X", "DELETE"]];
for (const a of ADDR) for (const pre of PRE) for (const [h1, h2] of HALVES) for (const e of EMPTY) for (const o1 of ["--json", "-d"]) {
  add(["curl", ...pre, ...e, o1, h1, "--json", h2, a]);
  add(["curl", ...pre, o1, h1, ...e, "--json", h2, a]);
  add(["curl", ...pre, "--json", "x", ...e, o1, h1, "--json", h2, a]);
  add(["curl", ...pre, ...e, ...e, o1, h1, "--json", h2, a]);
  add(["sh", "-c", `curl ${pre.join(" ")} ${e[0]} '${e[1]}' ${o1} '${h1}' --json '${h2}' ${a}`]);
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
