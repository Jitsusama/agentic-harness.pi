const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const IDS = ["prod-project", "test-prod", "note-prod", "ua11ce-prod", "beta-prod", "face-prod", "r2d2-prod", "acme-prod", "u00e9-prod", "b0b-prod"];
const judged = { projects: [...IDS.map((id) => ({ id })), { id: "num-prod", number: "123456789012" }] } as never;
const NAMES = [...IDS, "123456789012"];
const A = "https://logging.googleapis.com/v2/entries:write";
let seed = Number(process.argv[3] ?? 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
const PIECES = ["\\\\", "\\\\", "\\\"", "\\/", "\\n", "\\t", "\\b", "\\r", "\\f", "\\u005c", "\\u005C", "\\u0025", "\\u0020", "\\u000a", "%", "%5C", "%25", "%5c", "%u", "%2", "a", "-", "u", "n", "t", "5", "c", "C", " ", ".", "/", ":", "=", "u00", "0", "2d", "x"];
const esc = (ch: string) => { const r = rnd(); const h = ch.charCodeAt(0).toString(16).padStart(4, "0"); return r < 0.75 ? ch : r < 0.88 ? `\\u${h}` : `\\u${h.toUpperCase()}`; };
const bound = (s: string, n: string) => { let i = -1; while ((i = s.indexOf(n, i + 1)) >= 0) { const b = s[i - 1] ?? " ", a = s[i + n.length] ?? " "; const w = /[0-9]+$/.test(n) && n === "123456789012" ? /[0-9]/ : /[A-Za-z0-9-]/; if (!w.test(b) && !w.test(a)) return true; } return false; };
let tried = 0, named = 0, missed = 0; const kinds = new Map<string, string>();
const N = Number(process.argv[4] ?? 200000);
for (let k = 0; k < N; k++) {
  const name = pick(NAMES);
  const lead = Array.from({ length: Math.floor(rnd() * 4) }, () => pick(PIECES)).join("");
  const tail = Array.from({ length: Math.floor(rnd() * 3) }, () => pick(PIECES)).join("");
  const body = `{"q":"${lead}${[...name].map(esc).join("")}${tail}"}`;
  let parsed: string; try { parsed = JSON.parse(body).q; } catch { continue; }
  if (typeof parsed !== "string") continue;
  tried++;
  if (!NAMES.some((n) => bound(parsed, n))) continue;
  named++;
  for (const argv of [["curl", "--json", body, A], ["curl", "-X", "DELETE", "-d", body, A]]) {
    const u = refusedUnseen(argv, judged, "SECRET");
    if (u === undefined) { missed++; const key = lead.replace(/[a-z0-9]/gi, "x") + "|" + name; if (kinds.size < 40 && !kinds.has(key)) kinds.set(key, body + "  => " + JSON.stringify(parsed)); }
  }
}
console.log(dir, "tried", tried, "parsed names a project", named, "let by", missed);
for (const v of kinds.values()) console.log("  ", v);
