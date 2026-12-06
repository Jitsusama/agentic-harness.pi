import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = [`${C}/projects/prod-project/zones/z/instances/i`, `${C}/projects%2Fprod-project/zones/z/instances/i`, `${C}/projects/dev-x/zones/z/instances/i`, `${C}/projects/prod-project:getIamPolicy`, `${C}/projects/123456789012/zones`, "https://example.com/x?p=prod-project", "https://example.com/x"];
const CURL = [[], ["-4XDELETE"], ["-6XDELETE"], ["-#XPATCH"], ["-4d", "{}"], ["-#T", "./f"], ["-X", "DELETE", "-4d", "-XGET"], ["-X", "GET", "-X", "DELETE"], ["-X", "DELETE", "-X", "GET"], ["-G", "-F", "a=b"], ["-G", "-T", "./f.json"], ["-G", "-d", "a=b"], ["-G", "--json", "x"], ["-X", "GET", "-d", "{}"], ["-I"], ["-d", "{}"], ["--json", "{}"], ["-T", "./f"], ["-F", "a=b"], ["-sSXDELETE"], ["-X", "get"], ["-X", "HEAD", "-d", "x"], ["--request", "PATCH"], ["-XPOST"], ["-I", "-X", "DELETE"]];
const WGET = [[], ["--method=GET", "--method=DELETE"], ["--method=DELETE", "--method=GET"], ["--method=GET", "--method=HEAD"], ["--method=DELETE"], ["--method", "DELETE"], ["--post-data", "x"], ["--body-data", "x", "--method=GET"], ["--post-file", "./f"], ["--method=get"]];
const ITEMS = [[], ["a b=c"], ["a\\:b=c"], ["=c"], ["x%3D=1"], ["x=%3D1"], ["%20x=1"], ["%2Do=x"], ["a=b"], ["a==b"], ["A:b"], ["a:=1"], ["@./f"]];
for (const a of ADDR) {
  for (const c of CURL) { add(["curl", ...c, a]); add(["sh", "-c", `curl ${c.join(" ")} ${a}`]); add(["curl", a, ...c]); }
  for (const w of WGET) { add(["wget", "--no-netrc", "--max-redirect=0", ...w, a]); }
  for (const p of ["http", "xh", "https"]) for (const m of [[], ["GET"], ["get"], ["HEAD"], ["POST"], ["delete"], ["PATCH"]]) for (const i of ITEMS) {
    const u = p === "https" ? a.replace("https://", "") : a;
    add([p, ...m, u, ...i, "--ignore-netrc"]); add([p, ...m, `${u}/stop`, ...i, "--ignore-netrc"]);
  }
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
