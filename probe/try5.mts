import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
const F = "https://cloudresourcemanager.googleapis.com/v3/folders/9";
const T = "https://cloudresourcemanager.googleapis.com/v3/things";
const rows: string[][] = [
  ["curl","-G","--data-urlencode","_method@m.txt",F],
  ["curl","-G","--data-urlencode","$httpMethod@m.txt",F],
  ["curl","-G","--data-urlencode","%24httpMethod@m.txt",F],
  ["curl","-G","--data-urlencode","X-HTTP-Method-Override@m.txt",F],
  ["curl","-G","-d","a=1","--data-urlencode","_method@m.txt",F],
  ["curl","-G","--data-urlencode","_method@m.txt","https://example.com/x"],
  ["curl","-G","--data-urlencode","_method=DELETE",F],
  ["curl","-G","-d","parent=organizations/1","-X","POST",`${T}#frag`],
  ["curl","-G","--data-urlencode","q@m.txt",F],
];
for (const r of rows) console.log(JSON.stringify(r).slice(0,150), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,200));
