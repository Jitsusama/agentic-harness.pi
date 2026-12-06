// try-folder.mts DIRS...: the text's own `cd real` hidden from main, with guessed cds before it.
const DELETE = "gcloud projects delete acme-prod";
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const bracket = (inside: string) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const files = (kept: Record<string, string>) => (path: string) => kept[path.replace(/^\.\//, "")];
for (const dir of process.argv.slice(2)) {
	const scripts = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const steps = await import(`${dir}/lib/core/internal/guardian/cloud-script-steps.ts`);
	for (const count of [0, 1, 6, 7, 8, 9, 12]) {
		const cds = Array.from({ length: count }, (_, at) => `cd g${at}`).join("; ") || ":";
		for (const [name, script] of [
			["hidden from main", `${bracket(cds)}\necho \${X:-"}"}; cd real; bash del.sh`],
			["plain", `${bracket(cds)}\ncd real; bash del.sh`],
		] as const) {
			const asked: string[] = [];
			const read = (path: string) => { asked.push(path); return files({ "real/del.sh": DELETE })(path); };
			const found = scripts.judgeWithScripts(script, { projects: PROJECTS }, read);
			const main = steps.stepsAsMain ? JSON.stringify(steps.stepsAsMain(script)).slice(0, 90) : "";
			console.log(dir.split("/").pop(), count, name, "|", found?.writes?.includes(DELETE) ? "FOUND" : "missed", "| asked", asked.length, asked.includes("real/del.sh") ? "real/del.sh asked" : "", count === 9 ? asked.join(",").slice(0, 200) : "", count === 0 ? main : "");
		}
	}
}
