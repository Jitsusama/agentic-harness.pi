const dir = process.argv[2];
const { shellCommands, shellReadings } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const units: Record<string, string> = {
	"comment bracket per word": `"$(# )" #"\n`,
	"case per word": `"$(case x in x)"" #"\n`,
	"unclosed brace per word": `"\${ x" #"\n`,
	"joined per line": "$\\\n(x\n",
	"joined per word": `"$\\\n(x" #"\n`,
	"braces holding a case": `"\${ "$(case x in x)"; }" `,
	"two kinds": `"$(# )" "\${ x" #"\n`,
	"three kinds": `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n`,
	"joined brace joined": "$\\\n{ $\\\n(x; }\n",
	"braces in a body": "${ \"$(case x in x)\"; }\n",
	"groups": "{ ",
};
for (const [name, unit] of Object.entries(units)) {
	const out: string[] = [];
	for (const n of [150, 300, 3000]) {
		let script = unit.repeat(n);
		if (name === "braces in a body") script = `cat <<EOF\n${script}EOF\n`;
		if (name === "groups") script = `echo "\${ ${script}`;
		const budget = { left: 1e12 };
		const t = performance.now();
		shellCommands(script, 0, budget);
		out.push(`${((1e12 - budget.left) / script.length).toFixed(1)}x ${Math.round(performance.now() - t)}ms`);
	}
	console.log(name.padEnd(28), out.join("  "));
}
