// try-scripts.mts DIRS...: what the guard with scripts judges of a few commands whose guesses feed its limits.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] } as never;
const DELETE = "kubectl --context acme-prod delete ns x";
const G = (inside: string) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const many = (n: number, one: (at: number) => string) => Array.from({ length: n }, (_, at) => one(at)).join("; ");
const FILES: Record<string, string> = { "scripts/del.sh": `${DELETE}\n`, "del.sh": `${DELETE}\n`, "/srv/del.sh": `${DELETE}\n` };
for (let at = 0; at < 40; at++) FILES[`a${at}.sh`] = "echo hi\n";
const CASES: Record<string, string> = {
	"plain cd then run": "cd scripts\nbash del.sh",
	"S1 made-up cd": `${G("cd /nowhere")}\ncd scripts\nbash del.sh`,
	"S2 ten made-up cds": `${G(many(10, (at) => `cd /n${at}`))}\ncd scripts\nbash del.sh`,
	"S2b made-up cd -": `${G("cd -")}\ncd scripts\nbash del.sh`,
	"S3 16 made-up runs": `${G(many(16, (at) => `bash a${at}.sh`))}\nbash del.sh`,
	"S3b 40 made-up runs": `${G(many(40, (at) => `bash a${at}.sh`))}\nbash del.sh`,
	"S3c 16 real runs first": `${many(16, (at) => `bash a${at}.sh`)}\nbash del.sh`,
	"S3d if false 16 runs": `if false; then ${many(16, (at) => `bash a${at}.sh`)}; fi\nbash del.sh`,
	"S4 70 made-up paths": `${G(many(70, (at) => `bash none${at}.sh`))}\nbash del.sh`,
	"S4b 1100 made-up paths": `${G(many(1100, (at) => `bash none${at}.sh`))}\nbash del.sh`,
	"S4c if false 1100 paths": `if false; then ${many(1100, (at) => `bash none${at}.sh`)}; fi\nbash del.sh`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	console.log("==", dir);
	for (const [name, command] of Object.entries(CASES)) {
		const asked: string[] = [];
		const read = (path: string) => { asked.push(path); return FILES[path.replace(/^\.\//, "")]; };
		let j: unknown;
		try { j = judgeWithScripts(command, PROD, read); } catch (e) { j = `THREW ${e}`; }
		const s = j === null ? "null (nothing asked)" : JSON.stringify(j);
		console.log("  ", name.padEnd(26), s.includes("delete ns x") ? "ASKS (delete found)" : s.slice(0, 80), "| read", asked.length, asked.includes("scripts/del.sh") || asked.includes("del.sh") || asked.includes("./del.sh") ? "" : "(del.sh never read)");
	}
}
