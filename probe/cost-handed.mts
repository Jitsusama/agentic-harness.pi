const { handed } = await import("./h3w/lib/core/internal/guardian/cloud-script-words.ts");
const shapes: Record<string, string> = {
	"x=$1 x60": `${"x=$1 ".repeat(60)}\n`.repeat(1700),
	": $1": ": $1\n".repeat(20_000),
	"x=$1;": `${"x=$1;".repeat(60)}\n`.repeat(1700),
	"x=${1}": `${"x=${1} ".repeat(50)}\n`.repeat(1700),
	"x=$1 line": `${"a".repeat(380)} x=$1\n`.repeat(2900),
	"echo x=$1": `${"echo x=$1 ".repeat(36)}\n`.repeat(1700),
};
for (const [name, text] of Object.entries(shapes)) for (const word of ["x", "w".repeat(1000)]) {
	const budget = { left: 1e9 };
	let made: string | undefined; let threw = "";
	try { made = handed(text, [word], budget); } catch (e) { threw = String(e).slice(0, 40); }
	console.log(name.padEnd(12), `word ${word.length}`.padEnd(10), "text", text.length, "cost", 1e9 - budget.left, "made", made?.length, threw);
}
