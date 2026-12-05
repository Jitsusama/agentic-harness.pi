const [dir, ...scripts] = process.argv.slice(2);
const { shellReadings } = await import(`./${dir}/lib/core/internal/guardian/cloud-shell.ts`);
for (const s of scripts) console.log(dir, JSON.stringify(s), "=>", JSON.stringify(shellReadings(s).map((r: any) => (r.all ?? r).map((c: any) => c.words.map((w: any) => (w.quoted ? "q:" : "") + w.text).join(" ")))));
