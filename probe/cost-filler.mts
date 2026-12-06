// cost-filler.mts DIRS...: how long the words' filler takes over a heredoc body of lines a lone backslash ends.
for (const dir of process.argv.slice(2)) {
	const { handed } = await import(`./${dir}/lib/core/internal/guardian/cloud-script-words.ts`);
	for (const [name, line] of [["a\\", "a\\\n"], ["tab a\\ under <<-", "\ta\\\n"], ["plain a", "aa\n"]] as const) {
		for (const lines of [10_000, 20_000, 40_000, 85_000]) {
			const dash = name.includes("<<-") ? "-" : "";
			const text = `cat <<${dash}EOF\n${line.repeat(lines)}EOF\n`;
			const budget = { left: 16_000_000 };
			const from = performance.now();
			const out = handed(text, ["x"], budget);
			const ms = performance.now() - from;
			console.log(dir.padEnd(8), name.padEnd(18), String(lines).padStart(6), "lines", String(text.length).padStart(7), "chars", ms.toFixed(0).padStart(7), "ms", "spent", 16_000_000 - budget.left, out === text ? "same" : "differs");
		}
	}
}
