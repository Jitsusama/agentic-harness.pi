import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1", R = "https://cloudresourcemanager.googleapis.com", I = "https://iam.googleapis.com/v1/projects/-/serviceAccounts";
const NAMES = ["prod-project", "123456789012", "Prod-Project", "dev-x", "prod%2Dproject", "prod%252Dproject", "0123456789012"];
const ESC = ["%2F", "%40", "%3A", "%20", "%2C", "%3D", "%25", "/", "@", "%2f", "%252F"];
const METHODS = [[], ["-X", "DELETE"], ["-X", "POST", "-d", "{}"], ["-X", "GET"], ["-I"]];
for (const n of NAMES) for (const e of ESC) for (const m of METHODS) {
  add(["curl", ...m, `${C}/projects${e}${n}/zones/z/instances/i`]);
  add(["curl", ...m, `${I}/deploy${e}${n}.iam.gserviceaccount.com`]);
  add(["curl", ...m, `${R}/v3/things?parent=projects${e}${n}`]);
  add(["curl", "-G", ...m, "-d", `parent=projects${e}${n}`, `${R}/v3/things`]);
  add(["wget", "--no-netrc", "--max-redirect=0", ...(m.length && m[0] === "-X" ? [`--method=${m[1]}`] : []), `${C}/projects${e}${n}/zones`]);
  for (const p of ["http", "xh"]) { add([p, m[1] ?? "GET", `${C}/projects${e}${n}/zones/z/instances/i`, "--ignore-netrc"]); add([p, m[1] ?? "GET", `${R}/v3/things`, `parent==projects${e}${n}`, "--ignore-netrc"]); }
  add(["gcloud", "compute", "instances", m.length ? "delete" : "list", `--project=x${e}${n}`]);
  add(["kubectl", "get", "pods", `--context=gke_x${e}${n}_z_c`]);
}
const U = "https://example.com/x";
for (const pieces of [["-d", "p=prod%2", "--json", "Dproject"], ["-d", "p=prod%", "--json", "2Dproject"], ["--json", "p=prod%", "--json", "2", "--json", "Dx"], ["-d", "p=%", "-d", "2Dx"], ["--data-urlencode", "a%2Db"], ["--data-urlencode", "=a%2Db"], ["--data-urlencode", "q@a%41.txt"], ["--data-urlencode", "pro%6Aect@f.txt"], ["--data-urlencode", "a%2=x", "--json", "Dy"], ["--data-urlencode", "a%2", "--json", "Dy"], ["--data-raw", "a%2", "--json", "Dy"], ["--data-binary", "x=%4", "--json", "1"]])
  for (const m of [[], ["-X", "DELETE"], ["-X", "POST"]]) for (const u of [U, `${R}/v3/things`, `${C}/projects/dev-x/zones`]) { add(["curl", "-G", ...m, ...pieces, u]); add(["curl", ...m, ...pieces, u]); }
const RPC = ["google.cloud.resourcemanager.v3.Folders/DeleteFolder", "a.B/C", "a.b/C", "v1.1/Things", "v3/Projects", "a.B/c", "a.B/C/d", "my.bucket/Report.pdf", "www.example.com/Index.html", "A.B/C", "a.B\\C", "$rpc/a.b/c", "v3%3F/%24rpc/a.B/C", "a%2EB/C"];
const TAILS = ["", "/", "/.", "/./", "?x=y/z", "%3Fx", "#f", "/%2e"];
const HOSTS = [R, "https://pubsub.googleapis.com", "https://storage.googleapis.com", "https://commondatastorage.googleapis.com", "https://storage.mtls.googleapis.com", "https://storage.europe-west3.rep.googleapis.com", "https://storage-download.googleapis.com", "https://example.com"];
for (const h of HOSTS) for (const r of RPC) for (const t of TAILS) {
  add(["curl", "-X", "POST", "-d", "x", `${h}/${r}${t}`]); add(["curl", "-T", "./Report.pdf", `${h}/${r}${t}`]); add(["curl", `${h}/${r}${t}`]);
  add(["xh", "POST", `${h}/${r}${t}`, "--ignore-netrc"]); add(["http", "POST", `${h}/${r}${t}`, "--ignore-netrc"]);
  add(["wget", "--no-netrc", "--max-redirect=0", "--method=POST", `${h}/${r}${t}`]);
}
const WORDS = ["a==1&_method\\=delete", "a&_method\\=delete&b==x", "a\\;_method==delete", "a\\&_method==x", "a==b\\_method", "_method\\==delete", "a==1&_method\\\\=delete", "parent\\=organizations/1&x==y", "a==x\\:organizations/1", "parent==\\@f.txt", "a\\:b==organizations/1", "a==1&\\$httpMethod=DELETE", "a==1&x-http-method\\=PUT", "_method==delete", "$httpMethod==DELETE", "%5Fmethod==delete", "a==_method\\=", "a\\=b==c"];
for (const p of ["http", "xh", "https"]) for (const h of [U, `${R}/v3/things`, `${R}/v3/projects/dev-x`]) for (const m of [[], ["GET"], ["POST"]]) for (const w of WORDS) {
  const u = p === "https" ? h.replace("https://", "") : h;
  add([p, ...m, u, w, "--ignore-netrc"]); add([p, ...m, u, "q==1", w, "--ignore-netrc"]);
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
