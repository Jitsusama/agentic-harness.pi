const dir = process.argv[2];
const { shellCommands } = await import(`${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const { judgeProductionCloud } = await import(`${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
for (const s of ["cat <<EOF\n`echo a`\nEOF\ngcloud projects delete acme-prod", "cat <<EOF\nx\nEOF\ngcloud projects delete acme-prod", "cat <<EOF\n$(echo a)\nEOF\ngcloud projects delete acme-prod"]) {
  console.log(JSON.stringify(shellCommands(s).map((c: any) => c.words.map((w: any) => w.text).join(" "))), JSON.stringify(judgeProductionCloud(s, judged)));
}
