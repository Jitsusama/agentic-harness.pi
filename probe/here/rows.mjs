// Pulls each row of a test file's it.each tables: [label, script], with the it title it stands under.
import { readFileSync, writeFileSync } from "node:fs";
const [file, out] = process.argv.slice(2);
const src = readFileSync(file, "utf8");
const consts = {};
for (const m of src.matchAll(/^const ([A-Z_]+) = ("(?:[^"\\]|\\.)*");/gm)) consts[m[1]] = JSON.parse(m[2]);
const rows = [];
const str = "(\"(?:[^\"\\\\]|\\\\.)*\"|`(?:[^`\\\\]|\\\\.)*`|'(?:[^'\\\\]|\\\\.)*')";
const each = /it\.each\(\[([\s\S]*?)\n\t\]\)\(\s*"([^"]*)"/g;
for (const t of src.matchAll(each)) {
  for (const r of t[1].matchAll(new RegExp(`\\[\\s*${str},\\s*${str},?\\s*\\]`, "g"))) {
    try {
      const [label, script] = new Function(...Object.keys(consts), `return [${r[1]}, ${r[2]}];`)(...Object.values(consts));
      rows.push({ owner: t[2], name: label, body: "", script });
    } catch { console.log("skipped a row under", t[2]); }
  }
}
writeFileSync(out, JSON.stringify(rows));
console.log(rows.length, "rows from", file);
