import { readFileSync, writeFileSync } from "node:fs";
import { refusedUnseen } from "./head/lib/internal/secrets/room-ask-command.ts";
const cases = JSON.parse(readFileSync("all-cases.json", "utf8"));
const JUDGED = [
  { projects: [{ id: "prod-project", number: "123456789012" }] },
  { projects: [{ id: "prod-project", number: "123456789012" }], ambient: { gcloudProject: "prod-project" } },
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
writeFileSync("out-head.json", JSON.stringify(out));
console.log("head", out.length);
