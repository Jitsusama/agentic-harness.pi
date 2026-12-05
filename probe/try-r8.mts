const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }, { id: "test-prod" }] } as never;
const A = "https://logging.googleapis.com/v2/entries:write";
const H = ["--json", "prod-", "--json", "project"];
for (const r of [
  ["curl", "-d", "q=a%5Ctest-prod", A],
  ["curl", "-d", "path=C%3A%5Ctest-prod%5Cx", A],
  ["curl", "-X", "DELETE", `${A}?q=a%5Ctest-prod`],
  ["curl", "-X", "DELETE", "https://storage.googleapis.com/storage/v1/b/x%5Ctest-prod/o/y"],
  ["curl", "--json", '{"q":"a\\u005ctest-prod"}', A],
  ["curl", "--json", '{"q":"a\\\\t\\u0065st-prod"}', A],
  ["sh", "-c", `curl -d q=a%5Ctest-prod ${A}`],
  ["curl", "--data-urlencode", "@/dev/null", ...H, A],
  ["curl", "--data-urlencode", "p@/dev/null", ...H, A],
  ["curl", "--data-urlencode", "=", ...H, A],
  ["curl", "--data-urlencode", "", ...H, A],
  ["curl", "-d", "", ...H, A],
  ["curl", "-d", "@/dev/null", ...H, A],
  ["curl", "--json", "", ...H, A],
  ["curl", "--json", "x", "--data-urlencode", "@./empty", ...H, A],
  ["curl", "-d", "", "--json", "dev-", "--json", "x", A],
  ["curl", "--json", '{"q":"a\\nb"}', A],
]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,110), "=>", u?.why?.slice(0, 70) ?? u); }
