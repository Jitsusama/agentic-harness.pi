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
const L = "lib/internal/secrets/";
edit(`${L}room-ask-gcloud.ts`, [
  ["(the hold on #2785, and HBZALA's ruling on it). Refused\n\t\t// here, such a call is no listed one, so every word of it\n\t\t// is sought as a program's name, as before 4 December.\n",
   "(the hold on #2785, and HBZALA's ruling on it). The\n\t\t// refusal is this row's own.\n"],
  [" * with `./` before it, as the refusal says. One further in (`gs://bucket/folders/x`,\n * `projects/x/…/folders/y`) is a name someone gave a thing of a\n * project's.\n", " * with `./` before it, as the refusal says. One further in\n * (`gs://bucket/folders/x`, `projects/x/…/folders/y`) is a name\n * someone gave a thing of a project's. A word that starts with such an\n * address is refused first, as a path outside the ask's folder; one\n * further on in a list (`a,//host/organizations/1`) is read here (the\n * round on #2815).\n"],
]);
edit(`${L}room-ask-production.ts`, [
  [" * silence. Each naming is tried as a tool's is: written over, it\n * changes", " * silence. Each naming is tried in turn: written over, it\n * changes"],
  [" * Why the words name a cloud tool or a production project by what\n * they would be made into rather than as they are written: by a list\n * or a run in braces, a range in brackets as curl reads one in an\n * address, or a shell's pattern for a file's name. Each part of a word\n * set apart by spaces is read so, quotes read past, whoever would\n * read it (room-ask-built.ts).\n",
   " * Why the words name a production project by what they would be\n * made into rather than as they are written: by a list or a run in\n * braces, or a range in brackets. Each part of a word set apart by\n * spaces is read so, quotes read past, whether or not anything would\n * read it so (room-ask-built.ts).\n"],
]);
edit(`${L}room-ask-built.ts`, [
  [" * A name need not be written to be said. A shell makes `ku{be,}ctl`\n * into `kubectl` and one more word, and `/bin/kubect?` into whatever\n * file it matches; curl makes",
   " * A name need not be written to be said. A shell makes\n * `prod-{project,x}` into `prod-project` and one more word; curl makes"],
  [" * holds no list or pattern outside quotes. What is made here still\n * stands for what curl makes of an address; how a shell would have\n * read a quoted brace or a set of characters is no longer anyone's\n * to reach (the round on #2753, A to D), and the rules for it are\n * the next change's to take out.\n *\n * Only what is made from the word alone is worked out. A pattern is\n * matched against a name, never against the files on this machine, and\n * what a `$` would fill in is refused before it is read\n * (room-ask-plain.ts).\n",
   " * holds no list or pattern outside quotes, and curl is given a brace\n * or a bracket in an address only with `--globoff`, which sends the\n * word as written (room-ask-sends.ts). So nothing a room may ask for\n * makes a word into another, and a project's name is sought in what\n * one could be made into all the same: a name shown to Joel in pieces\n * is not put to him.\n *\n * Only what is made from the word alone is worked out: a list or a\n * run in braces and a range in brackets. What a `$` would fill in is\n * refused before it is read (room-ask-plain.ts). Until 5 December a\n * shell's pattern for a file's name was matched against a tool's name\n * too; no tool's name is sought any more (room-ask-command.ts).\n"],
]);
edit(`${L}room-ask-plain.ts`, [
  [" * What a shell may make of the command of a secret ask from another\n * machine, and the one shape a cloud program's call may take there\n * (room-ask-production.ts).\n",
   " * What a shell may make of the command of a secret ask from another\n * machine (room-ask-command.ts, room-ask-production.ts).\n"],
  [" * plain command a shell read here is handed. A command that hands a\n * shell anything else is refused before this is asked (`shellUnread`),\n * and answers its own words here.\n",
   " * plain command a shell read here is handed. A command that hands a\n * shell anything else answers its own words here, so the list refuses\n * it for the shell, and the door says why its line is unread\n * (`lineUnread`, room-ask-command.ts).\n"],
]);
edit(`${L}room-ask-command.ts`, [
  [" * finds, so a room that tried a production write is told so, and a\n * shell handed anything but one plain command, since a shell is on no\n * list and is let by for the program its one plain command runs.\n */",
   " * finds, so a room that tried a production write is told so, and a\n * shell handed anything but one plain command, since a shell is on no\n * list and is let by for the program its one plain command runs.\n * Such a shell is counted for no program: the count is of what rooms\n * asked for, so the list may grow by it (room-ask-unlisted.ts), and a\n * line that can't be read names none (the round on #2815).\n */"],
  ["import { oneCall } from \"./room-ask-plain.ts\";", "import { lineUnread, oneCall } from \"./room-ask-plain.ts\";"],
  ["\tconst ahead = saidAhead(argv, judged, given);\n\treturn {\n\t\twhy: ahead === undefined ? not.why : `${ahead}${NOT_FROM_AWAY}`,\n\t\t...(not.unlisted === undefined ? {} : { unlisted: not.unlisted }),\n\t};",
   "\tconst ahead = saidAhead(argv, judged, given);\n\tconst counted =\n\t\tlineUnread(argv, given) === undefined ? not.unlisted : undefined;\n\treturn {\n\t\twhy: ahead === undefined ? not.why : `${ahead}${NOT_FROM_AWAY}`,\n\t\t...(counted === undefined ? {} : { unlisted: counted }),\n\t};"],
  ["\t/**\n\t * The program it was refused for, where that is on no list of\n\t * those a room may ask for, whichever words the refusal says.\n\t */",
   "\t/**\n\t * The program it was refused for, where that is on no list of\n\t * those a room may ask for, whichever words the refusal says. A\n\t * shell whose line can't be read is none.\n\t */"],
]);
edit(`${L}room-ask-sends.ts`, [
  ["function runs(data: readonly Given[]): string[] {\n\treturn data.map((given, at) => {\n\t\tconst rest = data.slice(at + 1);\n\t\tconst ends = rest.findIndex((next) => next.name !== \"--json\");\n\t\treturn joined([given, ...(ends < 0 ? rest : rest.slice(0, ends))]);\n\t});\n}",
   "function runs(data: readonly Given[]): Given[][] {\n\treturn data.map((given, at) => {\n\t\tconst rest = data.slice(at + 1);\n\t\tconst ends = rest.findIndex((next) => next.name !== \"--json\");\n\t\treturn [given, ...(ends < 0 ? rest : rest.slice(0, ends))];\n\t});\n}\n\n/** Whether `data`, as curl joins it, asks for another method. */\nfunction asksInData(data: readonly Given[]): boolean {\n\treturn OVERRIDES_IN_DATA.test(unescaped(joined(data)));\n}\n\n/**\n * The piece of `data` the name that asks ends in, or nothing where\n * the data asks for no other method: a word of the command's own,\n * where the join's first letters may hold none (the fifth round on\n * #2808).\n */\nfunction asksBy(data: readonly Given[]): Given | undefined {\n\treturn asksInData(data)\n\t\t? data.find((_, at) => asksInData(data.slice(0, at + 1)))\n\t\t: undefined;\n}"],
  ["\tconst asks = (text: string): boolean =>\n\t\tOVERRIDES_IN_DATA.test(unescaped(text));\n\t// Each is said by a piece of the command's own: the one the name\n\t// asked for ends in, since the join's first letters may hold no\n\t// word of it, or the one read as if it led.\n\tconst ends = asks(joined(data))\n\t\t? data.find((_, at) => asks(joined(data.slice(0, at + 1))))\n\t\t: undefined;\n\tif (ends !== undefined) return asked(\"data for its address\", taken(ends));\n\tconst read = runs(data);\n\tconst led = data.find((_, at) => asks(read[at] ?? \"\"));\n\tif (led !== undefined) {\n\t\treturn `data for its address that asks for another method (${said(taken(led))}) where curl makes nothing of the data before it, which a server may go by whatever method is sent`;\n\t}",
   "\tconst ends = asksBy(data);\n\tif (ends !== undefined) return asked(\"data for its address\", taken(ends));\n\tconst led = runs(data).find(asksInData);\n\tconst [first] = led ?? [];\n\tconst last = asksBy(led ?? []);\n\tif (first !== undefined && last !== undefined) {\n\t\tconst before = first === last ? \"it\" : said(taken(first));\n\t\treturn `data for its address that asks for another method (${said(taken(last))}) where curl makes nothing of the data before ${before}, which a server may go by whatever method is sent`;\n\t}"],
]);
