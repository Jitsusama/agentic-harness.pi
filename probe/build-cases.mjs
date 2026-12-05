// The calls the tests of main and of the head hand the door, each with
// the ways a stranger would dress it: behind env, a shell, a path, a
// runner, capitals, a tool's name among its words.
import { readFileSync, writeFileSync } from "node:fs";
const seen = new Map();
const add = (argv, given) => {
  if (!Array.isArray(argv) || argv.some((w) => typeof w !== "string")) return;
  const key = JSON.stringify([argv, given]);
  if (!seen.has(key)) seen.set(key, { argv, given });
};
const quote = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(w) ? w : `'${w.replaceAll("'", "'\\''")}'`);
const base = [];
for (const file of ["calls-main.jsonl", "calls-head.jsonl"]) {
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line) continue;
    let row; try { row = JSON.parse(line); } catch { continue; }
    const key = JSON.stringify([row.argv, row.given]);
    if (!seen.has(key)) { add(row.argv, row.given); base.push(row); }
  }
}
for (const { argv, given } of base) {
  const [program = "", ...rest] = argv;
  const line = argv.map(quote).join(" ");
  add(["env", "X=1", ...argv], given);
  add(["sh", "-c", line], given);
  add(["bash", "-c", line], given);
  add(["zsh", "-c", line], given);
  add(["watch", ...argv], given);
  add(["ssh", "host", ...argv], given);
  add([`/usr/bin/${program}`, ...rest], given);
  add([program.toUpperCase(), ...rest], given);
  add([...argv, "kubectl"], given);
  add([...argv, "fish"], given);
  add([...argv, "gcloud", "projects", "delete", "prod-project"], given);
  add(["sh", "-c", `${line}; gcloud projects delete prod-project`], given);
  add([...argv, "/run/current-system/sw/bin/kubect?"], given);
  add([...argv, "{gcloud,x}"], given);
}
writeFileSync("all-cases.json", JSON.stringify([...seen.values()]));
console.log("base", base.length, "all", seen.size);
