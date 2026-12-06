// dump-rows.mts TESTFILE OUTDIR PREFIX: runs a test file with it.each stubbed, writing each row's script to a file.
import { writeFileSync } from "node:fs";
const [file, out, prefix] = process.argv.slice(2);
let n = 0;
const each = (rows: [string, string][]) => (title: string) => {
	for (const [name, script] of rows) writeFileSync(`${out}/${prefix}-${++n}.sh`, `# ${title.replace("%s", name)}\n${script}\n`);
};
(globalThis as any).__each = each;
