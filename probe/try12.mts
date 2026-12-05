import { notAsked } from "../harness3/lib/internal/secrets/room-ask-programs.ts";
const F = "https://cloudresourcemanager.googleapis.com/v3/folders/9";
for (const r of [
  ["xh","get",F,"a;_method==delete","--ignore-netrc"],
  ["http","GET",F,"a==1&_method=delete","--ignore-netrc"],
  ["http","GET",F,"_method==delete","--ignore-netrc"],
  ["http","GET",F,"a==1","--ignore-netrc"],
  ["http","GET","https://example.com/x","-a","a\n X: 1:pw","-A","digest","--ignore-netrc"],
  ["http","GET","https://example.com/x","--auth=a\nX: 1:pw","--ignore-netrc"],
  ["xh","GET","https://example.com/x","--bearer","x\nX: 1","--ignore-netrc"],
  ["http","GET","https://example.com/x","--boundary","x\n X: 1","--ignore-netrc"],
  ["http","GET","https://example.com/x","-a","a:pw","--ignore-netrc"],
  ["curl","-X","PATCH","https://identitytoolkit.googleapis.com/admin/v2/projects/."],
  ["curl","-X","PATCH","https://identitytoolkit.googleapis.com/admin/v2/projects/%2e"],
  ["curl","-X","PATCH","https://identitytoolkit.googleapis.com/admin/v2/projects/./dev-x/config"],
  ["curl","-X","PATCH","https://identitytoolkit.googleapis.com/admin/v2/projects/dev-x/config"],
  ["curl","-X","POST","https://cloudresourcemanager.googleapis.com/v3/projects/./dev-x?parent=folders/1"],
]) console.log(JSON.stringify(r), "=>", (notAsked(r)?.why ?? "LET BY").slice(0,240));
