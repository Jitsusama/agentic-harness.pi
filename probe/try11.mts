import { notAsked } from "../harness3/lib/internal/secrets/room-ask-programs.ts";
import { reachesProduction } from "../harness3/lib/internal/secrets/room-ask-production.ts";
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
const projects = [{ id: "prod-project", number: "123456789012" }];
for (const r of [
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod%2Dproject/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/pro%64-project/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i"],
]) console.log(JSON.stringify(r), "=> notAsked:", (notAsked(r)?.why ?? "LET BY").slice(0,100), "| production:", (reachesProduction(r, { projects }) ?? "NOT PRODUCTION").slice(0,120));
for (const r of [
  ["curl","https://example.com/v1/projects/prod%2Dproject/x"],
  ["curl","-G","-d","project=prod%2Dproject","-X","POST","https://example.com/x"],
  ["curl","-G","--data-urlencode","project=prod%2Dproject","-X","POST","https://example.com/x"],
  ["curl","-G","--data-urlencode","pro%6Aect=x","https://example.com/x"],
  ["curl","-d","project=prod%2Dproject","https://example.com/x"],
  ["curl","https://example.com/a%2Fb%20c%3Ad%252D?x=%40"],
  ["wget","--no-netrc","--max-redirect=0","https://example.com/%7Euser"],
  ["http","https://example.com/pro%64","--ignore-netrc"],
  ["xh","GET","https://example.com/x","a==pro%64","--ignore-netrc"],
  ["curl","https://cloudresourcemanager.googleapis.com/%24rpc/google.cloud.resourcemanager.v3.Organizations/GetIamPolicy"],
  ["curl","-X","POST","https://storage.googleapis.com/%24rpc/a.B/C"],
  ["curl","-X","POST","https://example.com/$rpc/a.B/C"],
  ["curl","-X","POST","https://pubsub.googleapis.com/v1/projects/p/topics/t:publish"],
  ["curl","-X","POST","https://pubsub.googleapis.com/v1.x/Topics"],
]) console.log(JSON.stringify(r), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,300));
