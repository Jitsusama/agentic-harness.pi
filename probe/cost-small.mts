// cost-small.mts DIR...: HBZALA's smaller shape: sixteen files, each an unsure name and 100 lines of `echo $(echo N) "${ (echo case x); }"`.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const LINES = Number(process.env.LINES ?? 100);
const files: Record<string, string> = {};
for (let f = 0; f < 16; f++)
	files[`s${f}.sh`] = `cat <<${D}(x)\n${Array.from({ length: LINES }, (_, n) => `echo ${D}(echo ${n}) "${D}{ (echo case x); }"`).join("\n")}\n`;
const command = `${Array.from({ length: 16 }, (_, f) => `bash s${f}.sh`).join("; ")}\n`;
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const t0 = performance.now();
	const f = judgeWithScripts(command, PROD as never, (p: string) => files[p]);
	const t1 = performance.now();
	judgeWithScripts(command, PROD as never, (p: string) => files[p]);
	console.log(dir.padEnd(6), Math.round(t1 - t0), "ms, again", Math.round(performance.now() - t1), "ms", f === null ? "null" : JSON.stringify(f.grave));
}
