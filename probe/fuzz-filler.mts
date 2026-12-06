// fuzz-filler.mts DIR N: handed() of the tree against cloud-script-words-old.ts beside it, over random heredoc bodies.
const dir = process.argv[2];
const n = Number(process.argv[3] ?? 200000);
const now = await import(`./${dir}/lib/core/internal/guardian/cloud-script-words.ts`);
const old = await import(`./${dir}/lib/core/internal/guardian/cloud-script-words-old.ts`);
let seed = 12345;
const rnd = (k: number) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % k); };
const BITS = ["\t", "\t", "E", "O", "F", "EOF", "\\", "\\", "\n", "\n", "\n", "x", " ", "'$1'", "\"$1\"", "$1", "E\\\nOF", "\tEOF\n", "EO\\\n\tF\n", "\\\\"];
const OPENS = ["cat <<EOF", "cat <<-EOF", "cat <<'EOF'", "cat <<-'EOF'", "cat <<-E\\OF", "cat <<EOF <<-EOF", "cat <<-EOF <<XY"];
let differ = 0, undef = 0;
for (let i = 0; i < n; i++) {
	let body = "";
	for (let j = rnd(14) + 1; j > 0; j--) body += BITS[rnd(BITS.length)];
	const text = `${OPENS[rnd(OPENS.length)]}\n${body}\nEOF\necho '$1' "$1"\nEOF\n"$1"\n`;
	const a = now.handed(text, ["w w"]);
	const b = old.handed(text, ["w w"]);
	if (a === undefined) undef++;
	if (a !== b) { if (differ++ < 5) console.log("DIFFERS", JSON.stringify(text), "\n now", JSON.stringify(a), "\n old", JSON.stringify(b)); }
}
console.log(dir, "texts", n, "differ", differ, "undefined", undef);
