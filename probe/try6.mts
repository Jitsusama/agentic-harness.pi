import { notAsked } from "../harness2/lib/internal/secrets/room-ask-programs.ts";
const T = "https://cloudresourcemanager.googleapis.com/v3/things";
const F = "https://cloudresourcemanager.googleapis.com/v3/folders/9";
const P = "https://cloudresourcemanager.googleapis.com/v3/projects/dev-x";
const N = ["--no-netrc","--max-redirect=0"];
const rows: string[][] = [
  ["http","POST",T,"parent==organizations/1","--ignore-netrc"],
  ["xh","post",T,"parent==organizations/1","--ignore-netrc"],
  ["https","DELETE","cloudresourcemanager.googleapis.com/v3/things","parent==folders/2","--ignore-netrc"],
  ["http",T,"a=b","parent==folders/2","--ignore-netrc"],
  ["http","POST",T,"q==1","parent==folders/2","--ignore-netrc"],
  ["http","POST",T,"par\\ent==organizations/1","--ignore-netrc"],
  ["http","POST",T,"parent\\==organizations/1","--ignore-netrc"],
  ["http","POST",T,"note=a==organizations/1","--ignore-netrc"],
  ["http","POST",T,"parent==@f.txt","--ignore-netrc"],
  ["xh","post",T,"parent==@f.txt","--ignore-netrc"],
  ["http","POST",P,"parent==@f.txt","--ignore-netrc"],
  ["http","POST","https://example.com/x","parent==@f.txt","--ignore-netrc"],
  ["http","GET",T,"parent==organizations/1","--ignore-netrc"],
  ["http","GET",T,"parent==@f.txt","--ignore-netrc"],
  ["http","POST",T,"parent==projects/dev-x","--ignore-netrc"],
  ["http","POST",P,"parent==organizations/1","--ignore-netrc"],
  ["http","POST",F,"q==1","--ignore-netrc"],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST",P],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST",`${F}:getIamPolicy`],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST",F],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST",T],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST","https://storage.googleapis.com/storage/v1/b/x/o"],
  ["curl","-G","--data-urlencode","q@f.txt","-X","POST","https://cloudresourcemanager.clients6.google.com/v3/things"],
  ["curl","-G","-d","parent=organizations/1","-X","POST","https://example.com/x",T],
  ["curl","-G","-d","parent=organizations/1","-X","POST","--url",T],
  ["curl","-G","--data-urlencode","p@f.txt","-X","POST","https://example.com/x",T],
  ["curl","-G","-d","parent=","--json","organizations/1","-X","POST",T],
  ["wget",...N,"--http-user=a\nX: 1","https://example.com/x"],
  ["wget",...N,"--user=a\nX: 1","https://example.com/x"],
  ["wget",...N,"--password=a\nX: 1","https://example.com/x"],
  ["wget",...N,"--http-password=a\nX: 1","https://example.com/x"],
  ["wget",...N,"https://a%0AX-Evil%3A%201@example.com/x"],
  ["wget",...N,"https://a%0dX@example.com/x"],
  ["wget",...N,"https://a:b%0AX@example.com/x"],
  ["wget",...N,"https://a@example.com/x%0Ay"],
  ["curl","https://a%0AX@example.com/x"],
];
for (const r of rows) console.log(JSON.stringify(r).slice(0,140), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,260));
