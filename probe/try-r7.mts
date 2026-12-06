const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const L = "https://logging.googleapis.com/v2/entries:write";
const P = "https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i";
for (const r of [["curl", "--json", '{"p":"prod-', "--json", "@/dev/null", "--json", 'project"}', L], ["curl", "--json", '{"query":"DROP TABLE\\nprod-project.ds.t"}', L], ["http", "POST", L, 'q:="DROP TABLE\\rprod-project.ds.t"', "--ignore-netrc"], ["curl", "-dprod-project", L], ["curl", "-X", "DELETE", "--url", P], ["curl", "--json", '{"q":"a\\nb"}', L], ["curl", "-G", "-d", "p=prod-", "--json", "project", "https://storagetransfer.googleapis.com/v1/transferJobs/1"]]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,100), "=>", u?.why?.slice(0, 90) ?? u); }
