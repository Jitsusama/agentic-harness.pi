// fuzz-files2.mts COUNT SEED DIR MAIN: as fuzz-files.mts, with brackets around braces that hold a case; commands that run files (runs of sixteen, guesses, lines below unsure names, the delete's file); says each MAIN asks about and DIR lets by, and each DIR takes long over.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [count, seed, dir, main] = process.argv.slice(2);
let s = Number(seed) >>> 0;
const rnd = (k: number) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 4294967296) * k); };
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const D = "$";
const runs = (n: number, p: string) => Array.from({ length: n }, (_, at) => `bash ${p}${at}.sh`).join("; ");
const NAMES = [`${D}[1]`, "`a`", `${D}{x}`, `${D}(x)`, "EOF"];
const seg = (depth: number, files: number): string => {
	const k = rnd(depth > 2 ? 9 : 14);
	if (k < 2) return runs(pick([1, 8, 15, 16, 17]), pick(["a", "b"]));
	if (k === 2) return pick(["bash del.sh", `bash ${D}'del.sh'`, 'bash "del.sh"', "sh ./del.sh", `bash ${D}"del.sh"`]);
	if (k === 3) return `bash f${rnd(files)}.sh`;
	if (k === 4) return pick([`echo ${D}'a'`, `echo "${D}(echo a # (\n)"`, `echo ${D}'it\\'s'`, "echo hi", `echo "${D}{ (echo case x); } it's"`, `echo "${D}(echo ${D}{ echo case x; } ) it's"`, `echo "${D}(echo ${D}{ echo case x; } )"`, `: ${D}(echo ${D}{ echo case x; } )`]);
	if (k === 5) return `: ${D}(${pick(["bash del.sh", `bash f${rnd(files)}.sh`, "echo hi"])})`;
	if (k < 9) return pick(["echo a", "true", `K=${rnd(3)}`]);
	if (k < 11) return `: "${D}(echo case x in y) ; ${segs(depth + 1, files, "; ")}; esac)"`;
	const name = pick(NAMES);
	const body = Array.from({ length: 1 + rnd(3) }, () => pick([segs(depth + 1, files, "; "), `${D}(bash del.sh)`, `${D}(bash f${rnd(files)}.sh)`, "body"])).join("\n");
	return `${pick(["cat", "bash", "cat"])} <<${name}\n${body}${rnd(2) ? `\n${name}` : ""}`;
};
const segs = (depth: number, files: number, by: string): string => Array.from({ length: 1 + rnd(3) }, () => seg(depth, files)).join(by);
const [judgeDir, judgeMain] = await Promise.all([dir, main].map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
let lost = 0, slow = 0, asked = 0, both = 0;
for (let i = 0; i < Number(count); i++) {
	const fill: Record<string, string> = { "del.sh": "gcloud projects delete acme-prod\n" };
	for (let f = 0; f < 4; f++) fill[`f${f}.sh`] = `${segs(1, 4, "\n")}\n`;
	const command = `${segs(0, 4, pick(["\n", "; "]))}\n`;
	const read = (path: string) => { const p = path.replace(/^\.\//, ""); return fill[p] ?? (/^[ab]\d+\.sh$/.test(p) ? "echo hi\n" : undefined); };
	const t0 = performance.now(); const a = judgeMain(command, PROD as never, read); const t1 = performance.now(); const b = judgeDir(command, PROD as never, read); const t2 = performance.now();
	if (a !== null) asked++;
	if (a !== null && b !== null) both++;
	if (a !== null && b === null) { lost++; console.log("LOST", JSON.stringify({ command, fill })); }
	if (t2 - t1 > 250 && t2 - t1 > 4 * (t1 - t0)) { slow++; console.log("SLOW", Math.round(t2 - t1), "main", Math.round(t1 - t0), JSON.stringify({ command, fill })); }
}
console.log(`commands ${count}, ${main} asks about ${asked}, both ask about ${both}; ${dir} lets by ${lost} that ${main} asks about; ${slow} take over 250 ms and four times ${main}`);
