// Adds a line to each entry point that appends its command to $PROBE_LOG.
import { readFileSync, writeFileSync } from "node:fs";
const [root] = process.argv.slice(2);
const points = {
  "lib/internal/secrets/room-ask-programs.ts": [["notAsked", "call", null]],
  "lib/internal/secrets/room-ask-production.ts": [["reachesProduction", "argv", "given"], ["saidAhead", "argv", "given"]],
  "lib/internal/secrets/room-ask-plain.ts": [["shellUnread", "argv", "given"], ["oneCall", "argv", "given"]],
  "lib/internal/secrets/room-ask-command.ts": [["refusedUnseen", "argv", "given"]],
};
for (const [file, fns] of Object.entries(points)) {
  let text;
  try { text = readFileSync(`${root}/${file}`, "utf8"); } catch { continue; }
  let done = 0;
  for (const [name, argv, given] of fns) {
    const sig = new RegExp(`export function ${name}\\([^)]*\\)[^{]*\\{\\n`);
    if (!sig.test(text)) continue;
    text = text.replace(sig, (m) => `${m}\tif (process.env.PROBE_LOG) __probeAppend(process.env.PROBE_LOG, \`\${JSON.stringify({ argv: [...${argv}], given: ${given ?? '"SECRET"'} })}\\n\`);\n`);
    done += 1;
  }
  if (done) writeFileSync(`${root}/${file}`, `import { appendFileSync as __probeAppend } from "node:fs";\n${text}`);
  console.log(file, done);
}
