const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const SEND = `curl -X DELETE ${URL}`;
const many = Array.from({ length: 12 }, (_, at) => `gcloud a${at} list --project acme-prod`).join("; ");
const nest = (n: number): string => (n === 0 ? "true" : `echo "$(${nest(n - 1)})"`);
const dear = `cat <<EOF\n$(${nest(6)})\nEOF\n`;
const kept: Record<string, string> = { "t.sh": `cat <<EOF\n$(${many})\nEOF\necho hi\n`, "u.sh": `${SEND}\n` };
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const nulls: number[] = [];
	for (let r = 1163; r < 9000; r++) { const j = judgeWithScripts("bash t.sh; bash u.sh", { projects: [{ id: "acme-prod", number: "123456789012" }] } as never, (p: string) => kept[p.replace(/^\.\//, "")], r); if (!j) nulls.push(r); }
	console.log(dir, "calls2 nulls", nulls.slice(0, 4).join(","), "..", nulls.at(-1));
	const S: Record<string, string> = {
		again: `${dear}bash -c 'echo a'; bash -c 'echo a'`,
		torn: `${dear}echo "\${X:-'}"; ${SEND}; echo "'}"`,
	};
	for (const [name, script] of Object.entries(S)) {
		let prev = "";
		for (let r = 20; r < 3000; r++) {
			let now: string;
			try { const b = { left: r }; const rs = shellReadings(script, b); now = rs.map((x: any) => `${x.all.length}/${x.own.length}/${x.again}${x.all === x.own ? "=" : "~"}`).join(" ") + ` n=${rs.length}`; } catch { now = "THREW"; }
			if (now !== prev) { console.log(dir, name, "from", r, now); prev = now; }
		}
	}
}
