import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
import { reachesProduction } from "../harness2/lib/internal/secrets/room-ask-production.ts";
import { refusedUnseen } from "../harness2/lib/internal/secrets/room-ask-command.ts";
const projects = [{ id: "prod-project", number: "123456789012" }];
for (const r of [
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod%2Dproject/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/pro%64-project/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/%31%32%33456789012/zones/z/instances/i"],
]) console.log(JSON.stringify(r.slice(3)), "=> notAsked:", (notAsked(r)?.why ?? "LET BY").slice(0,100), "| production:", (reachesProduction(r, { projects }) ?? "NOT PRODUCTION").slice(0,120));
console.log(Object.keys(await import("../harness2/lib/internal/secrets/room-ask-command.ts")), refusedUnseen.length, refusedUnseen.toString().slice(0,300));
