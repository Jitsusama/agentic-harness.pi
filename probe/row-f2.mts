const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "gcloud projects delete acme-prod";
const files: Record<string, string> = { "del\\.sh": `${D}\n` };
for (let i = 0; i < 40; i++) files[`a${i}.sh`] = "echo hi\n";
const many = (n: number) => Array.from({ length: n }, (_, i) => `bash a${i}.sh`).join("; ");
const rows: Record<string, string> = {
	q16: `cat <<EOF\n$(echo $'a'; ${many(16)})\nEOF\nbash "del\\.sh"\n`,
	q0: `cat <<EOF\n$(echo $'a')\nEOF\nbash "del\\.sh"\n`,
	plain: `bash "del\\.sh"\n`,
	own: `echo $'a'; bash "del\\.sh"\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, script] of Object.entries(rows)) {
		const f = judgeWithScripts(script, PROD, (p: string) => files[p.replace(/^\.\/(?!~)/, "")]);
		console.log(dir.padEnd(7), name.padEnd(6), f ? JSON.stringify({ g: f.grave, u: f.unread }).slice(0, 140) : "null");
	}
}
