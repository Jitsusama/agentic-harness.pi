import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
import { notAsked as base } from "../harness/lib/internal/secrets/room-ask-programs.ts";
const R = "https://cloudresourcemanager.googleapis.com/v3";
for (const r of [
  ["http", R+"/projects/.?parent=organizations/1","--ignore-netrc"],
  ["http", R+"/projects?parent=organizations/1","--ignore-netrc"],
  ["http", "GET", R+"/projects/.?parent=organizations/1","--ignore-netrc"],
  ["http", "GET", R+"/projects?parent=organizations/1","--ignore-netrc"],
  ["http", R+"/folders/9","--ignore-netrc"],
  ["curl", R+"/projects/.?parent=organizations/1"],
]) console.log(JSON.stringify(r), "\n  stacked:", (notAsked(r)?.why ?? "LET BY").slice(0,230), "\n  base:", (base(r)?.why ?? "LET BY").slice(0,230));
