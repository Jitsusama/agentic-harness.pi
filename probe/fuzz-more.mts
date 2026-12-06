// fuzz-more.mts COUNT SEED DIR OLD MAIN: small texts around brackets and braces held farther; says where DIR finds less than OLD or than MAIN.
const [count, seed0, dir, old, main] = process.argv.slice(2);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [jd, jo, jm] = await Promise.all([dir, old, main].map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
const D = "gcloud projects delete acme-prod";
const P = ["${ (echo case x); }", "${ echo case x; }", "${ (case x in", "${ ( # ", "$(echo case x", "$( # (", "$(", ")", "; }", "$'a\\')'", "'", '"', " # ", "\n", "echo a", "; ", " in y)", "esac", "(", "it's", ": ", "${x", "}", D, "bash del.sh", "; ", "\n"];
let seed = Number(seed0);
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const read = (path: string) => (path.replace(/^\.\//, "") === "del.sh" ? `${D}\n` : undefined);
const grave = (j: typeof jd, text: string) => { try { return j(text, PROD as never, read)?.grave?.length ? 2 : j(text, PROD as never, read) === null ? 0 : 1; } catch { return 3; } };
let lessOld = 0, lessMain = 0, more = 0;
for (let i = 0; i < Number(count); i++) {
	const text = Array.from({ length: 2 + rnd(10) }, () => P[rnd(P.length)]).join("");
	const [d, o, m] = [grave(jd, text), grave(jo, text), grave(jm, text)];
	if (d < m && m < 3) { lessMain++; if (lessMain <= 5) console.log("LESS-MAIN", d, m, JSON.stringify(text)); }
	else if (d < o && o < 3) { lessOld++; if (lessOld <= 8) console.log("LESS-OLD", d, o, JSON.stringify(text)); }
	else if (d > o) more++;
}
console.log(`texts ${count}: ${dir} finds less than ${main} in ${lessMain}, less than ${old} in ${lessOld}, more than ${old} in ${more}`);
