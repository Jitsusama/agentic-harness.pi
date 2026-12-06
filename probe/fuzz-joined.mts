// fuzz-joined.mts COUNT SEED DIR MAIN: commands with a heredoc whose naming a backslash joins to the line below; says each MAIN asks about and DIR lets by (LOST), and each MAIN finds grave and DIR does not (LESS).
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const [count, seed, dir, main] = process.argv.slice(2);
let s = Number(seed) >>> 0;
const rnd = (k: number) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 4294967296) * k); };
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const D = "$";
const DEL = "gcloud projects delete acme-prod";
const J = "\\\n";
const one = (): string => {
	const program = pick(["cat", "bash", "gcloud", "`a`gcloud", `${D}{X}oud`, `${D}(echo gcloud)`, "cat", "sh", "tee out", `"${D}@"`, "env bash"]);
	const op = pick(["<<", "<<-", "<< ", "<<"]);
	const name = pick(["EOF", "'EOF'", '"EOF"', "gcloud", "E", `${D}(x)`, "`a`", "bash", "E\\OF"]);
	const cut = rnd(name.length + 1);
	const named = pick([`${J}${name}`, `${J}${name}`, `${J}${J}${name}`, `${J}  ${name}`, `${name.slice(0, cut)}${J}${name.slice(cut)}`, name, `${J}${DEL}`, `${J}${DEL} #`]);
	const rest = pick(["", "", " projects delete acme-prod", `; ${DEL}`, " | bash", " del.sh", ` ${J}projects delete acme-prod`, " && bash del.sh"]);
	const body = Array.from({ length: rnd(4) }, () => pick([DEL, `${D}(${DEL})`, "it's", "body", "echo hi", "bash del.sh", `\`${DEL}\``, `x ${J}${DEL}`, "\tEOF", `echo "${D}(echo a # (\n)"`])).join("\n");
	const end = pick([name.replace(/['"\\]/g, ""), name, "", "EOF", `\t${name}`]);
	const after = pick(["", DEL, "echo after", `${DEL} # '`, "bash del.sh", `: "${D}(echo case x in y) ; bash del.sh; esac)"`]);
	const before = pick(["", "", "X=gcl\n", "true; ", "echo it's; ", `: ${D}'a'; `]);
	return `${before}${program} ${op}${named}${rest}\n${body}${body ? "\n" : ""}${end}${end ? "\n" : ""}${after}\n`;
};
const [judgeDir, judgeMain] = await Promise.all([dir, main].map(async (d) => (await import(`./${d}/lib/core/internal/guardian/cloud-scripts.ts`)).judgeWithScripts));
let lost = 0, less = 0, asked = 0, grave = 0, more = 0;
const fill: Record<string, string> = { "del.sh": `${DEL}\n` };
const read = (path: string) => fill[path.replace(/^\.\//, "")];
for (let i = 0; i < Number(count); i++) {
	const command = rnd(5) ? one() : `${one()}${one()}`;
	const a = judgeMain(command, PROD as never, read);
	const b = judgeDir(command, PROD as never, read);
	if (a !== null) asked++;
	if (a?.grave.length) grave++;
	if (a === null && b !== null) more++;
	if (a !== null && b === null) { lost++; console.log("LOST", JSON.stringify({ command })); }
	else if (a?.grave.length && !b?.grave.length) { less++; console.log("LESS", JSON.stringify({ command })); }
}
console.log(`commands ${count}, ${main} asks about ${asked} (${grave} grave); ${dir} lets by ${lost} and finds ${less} less than grave; ${dir} asks about ${more} that ${main} lets by`);
