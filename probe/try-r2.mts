const dir = process.argv[2];
const { refusedUnseen } = await import(`../${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const C = "https://compute.googleapis.com/compute/v1";
const rows: string[][] = [
  ["sh","-c",`curl -H X-A:%20%23 -X DELETE ${C}/projects%2Fprod-project/zones/z/instances/i`],
  ["sh","-c",`curl -H X-A:%27 -X DELETE ${C}/projects%2Fprod-project/zones/z/instances/i`],
  ["sh","-c",`curl ${C}/projects%2Fprod-project/zones/z/instances/i -A x%20%23 -X DELETE -H "Authorization: Bearer $SECRET"`],
  ["sh","-c",`curl -X DELETE ${C}/projects%2Fprod-project/zones/z/instances/i -H "Authorization: Bearer $SECRET"`],
  ["curl","-X","DELETE","--output-dir","%2DXGET",`${C}/projects%2Fprod-project/zones/z/instances/i`],
  ["curl","-X","DELETE","--output-dir","-XGET",`${C}/projects/prod-project/zones/z/instances/i`],
  ["curl","-d","{}","--output-dir","-G",`${C}/projects/prod-project:setIamPolicy`],
  ["curl","-d","{}",`${C}/projects/prod-project:setIamPolicy`],
  ["wget","--no-netrc","--max-redirect=0","--user-agent","--method=GET","--method=DELETE",`${C}/projects/prod-project/zones/z/instances/i`],
  ["wget","--no-netrc","--max-redirect=0","--method=DELETE",`${C}/projects/prod-project/zones/z/instances/i`],
  ["gh","api","-X","DELETE","repos/acme/prod%2Dproject"],
  ["gh","api","-X","DELETE","repos/acme%2Fprod-project"],
  ["gh","api","-X","DELETE","repos/acme/prod-project"],
  ["xh","POST",`${C}/projects/dev-x/zones`,"note==pro%64-project","--ignore-netrc"],
  ["curl","-T","./Summary.pdf","https://my-bucket.commondatastorage.googleapis.com/Reports.Q1/Summary.pdf"],
];
for (const r of rows) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,150), "=>", u?.why?.slice(0, 120) ?? u); }
