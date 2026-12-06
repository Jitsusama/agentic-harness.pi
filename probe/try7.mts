import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
const F = "https://cloudresourcemanager.googleapis.com/v3/folders/9";
const rows: string[][] = [
  ["curl","-G","--json","x",F],
  ["curl","-G","--json","x","--no-get",F],
  ["curl","-G","--json","x","--next",F],
  ["curl","-G","--json","x","--next","-d","y",F],
  ["curl","-G","--json","x","-K","c.txt",F],
  ["curl","-G","--json","x","--config","c.txt",F],
  ["curl","-G","--json","x","-:",F],
  ["curl","-G","--json","x","--post301",F],
  ["curl","-G","--json","x","--variable","a=b",F],
  ["curl","-G","--json","x","--url-query","a=b",F],
  ["curl","-G","--jso","x",F],
  ["curl","--ge","--json","x",F],
  ["curl","-G","--json","@q.json",F],
  ["curl","-G","--json","x","-X","POST",F],
  ["curl","-G","--json","x","-X","get",F],
  ["curl","-G","--json","x","--request","DELETE",F],
  ["curl","-G","--json","x","-H","X-HTTP-Method-Override: DELETE",F],
  ["curl","-G","--json","_method=DELETE",F],
  ["curl","-G","--json","x","-F","a=b",F],
  ["curl","-G","--json","x","-T","p.json",F],
  ["curl","-G","--json","x","-I",F],
  ["curl","-G","--json","x","--head",F],
  ["curl","-G","--json","x","-d","a=b",F],
];
for (const r of rows) console.log(JSON.stringify(r.slice(1,-1)), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,200));
