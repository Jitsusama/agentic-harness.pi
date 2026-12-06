// more-sure.mts DIR: searches small texts for one whose whole, held as main held it, says `more` and is no guess.
const [dir] = process.argv.slice(2);
const { shellCommands } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const { UNREAD } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell-beside.ts`);
const P = ["${ (echo case x); }", "${ echo case x; }", "${ (case x in", "${ ( # ", "$(echo case x", "$( # (", "$(", ")", "; }", "$'a\\')'", "'", '"', " # ", "\n", "echo a", "; ", " in y)", "esac", "(", "it's", ": ", "${x", "}"];
let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const seen = new Set<string>();
let more = 0;
for (let i = 0; i < 400000 && seen.size < 8; i++) {
	const text = Array.from({ length: 2 + rnd(9) }, () => P[rnd(P.length)]).join("");
	const reading = { ...UNREAD, less: true };
	let found;
	try { found = shellCommands(text, 0, undefined, reading); } catch { continue; }
	if (found !== undefined && reading.more) more++;
	if (found !== undefined && reading.more && !reading.guessed && !seen.has(text)) { seen.add(text); console.log(JSON.stringify(text)); }
}
console.log("found", seen.size, "more", more);
