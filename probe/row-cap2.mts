const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const soon = `echo "${D}(echo a # '\n)"; gcloud projects delete acme-prod; echo "' )"\n`;
const rows: Record<string, string> = {
	alone: soon,
	one: `echo "${D}(echo case x)"\n${soon}`,
	two: `echo "${D}(echo case x)"\n`.repeat(2) + soon,
	plain: `echo "${D}(echo x)"\n${soon}`,
	after: `${soon}echo "${D}(echo case x)"\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const [name, command] of Object.entries(rows)) {
		const f = judgeWithScripts(command, PROD as never, () => undefined);
		out.push(`${name}:${f === null ? "null" : "grave"}`);
	}
	console.log(dir.padEnd(7), out.join(" "));
}
