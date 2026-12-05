import { readFileSync } from "node:fs";
const a = JSON.parse(readFileSync("out-main.json", "utf8"));
const b = JSON.parse(readFileSync("out-head.json", "utf8"));
let same = 0, passBoth = 0, setDiff = [], words = new Map(), count = new Map(), threw = 0;
const shape = (s) => s.replace(/\(.*\)/s, "(…)").replace(/runs \S+,/, "runs X,").replace(/names \S+ (as|where|by)/, "names X $1").replace(/runs \S+ as more/, "runs X as more").slice(0, 110);
for (let i = 0; i < a.length; i += 1) {
  const m = a[i].said, h = b[i].said;
  if (m?.threw || h?.threw) { threw += 1; if (JSON.stringify(m) !== JSON.stringify(h)) setDiff.push([a[i].argv, m, h]); continue; }
  if ((m === null) !== (h === null)) { setDiff.push([a[i].argv, a[i].j, m, h]); continue; }
  if (m === null) { passBoth += 1; same += 1; continue; }
  if (m.unlisted !== h.unlisted) { const k = `${m.unlisted === undefined ? "-" : "counted"} -> ${h.unlisted === undefined ? "-" : "counted"}`; count.set(k, (count.get(k) ?? 0) + 1); }
  if (m.why === h.why) { same += 1; continue; }
  const k = `${shape(m.why)}\n      => ${shape(h.why)}`;
  const at = words.get(k) ?? { n: 0, eg: a[i].argv };
  at.n += 1; words.set(k, at);
}
console.log(`calls ${a.length}; same answer ${same} (let by on both ${passBoth}); threw ${threw}`);
console.log(`SET DIFFERENCES (let by on one, refused on the other): ${setDiff.length}`);
for (const d of setDiff.slice(0, 20)) console.log("  ", JSON.stringify(d).slice(0, 400));
console.log("count of unlisted programs changed:", JSON.stringify([...count]));
console.log(`refused on both with other words: ${[...words.values()].reduce((n, w) => n + w.n, 0)} in ${words.size} kinds`);
for (const [k, v] of [...words].sort((x, y) => y[1].n - x[1].n)) console.log(`${String(v.n).padStart(6)}  ${k}\n         e.g. ${JSON.stringify(v.eg).slice(0, 160)}`);
