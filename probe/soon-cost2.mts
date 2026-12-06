const dir = process.argv[2];
const { shellReadings, withinBudget } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const D = "gcloud projects delete acme-prod";
const cmds = (s: string, b?: { left: number }) => withinBudget(() => shellReadings(s, b).map((r: any) => `${r.all.length}/${r.own.length}${r.all.some((c: any) => c.words.map((w: any) => w.text).join(" ") === D) ? "D" : ""}`).join(" "));
const cost = (s: string) => { const b = { left: 1e9 }; shellReadings(s, b); return 1e9 - b.left; };
const nest = (deep: number): string => deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;
const S: Record<string, string> = {
	plain: String.raw`echo $'it\'s'; ${D}`,
	plainD: String.raw`${D}; echo $'it\'s'; ${D}`,
	tick: "`echo \\$b`\n" + String.raw`echo $'it\'s'; ${D}`,
	dear: `cat <<EOF\n$(${nest(6)})\nEOF\n` + String.raw`echo $'it\'s'; ${D}`,
	long: String.raw`${D}; echo $'\''; bash -c '${"echo hi; ".repeat(40)}'`,
};
for (const [k, s] of Object.entries(S)) {
	const c = cost(s);
	console.log(k, "len", s.length, "cost", c, "| unbudgeted:", cmds(s));
	let last = "";
	for (let b = 0; b <= 3 * c + 40; b += 1) { const now = String(cmds(s, { left: b })); if (now !== last) { console.log("   from budget", b, ":", now); last = now; } }
}
