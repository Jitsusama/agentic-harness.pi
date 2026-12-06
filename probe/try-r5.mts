const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const R = "https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i:getIamPolicy";
const W = ["wget", "--no-netrc", "--max-redirect=0"];
for (const r of [[...W, "-T", "5", "--post-data", "{}", R], [...W, "--post-data", "{}", R], [...W, "--timeout=5", "--post-data", "{}", R], [...W, "--method=POST", "--body-data", "{}", R], ["curl", "-d", "{}", R]]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,90), "=>", u?.why?.slice(0, 200) ?? u); }
