import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const HOSTS = ["https://example.com/x", "https://cloudresourcemanager.googleapis.com/v3/folders/9", "https://cloudresourcemanager.googleapis.com/v3/projects/dev-x"];
const WORDS = ["a;_method==delete", "a==1&_method=delete", "a==1;$httpMethod=DELETE", "a;b==1", "a==1&b=2", "a==x-http-method=1", "a==1&x-http-method-override=PUT", "a;_method=delete", "a=1&_method=delete", "a:1;_method=delete", "_method;==delete", "a==_method", "a\\;_method==delete", "a==1%26_method=delete", "a%3B_method==delete"];
const VALUES = ["a:pw", "a\n X: 1:pw", "a\nX: 1:pw", "a\r\nX: 1:pw", "a:p\nw", "tok", "tok\n X: 1", "$SECRET", "a:$SECRET"];
for (const p of ["http", "xh", "https"]) for (const h of HOSTS) {
  const u = p === "https" ? h.replace("https://", "") : h;
  for (const m of [[], ["GET"], ["POST"], ["get"]]) for (const w of WORDS) { add([p, ...m, u, w, "--ignore-netrc"]); add([p, ...m, u, "q==1", w, "--ignore-netrc"]); }
  for (const o of ["-a", "--auth", "--bearer", "--boundary", "-A", "--auth-type", "--raw", "--timeout"]) for (const v of VALUES) {
    add([p, o, v, u, "--ignore-netrc"]);
    add([p, `${o.startsWith("--") ? `${o}=` : o}${v}`, u, "--ignore-netrc"]);
    add([p, "-A", "digest", o, v, "GET", u, "--ignore-netrc"]);
  }
}
const S = "https://identitytoolkit.googleapis.com/admin/v2/projects";
for (const t of ["/.", "/%2e", "/./", "/", "", "/dev-x/config", "/./dev-x/config", "/.x/config", "/../x", "/.?a=b", "/dev-x/."]) for (const m of [[], ["-X", "PATCH"], ["-d", "{}"], ["-X", "GET"]]) { add(["curl", ...m, S + t]); add(["curl", ...m, "https://admin.googleapis.com/admin/directory/v1/projects" + t]); }
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
