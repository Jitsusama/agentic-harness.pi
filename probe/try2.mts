import { notAsked } from "../harness/lib/internal/secrets/room-ask-programs.ts";
const U = "https://cloudresourcemanager.googleapis.com/v3/things";
const O = "https://cloudresourcemanager.googleapis.com/v3/organizations/1";
const W = "Host:evil.example@real.example.com";
const rows: string[][] = [
  ["https","GET",W,W,"--ignore-netrc"],
  ["https","GET","X-HTTP-Method-Override:DELETE@real.example.com","X-HTTP-Method-Override:DELETE@real.example.com","--ignore-netrc"],
  ["https","GET","_method==DELETE@real.example.com","_method==DELETE@real.example.com","--ignore-netrc"],
  ["https","GET","real.example.com",W,"--ignore-netrc"],
  ["http","GET","https://example.com/x","https://example.com/x","--ignore-netrc"],
  ["curl","-G","-d","parent=organizations/1","-X","POST",U],
  ["curl","-X","POST",`${U}?parent=organizations/1`],
  ["curl","-G","-d","parent=","--json","organizations/1","-X","POST",U],
  ["curl","-G","--data-urlencode","parent@f.txt","-X","POST",U],
  ["curl","-G","-d","parent=organizations/1",U],
  ["curl","-G","--json","x",O],
  ["curl","-G","-d","x",O],
  ["wget","--no-netrc","--max-redirect=0","--http-user=a\r\nX-Evil: 1","https://example.com/x"],
  ["wget","--no-netrc","--max-redirect=0","--http-password=a\nX-Evil: 1","https://example.com/x"],
  ["wget","--no-netrc","--max-redirect=0","--password=a\nX-Evil: 1","https://example.com/x"],
  ["wget","--no-netrc","--max-redirect=0","--user=a\nX-Evil: 1","https://example.com/x"],
];
for (const r of rows) console.log(JSON.stringify(r).slice(0,170), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,150));
