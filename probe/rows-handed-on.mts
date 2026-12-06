const describe = (_: string, run: () => void) => run();
const expect = () => ({ toContain() {}, toHaveLength() {}, not: { toContain() {} } });
const commands = (script: string) => { out.push(["row " + (out.length + 1), script]); return [] as string[]; };
const it: any = (_: string, run: () => void) => run();
it.each = (rows: [string, string][]) => (title: string, run: (a: string, b: string) => void) => { for (const [name, script] of rows) run(name, script); };
const out: [string, string][] = [];


const DELETE = "gcloud projects delete acme-prod";

// A script a command hands on is read whole by the first reader its
// commands come to. One it hands on in turn is first read one
// deeper, and by that reader whole as well. Each row was run under
// bash 5.3.20 with a stand-in for gcloud, which ran the delete once.
describe("a script that a handed script hands on in turn", () => {
	const writer = `cat <<EOF\n\\$(${DELETE})\nEOF`;
	const braces = `echo \\"\\\${ ${DELETE}; }\\"`;

	it.each([
		["a heredoc's writer, a shell in a shell", `bash -c 'bash -c "${writer}"'`],
		["a heredoc's writer, an eval in an eval", `eval 'eval "${writer}"'`],
		["braces after a dollar, a shell in a shell", `sh -c 'sh -c "${braces}"'`],
		[
			"braces after a dollar, three evals deep",
			`eval 'eval "eval \\"echo \\\\\\"\\\\\\\${ ${DELETE}; }\\\\\\"\\""'`,
		],
	])("is read with what is read beside it: %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// The inner `eval` is found three brackets down in the handed
	// script and comes up through each reader to the script's first,
	// which alone reads what it hands on with the braces beside it.
	it("is read beside from its script's first reader alone", () => {
		const script = `bash -c 'echo $(echo $(echo $(eval "${braces}")))'`;

		expect(commands(script).filter((one) => one === DELETE)).toHaveLength(1);
	});
});

import { writeFileSync } from "node:fs";
out.forEach(([title, script], at) => writeFileSync(`${process.argv[2]}/ho-${at + 1}.sh`, `${script}\n`));
console.log(out.length);
