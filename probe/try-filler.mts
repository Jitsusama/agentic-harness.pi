// try-filler.mts DIRS...: files run with words, whose heredoc bodies end as bash ends them.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] } as never;
const FILES: Record<string, string> = {
	"f.sh": "cat <<EOF\nx \\\nEOF\necho '$(gcloud projects delete $1)'\nEOF\n",
	"g.sh": "cat <<EOF\necho '$(gcloud projects delete $1)'\nEOF\n",
	"h.sh": "cat <<EOF\nx \\\nEOF\n$(gcloud projects delete \"$1\")\nEOF\n",
	"k.sh": "cat <<EOF\nx \\\\\\\nEOF\n# $(gcloud projects delete $1)\nEOF\n",
};
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	console.log("==", dir);
	for (const name of Object.keys(FILES)) {
		const read = (path: string) => FILES[path.replace(/^\.\//, "")];
		let j: unknown;
		try { j = judgeWithScripts(`bash ${name} acme-prod`, PROD, read); } catch (e) { j = `THREW ${e}`; }
		console.log("  ", name, j === null ? "null (nothing asked)" : JSON.stringify(j).slice(0, 260));
	}
}
