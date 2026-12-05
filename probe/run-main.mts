// What main's fileRoomAsk says of a command, by its own lines (room-ask.ts at dd1b5ff5).
import { readFileSync, writeFileSync } from "node:fs";
import { oneCall } from "./main/lib/internal/secrets/room-ask-plain.ts";
import { reachesProduction } from "./main/lib/internal/secrets/room-ask-production.ts";
import { notAsked } from "./main/lib/internal/secrets/room-ask-programs.ts";
const cases = JSON.parse(readFileSync("all-cases.json", "utf8"));
const JUDGED = [
  { projects: [{ id: "prod-project", number: "123456789012" }] },
  { projects: [{ id: "prod-project", number: "123456789012" }], ambient: { gcloudProject: "prod-project" } },
];
const out = [];
for (const { argv, given } of cases) for (const [j, judged] of JUDGED.entries()) {
  let said;
  try {
    const not = notAsked(oneCall(argv, given));
    const reaches = reachesProduction(argv, judged, given, not === undefined);
    said = reaches
      ? { why: `${reaches}, and nothing that may reach production is asked for from another machine` }
      : not ? { why: not.why, unlisted: not.unlisted } : null;
  } catch (error) { said = { threw: String(error) }; }
  out.push({ argv, given, j, said });
}
writeFileSync("out-main.json", JSON.stringify(out));
console.log("main", out.length);
