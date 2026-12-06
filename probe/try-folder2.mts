// try-folder2.mts DIRS...: the text's own cds, hidden from main, after one guessed cd.
const DELETE = "gcloud projects delete acme-prod";
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const bracket = (inside: string) => `: "$(echo case x in y) ; ${inside}; esac)"`;
for (const dir of process.argv.slice(2)) {
	const scripts = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const steps = await import(`${dir}/lib/core/internal/guardian/cloud-script-steps.ts`);
	for (const count of [1, 5, 6, 7, 8]) {
		const names = Array.from({ length: count }, (_, at) => `d${at}`);
		const own = names.map((name) => `cd ${name}`).join("; ");
		for (const [name, script] of [
			["a guessed cd, own hidden from main", `${bracket("cd g")}\necho \${X:-"}"}; ${own}; bash del.sh`],
			["a guessed cd, own plain", `${bracket("cd g")}\n${own}; bash del.sh`],
			["no guess, own hidden from main", `echo \${X:-"}"}; ${own}; bash del.sh`],
		] as const) {
			const asked: string[] = [];
			const at = `${names.join("/")}/del.sh`;
			const read = (path: string) => { asked.push(path); return path.replace(/^\.\//, "") === at ? DELETE : undefined; };
			const found = scripts.judgeWithScripts(script, { projects: PROJECTS }, read);
			const readings = steps.stepsOf(script).length;
			console.log(dir.split("/").pop(), count, name, "|", found?.writes?.includes(DELETE) ? "FOUND" : "missed", "| readings", readings, "| asked", asked.length, asked.indexOf(at));
		}
	}
}
