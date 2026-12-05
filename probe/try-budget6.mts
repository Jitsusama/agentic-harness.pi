const URL = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const SEND = `curl -X DELETE ${URL}`;
const nest = (n: number): string => (n === 0 ? "true" : `echo "$(${nest(n - 1)})"`);
const dear = `cat <<EOF\n$(${nest(6)})\nEOF\n`;
for (const dir of process.argv.slice(2)) {
	const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
	const S: Record<string, string> = {
		torn: `${dear}echo \${X:-"}"}\n${SEND}`,
		second: `${dear}echo "\${X:-'}"; ${SEND}; echo "'}"`,
	};
	for (const [name, script] of Object.entries(S)) {
		let prev = "";
		for (let r = 20; r < 3000; r++) {
			let now: string;
			try { const b = { left: r }; const rs = shellReadings(script, b); now = rs.map((x: any) => `${x.all.length}/${x.own.length}/${x.again}${x.all === x.own ? "=" : "~"}[${x.own.map((c: any) => c.words[0]).join(",")}]`).join(" ") + ` n=${rs.length}`; } catch { now = "THREW"; }
			if (now !== prev) { console.log(dir, name, "from", r, now); prev = now; }
		}
	}
}
