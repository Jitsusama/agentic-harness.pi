// cost-base.mts DIRS...: shapes that cost the base itself dearly.
const dq = (t: string) => t.replace(/[\\"$`]/g, "\\$&");
const nest = (w: (t: string) => string, n: number, pay: string) => { let t = pay; for (let i = 0; i < n; i++) t = w(t); return t; };
const shapes: [string, string][] = [
	["eval|sh x8", nest((t) => `eval "${dq(t)}" | sh`, 8, "x ".repeat(1000))],
	["eval|sh x6", nest((t) => `eval "${dq(t)}" | sh`, 6, "x ".repeat(1000))],
	["bash -c|sh x8", nest((t) => `bash -c "${dq(t)}" | sh`, 8, "x ".repeat(1000))],
	["$(eval) x8", nest((t) => `$(eval "${dq(t)}")`, 8, "x ".repeat(1000))],
	["watch eval x8", nest((t) => `watch eval "${dq(t)}"`, 8, "x ".repeat(1000))],
	["eval|sh x8 cmds", nest((t) => `eval "${dq(t)}" | sh`, 8, "x;".repeat(1000))],
	["eval x8 cmds", nest((t) => `eval "${dq(t)}"`, 8, "x;".repeat(1000))],
];
for (const dir of process.argv.slice(2)) {
	const f = ((m: any) => (t: string, _d: number, b: { left: number }) => m.shellReadings(t, b).flatMap((r: any) => r.all ?? r))(await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`));
	console.log(dir.split("/").pop());
	for (const [name, t] of shapes) {
		const b = { left: 3e9 }; let n = -1; const from = performance.now();
		try { n = f(t, 0, b).length; } catch {}
		console.log("  ", name.padEnd(18), "len", String(t.length).padStart(6), ((3e9 - b.left) / t.length).toFixed(0).padStart(6) + "x", (performance.now() - from).toFixed(0).padStart(6) + " ms", n, "commands");
	}
}
