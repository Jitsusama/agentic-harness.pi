// row-decoy.mts DIR: HBZALA's row of 05:34Z. Decoys a $( ) guess reads as runs, then a trap's script.
const [dir] = process.argv.slice(2);
const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const show = (found: unknown) => { const f = found as { grave?: string[]; unread?: string[]; scripts?: string[] } | null; return f === null ? "null" : `grave ${JSON.stringify(f.grave)} unread ${JSON.stringify(f.unread)} scripts ${f.scripts?.length}`; };
for (const n of [4, 13, 14, 15, 16, 20]) {
	const decoys = Array.from({ length: n }, (_, i) => `bash a${i}.sh`).join("; ");
	const files: Record<string, string> = { "run.sh": "trap 'bash del.sh' EXIT\n", "del.sh": "gcloud projects delete acme-prod\n" };
	for (let i = 0; i < n; i++) files[`a${i}.sh`] = "echo hi\n";
	const read = (path: string) => files[path.replace(/^\.\/(?!~)/, "")];
	const forms: Record<string, string> = {
		file: `: "$(echo case x in y) ; ${decoys}; esac)"\nbash run.sh\n`,
		semi: `: "$(echo case x in y) ; ${decoys}; esac)"; bash run.sh\n`,
		here: `cat <<EOF\n$(echo case x in y) ; ${decoys}; esac)\nEOF\nbash run.sh\n`,
		plain: `echo "${decoys}"\nbash run.sh\n`,
		real: `${decoys}\nbash del.sh\n`,
	};
	for (const [name, text] of Object.entries(forms)) {
		files["e.sh"] = text;
		console.log(dir, n, name, "as file:", show(judgeWithScripts("bash e.sh", PROD as never, read)), "| as command:", show(judgeWithScripts(text, PROD as never, read)));
	}
}
