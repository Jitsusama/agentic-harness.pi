const lines = (count: number, one: (at: number) => string) => Array.from({ length: count }, (_, at) => `${one(at)}\n`).join("");
const PAST = "/srv/" + "x".repeat(300);
const FILES: Record<string, string> = Object.fromEntries(Array.from({ length: 16 }, (_, file) => [`far${file}.sh`, `cd ${PAST}\n${lines(28_000, (at) => `cd f${file}n${at}`)}`]));
const command = Array.from({ length: 16 }, (_, file) => `bash far${file}.sh`).join("; ");
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const times: number[] = [];
	for (let i = 0; i < 4; i++) {
		const from = performance.now();
		judgeWithScripts(command, { projects: [{ id: "acme-prod", number: "111122223333" }] } as never, (path: string) => FILES[path.replace(/^\.\//, "")]);
		times.push(Math.round(performance.now() - from));
	}
	console.log(dir.split("/").pop(), times.join(" "));
}
