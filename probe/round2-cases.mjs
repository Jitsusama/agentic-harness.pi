import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
const add = (argv, given = "SECRET") => { const k = JSON.stringify([argv, given]); if (!seen.has(k)) { seen.add(k); cases.push({ argv, given }); added += 1; } };
const C = "https://compute.googleapis.com/compute/v1";
const ADDR = [`${C}/projects%2Fprod-project/zones/z/instances/i`, `${C}/projects/prod-project/zones/z/instances/i`, `${C}/projects/dev-x/zones/z/instances/i`, `${C}/projects/prod%252Dproject/zones`, "https://example.com/a%252Db", "https://example.com/x"];
const WRAPS = ["-H X-A:%20%23 -X DELETE", "-H X-A:%27 -X DELETE", "-A x%20%23 -X DELETE", "-A x%0A -X DELETE", "-A x%3B -X DELETE", "-X DELETE", "", '-X DELETE -H "Authorization: Bearer $SECRET"', '-A x%20%23 -X DELETE -H "Authorization: Bearer $SECRET"'];
for (const a of ADDR) for (const w of WRAPS) for (const sh of ["sh", "bash", "dash"]) { add([sh, "-c", `curl ${a} ${w}`]); add([sh, "-c", `curl ${w} ${a}`]); add([sh, "-c", `wget --no-netrc --max-redirect=0 ${a}`]); }
const OPTS = { curl: ["--output-dir", "--max-redirs", "--aws-sigv4", "--proto", "-o", "--output", "-A", "--user-agent", "-H", "-d", "--json", "--range", "-u", "--max-time", "--data-raw", "-e"], wget: ["--user-agent", "-U", "--header", "-O", "--post-data", "--tries", "--referer", "--http-user"] };
const VALS = ["-XGET", "%2DXGET", "-G", "--get", "--method=GET", "%2D%2Dmethod=GET", "-", "-500", "-1", "--", "-x", "--x", "x", "-I", "--head", "=https"];
for (const [p, opts] of Object.entries(OPTS)) for (const o of opts) for (const v of VALS) for (const a of ADDR) {
  const pre = p === "wget" ? ["wget", "--no-netrc", "--max-redirect=0"] : ["curl"];
  add([...pre, o, v, a]); add([...pre, ...(p === "wget" ? ["--method=DELETE"] : ["-X", "DELETE"]), o, v, a]); add([...pre, o, v, ...(p === "wget" ? ["--method=DELETE"] : ["-X", "DELETE"]), a]);
  if (p === "curl") add([...pre, "-d", "{}", o, v, a]);
}
for (const p of ["http", "xh"]) for (const o of ["--auth", "-a", "--timeout", "--output", "-o", "--session", "--verify"]) for (const v of VALS) for (const a of ADDR) { add([p, o, v, "POST", a, "--ignore-netrc"]); add([p, o, v, "GET", a, "--ignore-netrc"]); add([p, o, v, a, "--ignore-netrc"]); }
for (const path of ["repos/acme/prod-project", "repos/acme/prod%2Dproject", "repos/acme%2Fprod-project", "repos/acme%2FProd-Project", "repos/acme/dev%2Dx", "repos/acme%2F123456789012"]) for (const m of [["-X", "DELETE"], [], ["-X", "GET"]]) { add(["gh", "api", ...m, path]); add(["sh", "-c", `gh api ${m.join(" ")} ${path}`]); add(["kubectl", "get", "pods", "-l", `x=${path}`]); add(["helm", "status", path]); }
writeFileSync("stacked-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
