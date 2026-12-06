const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"one deep": `bash -c "cat <<EOF\n\\$(${D})\nEOF"`,
	"two deep": `bash -c 'bash -c "cat <<EOF\n\\$(${D})\nEOF"'`,
	"eval eval": `eval 'eval "cat <<EOF\n\\$(${D})\nEOF"'`,
	"case first": "echo ${ case x in x}) echo a;; esac; }; " + D + "; echo }",
	"then case": "echo ${ if true; then case x in x}) echo a;; esac; fi; }; " + D + "; echo }",
	"blank in": "echo ${ case x\n\nin x}) echo a;; esac; }; " + D + "; echo }",
	"name $( )": `cat <<$(x)\nhello\n$(x)\n${D}\n`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, command] of Object.entries(C)) {
		let out: string;
		try { const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never); out = j ? JSON.stringify(j.writes) : "null"; } catch (e) { out = "THREW"; }
		console.log(dir, "|", name, "|", out.slice(0, 150));
	}
}
