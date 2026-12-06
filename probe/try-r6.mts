const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const L = "https://logging.googleapis.com/v2/entries:write";
for (const r of [["curl", "--json", '{"logName":"projects/prod-', "--json", 'project/logs/x"}', L], ["curl", "-d", '{"p":"prod-', "--json", 'project"}', L], ["sh", "-c", `curl --json '{"p":"prod-' --json 'project"}' ${L}`], ["curl", "--json", '{"p":"prod-project"}', L], ["curl", "--json", '{"p":"dev-', "--json", 'x"}', L]]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,100), "=>", u?.why?.slice(0, 90) ?? u); }
