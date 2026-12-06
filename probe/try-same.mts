const url = "https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
const bracket = (inside: string) => `: "$(echo case x in y) ; ${inside}; esac)"`;
const sets = (from: number, n: number) => Array.from({ length: n }, (_, i) => `K='curl -o a${from + i} --url'`).join("; ");
const S: Record<string, string> = {
	"curl-split": `${bracket(sets(1, 31))}\nK=curl\n${bracket(`${sets(32, 1)}; curl '--request DELETE' ${url}`)}\n$K --request DELETE ${url}`,
	"http-split": `${bracket(Array.from({ length: 31 }, (_, i) => `K='http --print a${i}'`).join("; "))}\nK=http\n${bracket(`K='http --print a32'; http 'DELETE ${url}'`)}\n$K DELETE ${url}`,
	"plain-split": `: "$(echo case x in y) ; curl '--request DELETE' ${url}; esac)"\ncurl --request DELETE ${url}`,
	"plain-split-first": `curl --request DELETE ${url}\n: "$(echo case x in y) ; curl '--request DELETE' ${url}; esac)"`,
};
for (const dir of process.argv.slice(2)) {
	const { judgeProductionCloud } = await import(`./${dir}/lib/core/internal/guardian/production-cloud-gate.ts`);
	for (const [name, script] of Object.entries(S)) {
		const j = judgeProductionCloud(script, { projects: [{ id: "acme-prod", number: "123456789012" }] } as never);
		console.log(dir, name, j ? JSON.stringify({ writes: j.writes, grave: j.grave }).slice(0, 260) : "null");
	}
}
console.log(S["curl-split"].slice(-420));
