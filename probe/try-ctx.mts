const dir = process.argv[2];
const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
const { shellCommands } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
const judged = { projects: [{ id: "acme-prod", number: "123456789012" }] } as never;
const rows = [
  'K="kubectl --context acme-prod"\nbash <<EOF\nK=echo\n# $($K delete ns x)\nEOF',
  'K="kubectl --context acme-prod"\ncat <<EOF; K=echo\n$($K delete ns x)\nEOF',
  'echo a; cat <<EOF; echo b\n$(gcloud projects delete acme-prod)\nEOF',
  "bash <<EOF\nhttp https://api.example/acme-prod/x\n# $(echo '{}' | http https://api.example/acme-prod/x)\nEOF",
  'gcloud projects delete acme-prod\ncat <<EOF\n$(gcloud projects delete acme-prod)\nEOF',
];
for (const s of rows) { const j = judgeProductionCloud(s, judged); console.log(JSON.stringify(j && { writes: j.writes, grave: j.grave }), "|", JSON.stringify(shellCommands(s).map((c: any) => (c.piped ? "|" : "") + c.words.map((w: any) => w.text).join(" ")))); }
