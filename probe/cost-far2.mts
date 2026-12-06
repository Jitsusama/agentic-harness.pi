// cost-far2.mts DIR [N]: as cost-far.mts, by the wall clock too: the row "judges sixteen full files of cd's" of cloud-scripts-once.test.ts, timed N times.
const [dir, n = "5"] = process.argv.slice(2);
const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const PAST = "l".repeat(4097);
const lines = (count: number, line: (at: number) => string) => `${Array.from({ length: count }, (_, at) => line(at)).join("\n")}\n`;
const FILES: Record<string, string> = Object.fromEntries(Array.from({ length: 16 }, (_, file) => [`far${file}.sh`, `cd ${PAST}\n${lines(28_000, (at) => `cd f${file}n${at}`)}`]));
const read = (path: string) => FILES[path.replace(/^\.\/(?!~)/, "")];
const command = Array.from({ length: 16 }, (_, file) => `bash far${file}.sh`).join("; ");
const times: number[] = [];
const wall: number[] = [];
for (let i = 0; i < Number(n); i++) {
	const cpu = process.cpuUsage();
	const from = performance.now();
	const found = judgeWithScripts(command, PROD as never, read);
	wall.push(Math.round(performance.now() - from));
	const used = process.cpuUsage(cpu);
	times.push(Math.round((used.user + used.system) / 1000));
	if (i === 0) console.log(dir, "found", JSON.stringify(found)?.slice(0, 120));
}
console.log(dir, "cpu ms", times.join(" "));
console.log(dir, "wall ms", wall.join(" "));
