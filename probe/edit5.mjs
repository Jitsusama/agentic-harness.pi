import { readFileSync, writeFileSync } from "node:fs";
function edit(path, pairs) {
  let s = readFileSync(path, "utf8");
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(`${path}: ${n} matches of ${JSON.stringify(a.slice(0, 70))}`);
    s = s.replace(a, () => b);
  }
  writeFileSync(path, s);
}
edit("lib/internal/secrets/room-ask-sends.ts", [
  // 3. wget's options sent in a header
  ["\t\"--user\",\n\t\"-u\",\n];", "\t\"--user\",\n\t\"-u\",\n\t\"--password\",\n\t\"--http-user\",\n\t\"--http-password\",\n];"],
  ["/**\n * The options whose value curl or wget sends as a header of its\n * own, or within one: curl writes `--user`'s name into the header\n * `--aws-sigv4` signs with.\n */",
   "/**\n * The options whose value curl or wget sends as a header of its\n * own, or within one: curl writes `--user`'s name into the header\n * `--aws-sigv4` signs with, and wget a name and a password into the\n * one it signs in with, by whichever of its options gives them.\n */"],
  // 1. httpie's items by their place
  ["/** The headers httpie or xh is given by a word, each by its name in small letters. */\nfunction headerWords(\n\tcall: Call,\n\taddresses: readonly string[],\n): { name: string; word: string }[] {\n\treturn call.words.flatMap((word) => {\n\t\tconst name = addresses.includes(word)\n\t\t\t? undefined\n\t\t\t: HEADER_WORD.exec(word)?.[1];\n\t\treturn name === undefined\n\t\t\t? []\n\t\t\t: [{ name: name.trim().toLowerCase(), word }];\n\t});\n}",
   "/**\n * The words of httpie's or xh's call that follow its address: what\n * it sends, each a header, a field or a name for the address. They\n * are told from the address by their place. Until 5 December a word\n * was skipped where it read as the address does, so one written\n * twice was read once: the program named https takes\n * `Host:a@host.example` for an address, a name and a password before\n * its host, and sends the same word after it as a Host header\n * (measured on httpie 3.2.4).\n */\nfunction itemsOf(call: Call, addresses: readonly string[]): readonly string[] {\n\tconst [address] = addresses;\n\tconst at = address === undefined ? -1 : call.words.indexOf(address);\n\treturn call.words.slice(at + 1);\n}\n\n/** The headers httpie or xh is given by a word, each by its name in small letters. */\nfunction headerWords(\n\tcall: Call,\n\taddresses: readonly string[],\n): { name: string; word: string }[] {\n\treturn itemsOf(call, addresses).flatMap((word) => {\n\t\tconst name = HEADER_WORD.exec(word)?.[1];\n\t\treturn name === undefined\n\t\t\t? []\n\t\t\t: [{ name: name.trim().toLowerCase(), word }];\n\t});\n}"],
  ["\t\tconst word = call.words.find(\n\t\t\t(each) =>\n\t\t\t\t!addresses.includes(each) && OVERRIDES_AS_A_WORD.test(unescaped(each)),\n\t\t);",
   "\t\tconst word = itemsOf(call, addresses).find((each) =>\n\t\t\tOVERRIDES_AS_A_WORD.test(unescaped(each)),\n\t\t);"],
  // 2. curl --get: --json is no write, and the data is read for a name above
  ["\tconst sends = program === \"wget\" ? WGET_SENDS : CURL_SENDS;\n\tconst put = inAddress(call);\n\treturn call.given.some(\n\t\t(given) =>\n\t\t\tsends.includes(given.name) ||\n\t\t\t(!put && DATA.includes(given.name)) ||",
   "\tconst sends = program === \"wget\" ? WGET_SENDS : CURL_SENDS;\n\tconst put = inAddress(call);\n\treturn call.given.some(\n\t\t(given) =>\n\t\t\t(sends.includes(given.name) && !(put && given.name === \"--json\")) ||\n\t\t\t(!put && DATA.includes(given.name)) ||"],
  [" * Whether a fetching program's call is more than a read: a method\n * other than GET or HEAD, or a body. curl's `--get` puts its data in\n * the address, which is a read.",
   " * Whether a fetching program's call is more than a read: a method\n * other than GET or HEAD, or a body. curl's `--get` puts its data in\n * the address, `--json`'s too, which is a read (measured on curl\n * 8.23: a GET with no body)."],
  ["\tconst above = writes(program, one, call)\n\t\t? addresses.find(namesAbove)\n\t\t: undefined;\n\treturn above === undefined\n\t\t? undefined\n\t\t: `its command has ${program} send",
   "\tconst written = writes(program, one, call);\n\tconst data = putInAddress(call);\n\tconst encoded = data.find(\n\t\t(given) => given.name === \"--data-urlencode\" && fromAFile(given),\n\t);\n\tif (written && encoded !== undefined && addresses.some(isGoogles)) {\n\t\treturn `its command has curl send more than a read with data for its address read from a file (${said(taken(encoded))}), which may name what stands over every project, and a write there ${ABOVE}; a room's ask writes what it sends to Google's calls in the command`;\n\t}\n\t// What `--get` puts in the address is part of it: the same call\n\t// with its data written after the `?` was refused, and this one\n\t// let by (measured on curl 8.23).\n\tconst sent = data.length === 0 ? \"\" : joined(data);\n\tconst above = written\n\t\t? addresses.find((address) =>\n\t\t\t\tnamesAbove(\n\t\t\t\t\tsent === \"\"\n\t\t\t\t\t\t? address\n\t\t\t\t\t\t: `${address}${address.includes(\"?\") ? \"&\" : \"?\"}${sent}`,\n\t\t\t\t),\n\t\t\t)\n\t\t: undefined;\n\treturn above === undefined\n\t\t? undefined\n\t\t: `its command has ${program} send"],
]);
