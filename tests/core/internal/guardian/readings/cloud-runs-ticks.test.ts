import { describe, expect, it } from "vitest";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";

const DELETE = "gcloud projects delete acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

// Each row was run under bash 5.3.20 with a stand-in for gcloud: the
// rows read ran the delete, and the rows not read ran none.
describe("a backtick pair, read as it stands and as bash hands it on", () => {
	it.each([
		["a pair inside it", `echo \`echo \\\`${DELETE}\\\`\``],
		["a pair inside it, in double quotes", `echo "\`echo \\\`${DELETE}\\\`\`"`],
		[
			"a pair inside the pair inside it",
			`echo \`echo \\\`echo \\\\\\\`${DELETE}\\\\\\\`\\\`\``,
		],
		[
			"a pair inside it, in a heredoc's body",
			`cat <<EOF\n\`echo \\\`${DELETE}\\\`\`\nEOF`,
		],
		[
			"a pair inside it, in a default",
			`echo \${X:-\`echo \\\`${DELETE}\\\`\`}`,
		],
		[
			"a substitution past a backslash it takes off",
			`echo \`echo \\$(${DELETE})\``,
		],
		[
			"a call past double quotes it frees, in double quotes",
			`echo "\`echo \\"'\\"; ${DELETE}; echo \\"'\\"\`"`,
		],
		[
			"a call between double quotes it leaves, past a default's quoted quote",
			`echo \${X:-'"'\`echo \\"; ${DELETE}; echo \\"\`}`,
		],
		[
			"a call between double quotes it leaves, in a default in double quotes",
			`echo "\${X:-\`echo \\"; ${DELETE}; echo \\"\`}"`,
		],
		[
			"a call between double quotes it leaves, in a default in a default's",
			`echo \${X:-"\${Y:-\`echo \\"; ${DELETE}; echo \\"\`}"}`,
		],
		[
			"a call past double quotes it frees, in a default's double quotes",
			`echo \${X:-"\`echo \\"'\\"; ${DELETE}; echo \\"'\\"\`"}`,
		],
		[
			"a call only the handing on outside double quotes shows",
			`echo \`echo \\\\"; : \\"; ${DELETE}; : \\"; echo \\\\"\``,
		],
		[
			"a call in a default's double quotes, past a quoted quote",
			`echo \${X:-'"' "\`echo \\\\\\"; ${DELETE}; echo \\\\\\"\`"}`,
		],
		[
			"a call in a default's double quotes in double quotes, as it stands",
			`echo "\${X:-"\`echo \\\\\\'; ${DELETE}; echo \\\\\\'\`"}"`,
		],
	])("runs %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Which way bash hands a pair on is a guess wherever a default
	// stands about it, so each way is read and one bash runs none of
	// may be found: where every way says the same, it is said once.
	it("is read once where each way says the same", () => {
		const script = `echo \`${DELETE} # a \\\\ b\``;

		expect(commands(script).filter((one) => one === DELETE)).toHaveLength(1);
	});
});
