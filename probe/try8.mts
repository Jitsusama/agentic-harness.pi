import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
import { reachesProduction } from "../harness2/lib/internal/secrets/room-ask-production.ts";
const R = "https://cloudresourcemanager.googleapis.com/v3";
const T = R + "/things";
const rows: string[][] = [
  ["curl","-X","POST",R+"/projects/.?parent=organizations/1"],
  ["curl","-X","POST",R+"/projects/%2e?parent=organizations/1"],
  ["curl","-X","POST",R+"/projects/?parent=organizations/1"],
  ["curl","-X","POST",R+"/projects?parent=organizations/1"],
  ["curl","-G","-d","parent=organizations/1","-X","POST",R+"/projects/."],
  ["http","POST",R+"/projects/.","parent==organizations/1","--ignore-netrc"],
  ["curl","-X","POST",R+"/projects/..?parent=organizations/1"],
  ["curl","-X","POST",R+"/projects/./?parent=organizations/1"],
  ["http","POST",T,"==organizations/1","--ignore-netrc"],
  ["xh","post",T,"a;b==organizations/1","--ignore-netrc"],
  ["http","POST",T,"a;b==organizations/1","--ignore-netrc"],
  ["curl","-X","POST",T+"?=organizations/1"],
  ["curl","-X","POST","-d","[\"organizations/1\"]","https://cloudresourcemanager.googleapis.com/%24rpc/google.cloud.resourcemanager.v3.Organizations/SetIamPolicy"],
  ["curl","-X","POST","-d","x","https://cloudresourcemanager.googleapis.com/google.cloud.resourcemanager.v3.Folders/DeleteFolder"],
  ["curl","-G","-d","organizations/1","-X","POST",T+"?parent="],
];
for (const r of rows) console.log(JSON.stringify(r), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,160));
const projects = ["prod-project"];
for (const r of [
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod%2Dproject/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/pro%64-project/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i"],
]) console.log(JSON.stringify(r), "=> notAsked:", (notAsked(r)?.why ?? "LET BY").slice(0,100), "| production:", (reachesProduction(r, { projects }) ?? "NOT PRODUCTION").slice(0,120));
