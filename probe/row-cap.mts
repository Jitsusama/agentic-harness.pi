const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const lines = `echo "${D}(echo case x)"\n`.repeat(200);
const rows: Record<string, string> = {
	main: `${lines}echo "${D}(echo a # )\ngcloud projects delete acme-prod\n)"\n`,
	soon: `${lines}echo "${D}(echo a # '\n)"; gcloud projects delete acme-prod; echo "' )"\n`,
	soonAlone: `echo "${D}(echo a # '\n)"; gcloud projects delete acme-prod; echo "' )"\n`,
	braces: `${`echo "${D}{ (echo case x); } it's"\n`.repeat(200)}x=}; echo "${D}{ (case ${D}x in a) echo };; esac; gcloud projects delete acme-prod); }"\n`,
	bracesAlone: `x=}; echo "${D}{ (case ${D}x in a) echo };; esac; gcloud projects delete acme-prod); }"\n`,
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
