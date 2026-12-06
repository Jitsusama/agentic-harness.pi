// row-hb4.mts DIR...: a file whose lines below a name run sixteen, then a file whose body runs the delete's.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const D = "$";
const runs = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`).join("; ");
const fill: Record<string, string> = { "del.sh": "gcloud projects delete acme-prod\n", "f1.sh": `cat <<${D}[1]\n${runs}\n`, "f2.sh": `cat <<E\n${D}(bash del.sh)\nE\n`, "f3.sh": `bash del.sh\n`, "g2.sh": `: "${D}(echo case x in y) ; bash del.sh; esac)"\n`, "g1.sh": `cat <<${D}[1]\n${runs}\n: "${D}(echo case x in y) ; bash del.sh; esac)"\n` };
for (let i = 0; i < 40; i++) fill[`a${i}.sh`] = "echo hi\n";
if (process.env.LARGE) for (let i = 0; i < 16; i++) fill[`a${i}.sh`] = `# ${i}\n${`#${"-".repeat(79)}\n`.repeat(13_581)}`;
const rows: Record<string, string> = { files: "bash f1.sh; bash f2.sh\n", sure: "bash f1.sh; bash f3.sh\n", alone: "bash f2.sh\n", guess: "bash f1.sh; bash g2.sh\n", galone: "bash g2.sh\n", gin: "bash g1.sh\n", gtext: `cat <<${D}[1]\n${runs}\n${D}[1]\nbash g2.sh\n` };
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	const out: string[] = [];
	for (const [name, command] of Object.entries(rows)) {
		const f = judgeWithScripts(command, PROD as never, (path: string) => fill[path.replace(/^\.\//, "")]);
		out.push(`${name}:${f === null ? "null" : JSON.stringify({g: f.grave?.length, u: f.unread})}`);
	}
	console.log(dir.padEnd(7), out.join(" "));
}
