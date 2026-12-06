// row-hb.mts DIR...: HBZALA's two findings at 5b1e6e58: (A) a guess below an unsure name takes the sixteen file places; (B) the cost of a word case in a bracket in braces.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const DELETE = "gcloud projects delete acme-prod";
const fill: Record<string, string> = { "del.sh": `${DELETE}\n` };
for (let i = 0; i < 40; i++) fill[`a${i}.sh`] = "echo hi\n";
const D = "$";
const runs = (n: number, sep: string) => Array.from({ length: n }, (_, at) => `bash a${at}.sh`).join(sep);
const names = { tick: "`a`", brace: `${D}{x}`, sum: `${D}[1]`, plain: "E" };
const bodies: Record<string, string> = { sub: `${D}(bash del.sh)`, tick: "`bash del.sh`", dot: `${D}(. ./del.sh)`, brace: `${D}{ bash del.sh; }`, arith: `${D}(( ${D}(bash del.sh) ))`, glued: `x${D}(bash del.sh)y` };
const rows: Record<string, string> = {};
for (const [nk, name] of Object.entries(names)) for (const n of [15, 16, 17]) for (const [sk, sep] of [["semi", "; "], ["line", "\n"]] as const) for (const [bk, body] of Object.entries(bodies)) for (const where of ["after", "same"]) {
	const lines = where === "after" ? `${runs(n, sep)}\n${body}` : `${runs(n, sep)}; ${body}`;
	rows[`${nk}.${n}.${sk}.${bk}.${where}`] = `cat <<${name}\n${lines}\n${name}\n`;
}
// A body larger than is read line by line, the writer's run after it.
rows["big.sub"] = `cat <<${D}[1]\n${"echo one two\n".repeat(30_000)}${D}(bash del.sh)\n${D}[1]\n`;
rows["big.direct"] = `cat <<${D}[1]\n${"echo one two\n".repeat(30_000)}${D}(${DELETE})\n${D}[1]\n`;
rows["huge.direct"] = `cat <<${D}[1]\n${"x \\\n".repeat(90_000)}${D}(${DELETE})\n${D}[1]\n`;
if (process.env.EMIT) {
	const { writeFileSync } = await import("node:fs");
	writeFileSync(process.env.EMIT, JSON.stringify({ rows, fill }));
}
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	let nul = 0;
	const out: string[] = [];
	for (const [name, command] of Object.entries(rows)) {
		if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue;
		const read = (path: string) => fill[path.replace(/^\.\/(?!~)/, "")];
		const f = judgeWithScripts(command, PROD as never, read) as { grave: string[]; unread: string[] } | null;
		if (f === null) { nul += 1; out.push(name); }
	}
	console.log(dir.padEnd(7), "null", nul, out.filter((n) => !n.startsWith("plain")).slice(0, 12).join(" "), "| plain null", out.filter((n) => n.startsWith("plain")).length, "| big", out.filter((n) => /^(big|huge)/.test(n)).join(" "));
	if (process.env.COST) for (const n of [100, 400, 1000]) {
		const script = `${`echo "${D}{ (echo case x); } it's"\n`.repeat(n)}${DELETE}\n`;
		const t = performance.now();
		const f = judgeWithScripts(script, PROD as never, () => undefined);
		console.log(dir.padEnd(7), "cost", n, Math.round(performance.now() - t), "ms", f === null ? "null" : "grave");
	}
}
