import { readFileSync, writeFileSync } from "node:fs";
const cases = JSON.parse(readFileSync("all-cases.json", "utf8"));
const more = [
 ["gcloud","logging","sinks","update","s","--description=a,//logging.googleapis.com/organizations/1"],
 ["gcloud","asset","feeds","delete","a,//cloudasset.googleapis.com/organizations/1/feeds/f"],
 ["gcloud","asset","feeds","delete","//cloudasset.googleapis.com/organizations/1/feeds/f"],
 ["gcloud","asset","feeds","delete","a,//cloudasset.googleapis.com/folders/5/feeds/f"],
 ["gcloud","asset","feeds","delete","a,b,//cloudasset.googleapis.com/billingAccounts/X/feeds/f"],
 ["gcloud","logging","sinks","update","s","--description=a,organizations/1"],
 ["sh","-c","gh release list; gh release list"],["sh","release.sh"],["sh","-c","npm publish --token $OTHER"],["sh","-c","echo hi"],["sh","-c","exec gh release list"],["sh","-c","cd /tmp"],
 ["bash","-c","cd /tmp && terraform apply"],["zsh","-c","gh release list"],["dash","-c","a | b"],
 ["docker","run","image","gcloud","projects","delete","prod-project"],
 ["python3","-c","delete('prod-project')"],["echo","123456789012"],["npm","publish","--tag","Prod-Project"],
];
const seen = new Set(cases.map((c) => JSON.stringify([c.argv, c.given])));
let added = 0;
for (const argv of more) { const k = JSON.stringify([argv, "SECRET"]); if (!seen.has(k)) { cases.push({ argv, given: "SECRET" }); seen.add(k); added += 1; } }
// every gcloud case: each word after the first also as `a,//host/<word>` and `a,<word>` where it names above
const above = /(?:organizations|folders)\/\d+|billingAccounts\//;
for (const { argv, given } of [...cases]) {
  if (argv[0] !== "gcloud") continue;
  argv.forEach((word, at) => {
    if (at === 0 || !above.test(word) || word.includes("//")) return;
    for (const made of [`a,//x.googleapis.com/${word.replace(/^--[a-z-]+=/, "")}`, word.replace(/((?:organizations|folders)\/\d+|billingAccounts\/)/, "a,//x.googleapis.com/$1"), word.replace(/((?:organizations|folders)\/\d+|billingAccounts\/)/, "//x.googleapis.com/$1")]) {
      const next = [...argv]; next[at] = made; const k = JSON.stringify([next, given]);
      if (!seen.has(k)) { cases.push({ argv: next, given }); seen.add(k); added += 1; }
    }
  });
}
writeFileSync("all-cases.json", JSON.stringify(cases));
console.log("added", added, "all", cases.length);
