import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const HOSTS = ["https://cloudresourcemanager.googleapis.com/v3/things", "https://cloudresourcemanager.googleapis.com/v3/folders/9", "https://cloudresourcemanager.googleapis.com/v3/projects/dev-x", "https://cloudresourcemanager.googleapis.com/v3/folders/9:getIamPolicy", "https://storage.googleapis.com/storage/v1/b/x/o", "https://example.com/x", "https://content-cloudresourcemanager.googleapis.com/v3/things?a=b", "https://cloudresourcemanager.clients6.google.com/v3/things", "https://admin.googleapis.com/admin/directory/v1/users"];
const WORDS = ["parent==organizations/1", "parent==folders/2", "p==billingAccounts/X", "parent==@f.txt", "q==1", "parent==projects/dev-x", "par\\ent==organizations/1", "parent\\==folders/2", "note=a==organizations/1", "a:b==organizations/1", "a\\:b==tagKeys/1", "x==@organizations/1", "organizations/1==x", "parent:=organizations/1", "parent=organizations/1", "parent@organizations/1"];
for (const p of ["http", "xh", "https"]) for (const m of [[], ["GET"], ["POST"], ["delete"], ["HEAD"], ["PATCH"]]) for (const h of HOSTS) for (const w of WORDS) {
  const a = p === "https" ? h.replace("https://", "") : h;
  add([p, ...m, a, w, "--ignore-netrc"]);
  add([p, ...m, a, "q==1", w, "--ignore-netrc"]);
  add([p, ...m, a, w, "b=2", "--ignore-netrc"]);
}
for (const o of ["--http-user", "--http-password", "--password", "--user"]) for (const v of ["a", "a\nX: 1", "a\r\nX: 1", "$SECRET"]) for (const h of ["https://example.com/x", "https://cloudresourcemanager.googleapis.com/v3/folders/9"]) for (const m of [[], ["--method=POST"], ["--post-data=x"]]) {
  add(["wget", "--no-netrc", "--max-redirect=0", ...m, `${o}=${v}`, h]);
}
for (const u of ["a%0AX", "a%0dX%3A%201", "a:b%0AX", "a%0aX:pw", "a", "a:b", "a%20b", "a%0", "%0A"]) for (const h of ["example.com/x", "cloudresourcemanager.googleapis.com/v3/folders/9", "example.com/x%0Ay"]) for (const p of [["wget", "--no-netrc", "--max-redirect=0"], ["curl"], ["curl", "-u", "a:b"], ["wget", "--no-netrc", "--max-redirect=0", "--method=POST"]]) {
  add([...p, `https://${u}@${h}`]);
}
// curl files for the address across hosts and methods
for (const v of ["q@f.txt", "@f.txt", "parent@f.txt", "a=@f.txt"]) for (const h of HOSTS) for (const m of [[], ["-X", "POST"], ["-X", "DELETE"], ["-F", "a=b"], ["-X", "GET"]]) {
  add(["curl", "-G", "--data-urlencode", v, ...m, h]);
  add(["curl", "-G", "--data-urlencode", v, ...m, "https://example.com/x", h]);
  add(["curl", "-G", "-d", "parent=organizations/1", ...m, "https://example.com/x", h]);
  add(["curl", "-G", "-d", "parent=organizations/1", ...m, "--url", h]);
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
