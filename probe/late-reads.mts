// late-reads.mts DIR...: which files each DIR reads, in order, for a few commands.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const SOON = 'echo "$(echo a # (\n)"';
const FILES: Record<string, string> = { "x.sh": "echo hi\n", "y.sh": "echo hi\n", "del.sh": "gcloud projects delete acme-prod\n", "hands.sh": `${SOON}; bash x.sh\n` };
const CASES: [string, string][] = [
	["plain", "bash x.sh\n"],
	["soon-before", `bash x.sh; ${SOON}\n`],
	["soon-then-set", `bash x.sh; ${SOON}; K=2\n`],
	["soon-then-run", `${SOON}; bash x.sh\n`],
	["soon-then-same", `bash x.sh; ${SOON}; bash x.sh\n`],
	["soon-then-other", `bash x.sh; ${SOON}; bash y.sh\n`],
	["soon-cd", `bash x.sh; ${SOON}; cd sub\n`],
	["file-soon", "bash hands.sh\n"],
	["dq", `bash x.sh; echo $'a'\n`],
	["dq-run", `echo $'a'; bash $'x.sh'\n`],
	["below", "cat <<$(x)\nbody\n$(x)\nbash x.sh\n"],
	["below-none", "bash x.sh; cat <<$(x)\nbody\n$(x)\necho hi\n"],
];
for (const d of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const [name, command] of CASES) {
		const read: string[] = [];
		judgeWithScripts(command, PROD, (path: string) => { read.push(path); return FILES[path]; });
		console.log(d.padEnd(6), name.padEnd(18), read.join(" "));
	}
}
