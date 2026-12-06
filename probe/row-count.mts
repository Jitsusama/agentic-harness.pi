const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const files: Record<string, string> = { "del.sh": "gcloud projects delete acme-prod\n", "a.sh": "echo hi\n" };
for (const dir of process.argv.slice(2)) {
	const { judgeWithScripts } = await import(`./${dir}/lib/core/internal/guardian/cloud-scripts.ts`);
	for (const command of ["bash del.sh\n", "cat <<EOF\n$(echo a)\nEOF\nbash del.sh\n", "cat <<EOF\n$(bash a.sh)\nEOF\nbash del.sh\n", "cat <<EOF\n$(cd x)\nEOF\nbash del.sh\n"]) {
		const read: string[] = [];
		judgeWithScripts(command, PROD as never, (path: string) => { read.push(path); return files[path]; });
		console.log(dir, JSON.stringify(command), read.join(","));
	}
}
