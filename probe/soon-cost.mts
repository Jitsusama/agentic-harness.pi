// soon-cost.mts DIR: what a few scripts cost a budget, and what each reading finds under budgets.
const dir = process.argv[2];
const { shellReadings, withinBudget } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const D = "gcloud projects delete acme-prod";
const cmds = (s: string, b?: { left: number }) => withinBudget(() => shellReadings(s, b).map((r: any) => [r.all, r.own].map((l: any) => l.map((c: any) => c.words.map((w: any) => w.text).join(" ")).filter((t: string) => t.includes("gcloud")).length).join("/")).join(" "));
const cost = (s: string) => { const b = { left: 1e9 }; shellReadings(s, b); return 1e9 - b.left; };
const S: Record<string, string> = {
	plain: String.raw`echo $'it\'s'; ${D}`,
	long: `${D}; echo "$(echo a # (\n)"; bash -c '${"echo hi; ".repeat(40)}'`,
	below: `cat <<$(x)\nbody\n$(x)\n${"echo one two\n".repeat(40)}echo $'it\\'s'; ${D}\n`,
	tick: "echo `echo a`; echo $'it\\'s'; " + D,
};
for (const [k, s] of Object.entries(S)) {
	const c = cost(s);
	console.log(k, "len", s.length, "cost", c, "| unbudgeted:", cmds(s));
	let last = "";
	for (let b = 0; b <= c + 40; b += 1) { const now = String(cmds(s, { left: b })); if (now !== last) { console.log("   from budget", b, ":", now); last = now; } }
}
