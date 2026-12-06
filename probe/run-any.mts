import { readFileSync, writeFileSync } from "node:fs";
const [, , dir, name] = process.argv;
const { refusedUnseen } = await import(`${dir}/lib/internal/secrets/room-ask-command.ts`);
const cases = JSON.parse(readFileSync("stacked-cases.json", "utf8"));
const JUDGED = [
  { projects: [{ id: "prod-project", number: "123456789012" }] },
  { projects: [{ id: "prod-project", number: "123456789012" }], ambient: { gcloudProject: "prod-project" } },
  { projects: [{ id: "prod-project", number: "123456789012" }, { id: "test-prod" }, { id: "note-prod" }, { id: "ua11ce-prod" }, { id: "beta-prod" }, { id: "face-prod" }, { id: "r2d2-prod" }] },
];
const out = [];
for (const { argv, given } of cases) for (const [j, judged] of JUDGED.entries()) {
  let said;
  try {
    const unseen = refusedUnseen(argv, judged, given);
    said = unseen ? { why: unseen.why, unlisted: unseen.unlisted } : null;
  } catch (error) { said = { threw: String(error) }; }
  out.push({ argv, given, j, said });
}
writeFileSync(`out-${name}.json`, JSON.stringify(out));
console.log(name, out.length);
