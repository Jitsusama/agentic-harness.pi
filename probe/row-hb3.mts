// row-hb3.mts DIR...: sixteen runs only a reading beside finds (not below a name), then a file main's guess runs.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const D = "$";
const fill: Record<string, string> = { "del.sh": `${DELETE}\n`, "mid.sh": "bash del.sh\n" };
for (let i = 0; i < 40; i++) fill[`a${i}.sh`] = "echo hi\n";
const runs = (n: number) => Array.from({ length: n }, (_, at) => `bash a${at}.sh`).join("; ");
const rows: Record<string, string> = {
	bracedCase: `x=}; echo "${D}{ (case ${D}x in a) echo };; esac; ${runs(16)}); }"\ncat <<E\n${D}(bash del.sh)\nE\n`,
	bracedCaseOwn: `x=}; echo "${D}{ (case ${D}x in a) echo };; esac; ${runs(16)}); }"\nbash del.sh\n`,
	sooner: `echo "${D}(echo a # (\n)"; ${runs(16)}\ncat <<E\n${D}(bash del.sh)\nE\n`,
	soonerOwn: `echo "${D}(echo a # (\n)"; ${runs(16)}\nbash del.sh\n`,
};
if (process.env.EMIT) { const { writeFileSync } = await import("node:fs"); writeFileSync(process.env.EMIT, JSON.stringify(rows)); }
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const [name, command] of Object.entries(rows)) {
		const read = (path: string) => fill[path.replace(/^\.\/(?!~)/, "")];
		const f = judgeWithScripts(command, PROD as never, read) as { grave: string[]; unread: string[] } | null;
		out.push(`${name}:${f === null ? "null" : "grave"}`);
	}
	console.log(dir.padEnd(7), out.join(" "));
}
