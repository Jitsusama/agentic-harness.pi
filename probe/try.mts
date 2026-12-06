import { notAsked } from "../harness/lib/internal/secrets/room-ask-programs.ts";
const R = "https://cloudresourcemanager.googleapis.com/v3";
const rows: string[][] = [
  ["xh","post",` ${R}/folders`,"--ignore-netrc"],
  ["curl","-X","POST",` ${R}/folders/9`],
  ["wget","--max-redirect=0","--no-netrc",` https://example.com/a`],
  ["http","GET"," https://example.com/a","--ignore-netrc"],
  ["xh","post",`${R}/folders `,"--ignore-netrc"],
  ["curl","-T","","https://example.com/up/"],
  ["curl","-T","a.txt","https://example.com/up/%2f"],
  ["curl","-T","a.txt","https://example.com/up/x%2F"],
  ["curl","-G","-d","x","--json","_method=1","https://example.com/x"],
  ["curl","-G","-d","x","--json","_met","--json","hod=1","https://example.com/x"],
  ["curl","-G","-d","a=b","-d","_method=delete","https://example.com/x"],
  ["curl","-G","-d","a=b&_me","--json","thod=delete","https://example.com/x"],
  ["curl","-G","--json","_method=delete","https://example.com/x"],
  ["curl","-G","-d","","--json","_method=delete","https://example.com/x"],
  ["curl","-G","-d","a".repeat(80),"-d","_method=delete","https://example.com/x"],
  ["curl","-T","a.txt","https://example.com/up/","https://example.com/b"],
];
for (const r of rows) console.log(JSON.stringify(r).slice(0,150), "=>", notAsked(r)?.why ?? "LET BY");
