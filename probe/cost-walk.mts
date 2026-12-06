// cost-walk.mts DIR [N]: the row "walks into a folder and back out by its names, however often" of cloud-scripts-once.test.ts, timed N times by cpu and wall.
const [dir, n = "5"] = process.argv.slice(2);
const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const FILES: Record<string, string> = Object.fromEntries(Array.from({ length: 16 }, (_, at) => [`/srv/walk${at}.sh`, `cd /${"k".repeat(4000)}\ncd ${"a/../".repeat(50_000)}\n`]));
const read = (path: string) => FILES[path.replace(/^\.\/(?!~)/, "")];
const command = Array.from({ length: 16 }, (_, file) => `bash /srv/walk${file}.sh`).join("; ");
const times: number[] = [];
const wall: number[] = [];
for (let i = 0; i < Number(n); i++) {
	const cpu = process.cpuUsage();
	const from = performance.now();
	judgeWithScripts(command, PROD as never, read);
	wall.push(Math.round(performance.now() - from));
	const used = process.cpuUsage(cpu);
	times.push(Math.round((used.user + used.system) / 1000));
}
console.log(dir, "cpu ms", times.join(" "));
console.log(dir, "wall ms", wall.join(" "));
