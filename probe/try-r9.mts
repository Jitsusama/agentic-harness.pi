const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }, { id: "test-prod" }, { id: "ua11ce-prod" }, { id: "acme-prod" }] } as never;
const A = "https://logging.googleapis.com/v2/entries:write";
for (const r of [
  ["curl", "--json", '{"q":"a\\\\ua11ce\\u002dprod"}', A],
  ["curl", "--json", '{"q":"%12345678901\\u0032"}', A],
  ["curl", "--json", '{"q":"%acme\\u002dprod"}', A],
  ["curl", "--json", '{"q":"a\\\\test\\u002dprod"}', A],
  ["curl", "--json", '{"q":"a\\\\\\\\test\\u002dprod"}', A],
  ["curl", "-4XDELETE", "https://storage.googleapis.com/storage/v1/b/x%5Ctest-prod/o/y"],
  ["xh", A, 'a b:="x\\u005ctest-prod"', "--ignore-netrc"],
  ["curl", "--json", '{"q":"100%"}', A],
]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,110), "=>", u?.why?.slice(0, 110) ?? u); }
