const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const C = "https://compute.googleapis.com/compute/v1";
const P = `${C}/projects/prod-project/zones/z/instances/i`;
const R = `${P}:getIamPolicy`;
const rows: string[][] = [
  ["curl", "-X", "DELETE", `${C}/projects/prod-{project}/zones/z/instances/i`],
  ["curl", "-X", "DELETE", `${C}/projects/prod-[p-p]roject/zones/z/instances/i`],
  ["curl", "-X", "DELETE", `${C}/projects/{prod}-project/zones/z/instances/i`],
  ["curl", "-g", "-X", "DELETE", `${C}/projects/prod-{project}/zones/z/instances/i`],
  ["curl", "-G", "-X", "DELETE", "-d", "projectId=prod-", "--json", "project", "https://storagetransfer.googleapis.com/v1/transferJobs/123"],
  ["curl", "-G", "-X", "DELETE", "-d", "projectId=123456", "--json", "789012", "https://storagetransfer.googleapis.com/v1/transferJobs/123"],
  ["curl", "-X", "POST", "-4XDELETE", R],
  ["curl", "-X", "POST", "-X", "DELETE", "--output-dir", "-XGET", R],
  ["curl", "-X", "POST", "-4XPUT", "-T", "./f", "https://storage.googleapis.com/prod-project/x:getIamPolicy"],
  ["curl", "-T", "./f", "https://storage.googleapis.com/prod-project/x:getIamPolicy"],
  ["curl", "-X", "PUT", "-d", "{}", R],
  ["wget", "--no-netrc", "--max-redirect=0", "--user-agent", "--method=GET", "--method=POST", "--method=DELETE", R],
  ["curl", "-X", "POST", "-H", "Content-Type: application/json", "-d", '{"logName":"projects/prod\\u002dproject/logs/x"}', "https://logging.googleapis.com/v2/entries:write"],
  ["http", "OPTIONS", P, "--ignore-netrc"],
  ["curl", "-X", "OPTIONS", P],
  ["curl", "-X", "GET", "-d", "{}", P],
  ["curl", "-X", "GET", "-d", "$httpMethod=DELETE", P],
  ["http", "GET", P, "a=b", "--ignore-netrc"],
  ["http", "POST", R, "--ignore-netrc"],
  ["curl", "-d", "{}", R],
  ["curl", "-X", "GET", "-d", "{}", R],
  ["curl", "-G", "-d", "filter=x", P],
  ["curl", "-X", "POST", "https://us-central1-prod-project.cloudfunctions.net/wipe"],
];
for (const r of rows) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,150), "=>", u?.why?.slice(0, 120) ?? u); }
