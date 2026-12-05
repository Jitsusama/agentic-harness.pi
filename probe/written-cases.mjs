import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const HOSTS = ["https://compute.googleapis.com/compute/v1", "https://example.com/v1", "https://cloudresourcemanager.googleapis.com/v3", "https://storage.googleapis.com/storage/v1"];
const NAMES = ["prod-project", "prod%2Dproject", "prod%2dproject", "pro%64-project", "%70rod-project", "123456789012", "%31%32%33456789012", "dev-x", "dev%2Dx", "a%2Fb", "a%20b", "a%252Db", "a%", "a%2", "a%zz", "%7Euser", "a%5Fb", "a%2Eb", "%2e", "a%3Ab", "a%40b", "%41%42"];
const METHODS = [[], ["-X", "POST"], ["-X", "DELETE"], ["-X", "GET"], ["-I"], ["-d", "{}"]];
for (const h of HOSTS) for (const n of NAMES) {
  for (const m of METHODS) { add(["curl", ...m, `${h}/projects/${n}/zones/z/instances/i`]); add(["curl", ...m, `${h}/things?project=${n}`]); }
  add(["curl", "-G", "-d", `project=${n}`, "-X", "POST", `${h}/things`]);
  add(["curl", "-G", "-d", `project=${n}`, `${h}/things`]);
  add(["curl", "-G", "--data-urlencode", `project=${n}`, "-X", "POST", `${h}/things`]);
  add(["curl", "-G", "--data-urlencode", `${n}=x`, "-X", "POST", `${h}/things`]);
  add(["curl", "-G", "--json", `project=${n}`, `${h}/things`]);
  add(["curl", "-d", `project=${n}`, `${h}/things`]);
  add(["curl", "-H", `X-Project: ${n}`, `${h}/things`]);
  add(["sh", "-c", `curl -X DELETE ${h}/projects/${n}/x`]);
  for (const m of [[], ["--method=DELETE"], ["--post-data=x"]]) add(["wget", "--no-netrc", "--max-redirect=0", ...m, `${h}/projects/${n}/x`]);
  for (const p of ["http", "xh", "https"]) for (const m of [[], ["GET"], ["DELETE"]]) {
    const u = (p === "https" ? h.replace("https://", "") : h);
    add([p, ...m, `${u}/projects/${n}/x`, "--ignore-netrc"]);
    add([p, ...m, `${u}/things`, `project==${n}`, "--ignore-netrc"]);
    add([p, ...m, `${u}/things`, `project=${n}`, "--ignore-netrc"]);
  }
}
const G = ["https://cloudresourcemanager.googleapis.com", "https://pubsub.googleapis.com", "https://storage.googleapis.com", "https://example.com", "https://content-cloudresourcemanager.googleapis.com", "https://cloudresourcemanager.clients6.google.com"];
const PATHS = ["/$rpc/google.cloud.resourcemanager.v3.Organizations/SetIamPolicy", "/%24rpc/google.cloud.resourcemanager.v3.Organizations/SetIamPolicy", "/%24RPC/a.B/C", "/v3/$rpc/a.B/C", "/google.cloud.resourcemanager.v3.Folders/DeleteFolder", "//google.cloud.resourcemanager.v3.Folders/./DeleteFolder", "/google.cloud.resourcemanager.v3.Folders/DeleteFolder?x=1", "/google.cloud.resourcemanager.v3.Folders/DeleteFolder/", "/a.b/c", "/a.B/C/D", "/v1.1/Things", "/v3/projects", "/v3/projects/dev-x:setIamPolicy", "/v1/projects/p/topics/t:publish", "/$rpc", "/rpc/a.B/C", "/x$rpc/a.B/C", "\\$rpc\\a.B\\C", "/google.iam.v1.IAMPolicy/SetIamPolicy", "/google.iam.v1.IAMPolicy/GetIamPolicy"];
for (const g of G) for (const p of PATHS) {
  for (const m of [[], ["-X", "POST"], ["-d", "x"], ["--json", "{}"], ["-X", "GET"], ["-I"], ["--http2", "-X", "POST"], ["-G", "-d", "x", "-X", "POST"]]) add(["curl", ...m, g + p]);
  for (const m of [[], ["--method=POST"], ["--post-data=x"]]) add(["wget", "--no-netrc", "--max-redirect=0", ...m, g + p]);
  for (const q of ["http", "xh", "https"]) for (const m of [[], ["GET"], ["POST"]]) add([q, ...m, q === "https" ? (g + p).replace("https://", "") : g + p, "--ignore-netrc"]);
  add(["sh", "-c", `curl -X POST '${g + p}'`]);
}
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
