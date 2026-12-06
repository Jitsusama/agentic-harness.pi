// row-hb6.mts DIR...: the order files are read in, a file's lines below a name running sixteen before another's guess.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const runs = (n: number, p = "a") => Array.from({ length: n }, (_, at) => `bash ${p}${at}.sh`).join("; ");
const G = (r: string) => `: "${D}(echo case x in y) ; ${r}; esac)"\n`;
const fill: Record<string, string> = { "del.sh": process.env.HI ? "echo hi\n" : "gcloud projects delete acme-prod\n", "f1.sh": `cat <<${D}[1]\n${runs(16)}\n`, "g2.sh": G("bash del.sh"), "g3.sh": G(runs(16, "b")), "f4.sh": `cat <<${D}[1]\n${runs(15)}\n`, "gb.sh": G(`bash ${D}'del.sh'`), "gc.sh": `cat <<EOF\n${D}(echo ${D}'a'; echo hi)\nEOF\nbash "del\\.sh"\n`, "del\\.sh": "gcloud projects delete acme-prod\n", "gd.sh": `echo ${D}'a'\n` + G(`bash ${D}'del.sh'`) };
for (let i = 0; i < 40; i++) { fill[`a${i}.sh`] = "echo hi\n"; fill[`b${i}.sh`] = "echo hi\n"; }
const rows: Record<string, string> = { ownb: `cat <<\`a\`\n${runs(16)}\n\`a\`\nbash "del\\.sh"\n`, ownb0: `bash "del\\.sh"\n`, ownb1: `cat <<\`a\`\necho hi\n\`a\`\nbash "del\\.sh"\n`, gb: "bash f1.sh; bash gb.sh\n", gbAlone: "bash gb.sh\n", gc: "bash f1.sh; bash gc.sh\n", gcAlone: "bash gc.sh\n", gd: "bash f1.sh; bash gd.sh\n", gdAlone: "bash gd.sh\n", guess: "bash f1.sh; bash g2.sh\n", two: "bash g3.sh; bash g2.sh\n", typed: `cat <<${D}[1]\n${runs(16)}\n${D}[1]\n${G("bash del.sh")}`, typed2: `${G("bash del.sh")}cat <<${D}[1]\n${runs(16)}\n`, fifteen: "bash f4.sh; bash g2.sh\n" };
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of Object.entries(rows)) {
		const read: string[] = [];
		const f = judgeWithScripts(command, PROD as never, (path: string) => { const p = path.replace(/^\.\//, ""); if (fill[p] !== undefined && !/^[ab]\d/.test(p)) read.push(p.replace(".sh", "")); return fill[p]; });
		console.log(dir.padEnd(7), name.padEnd(8), f === null ? "null" : JSON.stringify({ g: f.grave?.length, u: f.unread }), read.join(" ").replace(/(a\d+ ){3,}/g, "a.. ").replace(/(b\d+ ){3,}/g, "b.. "));
	}
}
