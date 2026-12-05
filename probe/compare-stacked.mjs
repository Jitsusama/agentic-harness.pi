import { readFileSync } from "node:fs";
const [, , A, B] = process.argv;
const a = JSON.parse(readFileSync(`out-${A}.json`, "utf8")), b = JSON.parse(readFileSync(`out-${B}.json`, "utf8"));
const shape = (s) => s.replace(/\(.*\)/s, "(…)").replace(/to \S+( with|,)/, "to X$1").slice(0, 150);
let same = 0, pass = 0, threw = 0, count = 0; const now = new Map(), gone = new Map(), words = new Map();
const put = (m, k, argv) => { const at = m.get(k) ?? { n: 0, eg: [] }; at.n += 1; if (at.eg.length < 3) at.eg.push(argv); m.set(k, at); };
for (let i = 0; i < a.length; i += 1) {
  const x = a[i].said, y = b[i].said;
  if (x?.threw || y?.threw) { threw += 1; continue; }
  if (x === null && y === null) { pass += 1; same += 1; continue; }
  if (x === null) { put(now, shape(y.why), a[i].argv); continue; }
  if (y === null) { put(gone, shape(x.why), a[i].argv); continue; }
  if (x.unlisted !== y.unlisted) count += 1;
  if (x.why === y.why) { same += 1; continue; }
  put(words, `${shape(x.why)}\n      => ${shape(y.why)}`, a[i].argv);
}
const sum = (m) => [...m.values()].reduce((n, v) => n + v.n, 0);
const show = (m) => { for (const [k, v] of [...m].sort((p, q) => q[1].n - p[1].n)) { console.log(`${String(v.n).padStart(6)}  ${k}`); for (const e of v.eg) console.log(`         e.g. ${JSON.stringify(e).slice(0, 220)}`); } };
console.log(`calls ${a.length}; same answer ${same} (let by on both ${pass}); threw ${threw}; count changed ${count}`);
console.log(`\nNOW REFUSED, let by before: ${sum(now)} in ${now.size} kinds`); show(now);
console.log(`\nNOW LET BY, refused before: ${sum(gone)} in ${gone.size} kinds`); show(gone);
console.log(`\nrefused on both with other words: ${sum(words)} in ${words.size} kinds`); show(words);
