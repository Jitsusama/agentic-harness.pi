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
  ["\tconst encoded = data.find(\n\t\t(given) => given.name === \"--data-urlencode\" && fromAFile(given),\n\t);", "\tconst encoded = data.find(encodesAFile);"],
  ["/**\n * The data `--get` puts in the address, as curl joins it:",
   "/**\n * Whether `given` is a `--data-urlencode` that reads a file: its\n * value holds an `@` and no `=`, which curl looks for first. What\n * the file holds is sent encoded, so it asks for no method, and may\n * still name a thing, since a server reads each `%XX` as its letter.\n */\nfunction encodesAFile(given: Given): boolean {\n\tconst value = taken(given);\n\treturn (\n\t\tgiven.name === \"--data-urlencode\" &&\n\t\tvalue.includes(\"@\") &&\n\t\t!value.includes(\"=\")\n\t);\n}\n\n/**\n * The data `--get` puts in the address, as curl joins it:"],
  ["function namesAbove(address: string): boolean {\n\treturn readings(address).some((one) => {\n\t\t// Whatever follows the host, a mark that ends a line among it\n\t\t// (U+2028), which is no end of the address.\n\t\tconst parts = /^(?:[a-z][a-z0-9+.-]*:\\/\\/)?([^/?#]*)(.*)$/is.exec(one);\n\t\tconst written = parts?.[1] ?? \"\";\n\t\tconst host = apiOf(written);\n\t\tif (!isAmong(host, GOOGLE_APIS) || isAmong(written, KEEPS_OBJECTS)) {\n\t\t\treturn false;\n\t\t}\n\t\tconst named = unescaped(parts?.[2] ?? \"\");",
   "function namesAbove(address: string): boolean {\n\treturn readings(address).some((one) => {\n\t\tconst call = googlesCall(one);\n\t\tif (call === undefined) return false;\n\t\tconst { host } = call;\n\t\tconst named = unescaped(call.rest);"],
  ["/**\n * Whether `address` is one of Google's that names what stands over\n * every project.",
   "/**\n * The call of Google's cloud `address` is, as one program reads it:\n * its host by the name its calls have, and what follows the host. A\n * host that keeps objects is none, and nothing where the address is\n * no call of Google's.\n */\nfunction googlesCall(\n\taddress: string,\n): { host: string; rest: string } | undefined {\n\t// Whatever follows the host, a mark that ends a line among it\n\t// (U+2028), which is no end of the address.\n\tconst parts = /^(?:[a-z][a-z0-9+.-]*:\\/\\/)?([^/?#]*)(.*)$/is.exec(address);\n\tconst written = parts?.[1] ?? \"\";\n\tconst host = apiOf(written);\n\treturn !isAmong(host, GOOGLE_APIS) || isAmong(written, KEEPS_OBJECTS)\n\t\t? undefined\n\t\t: { host, rest: parts?.[2] ?? \"\" };\n}\n\n/** Whether `address` is a call of Google's cloud, however a program sends it. */\nfunction isGoogles(address: string): boolean {\n\treturn readings(address).some((one) => googlesCall(one) !== undefined);\n}\n\n/**\n * Whether `address` is one of Google's that names what stands over\n * every project."],
]);
