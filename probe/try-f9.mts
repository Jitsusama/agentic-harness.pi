import { refusedUnseen } from "../harness3/lib/internal/secrets/room-ask-command.ts";
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const rows: string[][] = [
  ["curl","-X","DELETE","https://iam.googleapis.com/v1/projects/-/serviceAccounts/deploy%40prod-project.iam.gserviceaccount.com"],
  ["curl","-X","DELETE","https://iam.googleapis.com/v1/projects/-/serviceAccounts/deploy@prod-project.iam.gserviceaccount.com"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects%2Fprod-project/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i"],
  ["curl","-X","POST","https://cloudresourcemanager.googleapis.com/v3/things?parent=projects%2Fprod-project"],
  ["curl","-X","POST","https://cloudresourcemanager.googleapis.com/v3/things?parent=projects/prod-project"],
  ["curl","https://compute.googleapis.com/compute/v1/projects%2Fprod-project/zones"],
  ["curl","https://compute.googleapis.com/compute/v1/projects/prod-project/zones"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/prod%252Dproject/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects/0123456789012/zones/z/instances/i"],
  ["curl","-X","DELETE","https://compute.googleapis.com/compute/v1/projects%2F123456789012/zones/z/instances/i"],
  ["curl","-G","-X","DELETE","-d","p=prod%2","--json","Dproject","https://example.com/x"],
  ["curl","-G","--data-urlencode","a%2Db","https://example.com/x"],
  ["curl","-X","POST","-d","x","https://cloudresourcemanager.googleapis.com/google.cloud.resourcemanager.v3.Folders/DeleteFolder/."],
  ["curl","-X","PUT","-T","./Report.pdf","https://commondatastorage.googleapis.com/my.bucket/Report.pdf"],
  ["http","GET","https://example.com/x","a==1&_method\\=delete"],
  ["xh","GET","https://example.com/x","a&_method\\=delete&b==x"],
];
for (const r of rows) console.log(JSON.stringify(r.slice(1)), "=>", (refusedUnseen(r, judged, "SECRET") as any)?.why?.slice(0, 150) ?? refusedUnseen(r, judged, "SECRET"));
