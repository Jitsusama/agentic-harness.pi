import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("all-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
const out = [...cases];
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); out.push({ argv, given }); added += 1; } };
const DATA = ["-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "--data-ascii", "--json"];
const ABOVE = ["parent=organizations/1", "parent=folders/2", "p=billingAccounts/X", "parent@f.txt", "@f.txt", "x", "parent=projects/dev-x", "organizations/1", "a=tagKeys/1"];
const HOSTS = ["https://cloudresourcemanager.googleapis.com/v3/things", "https://cloudresourcemanager.googleapis.com/v3/folders/9", "https://cloudresourcemanager.googleapis.com/v3/projects/dev-x", "https://storage.googleapis.com/storage/v1/b/x/o", "https://example.com/x", "https://content-cloudresourcemanager.googleapis.com/v3/things?a=b", "https://admin.googleapis.com/admin/directory/v1/users"];
const METHODS = [[], ["-X", "POST"], ["-X", "DELETE"], ["-X", "GET"], ["-F", "a=b"], ["-T", "p.json"], ["-I"]];
for (const g of [[], ["-G"], ["--get"]]) for (const o of DATA) for (const v of ABOVE) for (const h of HOSTS) for (const m of METHODS) {
  add(["curl", ...g, o, v, ...m, h]);
  add(["curl", o, v, ...m, h, ...g]);
}
for (const o of DATA) for (const o2 of DATA) for (const h of HOSTS.slice(0, 3)) for (const m of METHODS.slice(0, 3)) {
  add(["curl", "-G", o, "parent=", o2, "organizations/1", ...m, h]);
  add(["curl", "-G", o, "a=1", o2, "parent=folders/2", ...m, h]);
}
// every curl case of the suites: with -G in front, and with -G and a method
for (const { argv, given } of cases) {
  if (argv[0] === "curl" && !argv.includes("-G") && !argv.includes("--get")) {
    add(["curl", "-G", ...argv.slice(1)], given);
    add(["curl", "-G", "-X", "POST", ...argv.slice(1)], given);
    add(["curl", "-G", "-d", "parent=organizations/1", ...argv.slice(1)], given);
  }
  // httpie and xh: each word after the program written twice, and header-like addresses
  if (["http", "https", "xh"].includes(argv[0])) {
    for (let at = 1; at < argv.length; at += 1) {
      const next = [...argv]; next.splice(at, 0, argv[at]); add(next, given);
    }
  }
  if (argv[0] === "wget") {
    for (const o of ["--http-user", "--http-password", "--password", "--user"]) for (const v of ["a", "a\nX: 1", "a\r\nX-HTTP-Method-Override: DELETE", "$SECRET"]) {
      add([...argv.slice(0, -1), `${o}=${v}`, argv[argv.length - 1]], given);
    }
  }
}
const WORDS = ["Host:evil.example@real.example.com", "X-HTTP-Method-Override:DELETE@real.example.com", "_method==DELETE@real.example.com", "Host:@real.example.com", "accept:a@real.example.com", "host;@real.example.com", "a=b@real.example.com", "real.example.com/x", "https://real.example.com/x", "GET", "get", "Host:localhost", "X-HTTP-Method:PUT@cloudresourcemanager.googleapis.com/v3/folders/9"];
for (const p of ["https", "http", "xh"]) for (const m of [[], ["GET"], ["get"], ["POST"], ["HEAD"]]) for (const a of WORDS) for (const b of WORDS) {
  add([p, ...m, a, b, "--ignore-netrc"]);
  add([p, ...m, a, b, b, "--ignore-netrc"]);
  add([p, "--ignore-netrc", ...m, a, b]);
}
writeFileSync("stacked-cases.json", JSON.stringify(out));
console.log("added", added, "all", out.length);
