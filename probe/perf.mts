const dir = process.argv[2];
const { shellReadings } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const D = "gcloud projects delete acme-prod";
const cases: Record<string, string> = {
  "funsub nested 2000, plain": `echo ${"${ ".repeat(2000)}${D}${"; }".repeat(2000)}`,
  "funsub nested 2000, dq": `echo "${"${ ".repeat(2000)}${D}${"; }".repeat(2000)}"`,
  "funsub nested 2000, body": `cat <<EOF\n${"${ ".repeat(2000)}${D}${"; }".repeat(2000)}\nEOF`,
  "funsub 50000 in a row, dq": `echo "${"${ :; }".repeat(50000)}"`,
  "funsub+sub alternate 400, dq": `echo "${"${ echo $(".repeat(400)}${D}${"); }".repeat(400)}"`,
  "comment brackets 20000 lines, dq": `echo "${"$(a # x)\n".repeat(20000)}"`,
  "comment brackets 20000 lines, body": `cat <<EOF\n${"$(a # x)\n".repeat(20000)}EOF`,
  "case words 100000, dq": `echo "$(${"case ".repeat(100000)})"`,
  "case words 100000 on lines, body": `cat <<EOF\n$(${"case x\n".repeat(100000)})\nEOF`,
  "joined lines 100000, body": `cat <<EOF\n${"x\\\n".repeat(100000)}EOF`,
  "heredocs 20000 on a line": `${"x<<A;".repeat(20000)}\n$(a)\nA\n`,
  "heredocs 5000 with bodies": `${"x<<A;".repeat(5000)}\n${"$(a)\nA\n".repeat(5000)}`,
  "open funsubs 20000, dq": `echo "${"${ a ".repeat(20000)}"`,
  "open funsubs 20000, plain": `echo ${"${ a ".repeat(20000)}`,
  "word-case subs 20000, dq": `echo "${"$(echo case x in y) ".repeat(20000)}"`,
};
for (const [name, s] of Object.entries(cases)) {
  const t = performance.now(); let n = -1; let err = "";
  try { n = shellReadings(s).flat().length; } catch (e) { err = String(e).slice(0, 60); }
  console.log(`${(performance.now() - t).toFixed(0).padStart(7)} ms  ${String(s.length).padStart(8)} chars  ${String(n).padStart(7)} commands  ${name} ${err}`);
}
