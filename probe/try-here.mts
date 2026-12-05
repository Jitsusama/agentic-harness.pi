const dir = process.argv[2];
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const { shellCommands } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const D = "gcloud projects delete acme-prod";
const rows: [string, string][] = [
  ["cat $()", `cat <<EOF\n$(${D})\nEOF`],
  ["cat backticks", `cat <<EOF\n\`${D}\`\nEOF`],
  ["cat default", `cat <<EOF\n\${X:-$(${D})}\nEOF`],
  ["cat quoted name", `cat <<'EOF'\n$(${D})\nEOF`],
  ["cat backslashed name", `cat <<\\EOF\n$(${D})\nEOF`],
  ["cat kept $", `cat <<EOF\n\\$(${D})\nEOF`],
  ["cat <<- tabs", `cat <<-EOF\n\t$(${D})\n\tEOF`],
  ["cat in single quotes in body", `cat <<EOF\necho '$(${D})'\nEOF`],
  ["bash single quotes in body", `bash <<EOF\necho '$(${D})'\nEOF`],
  ["bash $() in body", `bash <<EOF\necho $(${D})\nEOF`],
  ["bash comment in body", `bash <<EOF\n# $(${D})\nEOF`],
  ["cat comment in body", `cat <<EOF\n# $(${D})\nEOF`],
  ["piped to sh single quotes", `cat <<EOF | sh\necho '$(${D})'\nEOF`],
  ["tee > file", `tee /tmp/x <<EOF\n$(${D})\nEOF`],
  ["cat two heredocs", `cat <<A <<B\nx\nA\n$(${D})\nB`],
  ["cat after body", `cat <<EOF\nx\nEOF\n${D}`],
  ["cat arithmetic", `cat <<EOF\n$((1+2))\nEOF`],
  ["cat read", `cat <<EOF\n$(gcloud projects describe acme-prod)\nEOF`],
  ["cat nested", `cat <<EOF\n$(echo $(${D}))\nEOF`],
  ["cat backslash newline", `cat <<EOF\n$(gcloud projects \\\ndelete acme-prod)\nEOF`],
  ["cat double-backslash $", `cat <<EOF\n\\\\$(${D})\nEOF`],
];
for (const [name, script] of rows) {
  let j: any; try { j = judgeProductionCloud(script, judged); } catch (e) { j = "THREW " + e; }
  console.log((j === null ? "null   " : "FOUND  ") + name.padEnd(34), JSON.stringify(shellCommands(script).map((c: any) => c.words.map((w: any) => w.text).join(" "))).slice(0, 150));
}
