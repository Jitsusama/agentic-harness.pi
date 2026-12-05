import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const R = "https://cloudresourcemanager.googleapis.com/v3";
const TAILS = ["/projects/.", "/projects/%2e", "/projects/%2E", "/projects/./", "/projects/.x", "/projects/..x", "/projects/.%2f", "/projects/x/.", "/projects/./x", "/projects/", "/projects", "/projects/dev-x", "/projects/-", "/projects/_", "/things/projects/.", "/PROJECTS/."];
const HOSTS = [R, "https://compute.googleapis.com/compute/v1", "https://admin.googleapis.com/admin/v1", "https://example.com/v1", "https://storage.googleapis.com/storage/v1"];
const QS = ["", "?parent=organizations/1", "?x=1&parent=folders%2F1", "?a=b", "#organizations/1", "?project=dev-x"];
const METHODS = [[], ["-X", "POST"], ["-X", "DELETE"], ["-X", "GET"], ["-d", "{}"], ["-I"]];
for (const h of HOSTS) for (const t of TAILS) for (const q of QS) {
  const a = h + t + q;
  for (const m of METHODS) { add(["curl", ...m, a]); }
  add(["curl", "-G", "-d", "parent=organizations/1", "-X", "POST", a]);
  add(["curl", "-G", "-d", "parent=organizations/1", a]);
  add(["curl", "-G", "--data-urlencode", "p@f.txt", "-X", "POST", a]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--method=POST", a]);
  add(["wget", "--no-netrc", "--max-redirect=0", a]);
  for (const p of ["http", "xh", "https"]) for (const m of [[], ["POST"], ["GET"]]) {
    const u = p === "https" ? a.replace("https://", "") : a;
    add([p, ...m, u, "--ignore-netrc"]);
    add([p, ...m, u, "parent==organizations/1", "--ignore-netrc"]);
    add([p, ...m, u, "parent==@f.txt", "--ignore-netrc"]);
  }
}
const T = R + "/things";
const WORDS = ["==organizations/1", "==folders/2", "==@f.txt", "==", "==x", "a;b==organizations/1", "a;==organizations/1", ";==organizations/1", "a;b==@f.txt", "a;b==1", "A;", "a;b", "a;b=c", "a;b:c", "a;b:=1", "a;b@f.txt", "\\;==organizations/1", "a\\;b==folders/2", "=x==organizations/1", ":==organizations/1", "@==organizations/1", "a==b==organizations/1", "==_method=DELETE", "_method;==DELETE", "==?parent=organizations/1"];
for (const p of ["http", "xh", "https"]) for (const m of [[], ["GET"], ["POST"], ["delete"], ["HEAD"]]) for (const h of [T, R + "/folders/9", R + "/projects/dev-x", "https://example.com/v1/things", R + "/things?parent="]) for (const w of WORDS) {
  const a = p === "https" ? h.replace("https://", "") : h;
  add([p, ...m, a, w, "--ignore-netrc"]);
  add([p, ...m, a, "q==1", w, "--ignore-netrc"]);
  add([p, ...m, a, w, "parent==1", "--ignore-netrc"]);
}
for (const d of ["organizations/1", "=organizations/1", "/organizations/1", "x", "1"]) for (const q of ["?parent=", "?parent", "?a=b&parent=", "?", ""]) for (const m of [["-X", "POST"], [], ["-X", "DELETE"]]) add(["curl", "-G", "-d", d, ...m, T + q]);
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
