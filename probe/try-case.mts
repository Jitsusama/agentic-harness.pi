const D = "gcloud projects delete acme-prod";
const C: Record<string, string> = {
	"case first": "echo ${ case x in x}) :;; esac; " + D + "; }",
	"then case": "echo ${ if true; then case x in x}) :;; esac; fi; " + D + "; }",
	"do case": "echo ${ for i in 1; do case x in x}) :;; esac; done; " + D + "; }",
	"brace case": "echo ${ { case x in x}) :;; esac; }; " + D + "; }",
	"bang case": "echo ${ ! case x in x}) :;; esac; " + D + "; }",
	"blank in": "echo ${ case x\n\nin x}) :;; esac; " + D + "; }",
};
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, command] of Object.entries(C)) {
		const j = judgeProductionCloud(command, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir, "|", name, "|", j ? JSON.stringify(j.writes).slice(0, 120) : "null");
	}
}
