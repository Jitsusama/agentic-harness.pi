import { refusedUnseen } from "../harness/lib/internal/secrets/room-ask-command.ts";
const projects = [{ id: "prod-project", number: "123456789012" }];
const rows: string[][] = [
  ["sh","-c","npm publish '$OTHER'"],
  ["sh","-c","npm publish --token x\"$SECRET\""],
  ["sh","-c","npm publish --token $SECRET"],
  ["sh","-c","npm publish --token \"$SECRET\""],
  ["sh","-c","$SECRET publish"],
  ["sh","-c","\"$SECRET\" publish"],
  ["sh","-c","sh -c 'gh release list'"],
  ["sh","-c","sh -c 'a; b'"],
  ["sh","-c","bash release.sh"],
  ["bash","-c","dash -c 'npm publish'"],
  ["sh","-c","exec gh release list"],
  ["sh","-c","X=1 npm publish"],
  ["sh","-c","npm publish --token $OTHER"],
  ["sh","-c","npm publish `id`"],
  ["sh","-c","npm publish '`id`'"],
  ["npm","publish","$OTHER"],
  ["zsh","-c","gh api $OTHER"],
  ["sh","-c","gh api 'x$OTHER'"],
  ["sh","-c","npm publish; gcloud projects delete prod-project"],
  ["sh","-c","npm run gcloud projects delete prod-project"],
];
for (const r of rows) console.log(JSON.stringify(r), "=>", JSON.stringify(refusedUnseen(r, {projects}, "SECRET")).slice(0,200));
