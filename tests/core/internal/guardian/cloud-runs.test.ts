import { describe, expect, it } from "vitest";
import {
	ReadBudgetSpent,
	shellCommands,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";

const DELETE = "gcloud projects delete acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** What reading `script` takes from a budget. */
function spent(script: string): number {
	const budget = { left: 1_000_000 };
	shellCommands(script, 0, budget);
	return 1_000_000 - budget.left;
}

// Each row was run under bash 5.3.20 with a stand-in for gcloud: the
// rows read ran the delete, and the rows not read ran none.
describe("a command in braces after a dollar, which bash 5.3 runs", () => {
	it.each([
		["on a plain line", `echo \${ ${DELETE}; }`],
		["after a bar", `echo \${| ${DELETE}; }`],
		["after a tab", `echo \${\t${DELETE}; }`],
		["over lines of its own", `echo \${\n${DELETE}\n}`],
		["in double quotes", `echo "\${ ${DELETE}; }"`],
		["in a heredoc's body", `cat <<EOF\n\${ ${DELETE}; }\nEOF`],
		["in a default", `echo \${X:-\${ ${DELETE}; }}`],
		["past a brace that closes nothing", `echo "\${ echo }; ${DELETE}; }"`],
		["past braces inside it", `echo "\${ { echo a; }; ${DELETE}; }"`],
		["past a brace that ends a word", `echo "\${ x}; ${DELETE}; }"`],
		["past a brace in quotes", `echo "\${ echo '}'; ${DELETE}; }"`],
		["past a brace a backslash keeps", `echo "\${ echo \\}; ${DELETE}; }"`],
		["a line below its dollar", `echo "$\\\n{ ${DELETE}; }"`],
		["a line below its brace", `echo "\${\\\n ${DELETE}; }"`],
		["in a script it hands a shell", `echo "\${ bash -c '${DELETE}'; }"`],
	])("is read: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["what follows its closing brace", `echo "\${ echo a; } ${DELETE}; }"`],
		[
			"what follows it past an opening brace in quotes",
			`echo "\${ echo '{'; } ${DELETE}; }"`,
		],
		["a default that opens with no blank", `echo "\${X:-${DELETE}; }"`],
		["a bracket where a blank must stand", `echo "\${(${DELETE}); }"`],
	])("is not read as one: %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	it("has its end found past the deepest reading, for what follows it", () => {
		const deep = `${"$(".repeat(8)}echo "\${ :; }"; ${DELETE}${")".repeat(8)}`;

		expect(commands(`echo ${deep}`)).toContain(DELETE);
	});

	it("is paid for by what is read of it", () => {
		const script = "echo ${ date; } more";
		const cost = spent(script);

		// The script, then `date; ` to its brace, and one for each.
		expect(cost).toBe(script.length + 1 + "date; ".length + 1);
		expect(() => shellCommands(script, 0, { left: cost - 1 })).toThrow(
			ReadBudgetSpent,
		);
	});
});

describe("a dollar a line above its bracket, which bash joins", () => {
	it.each([
		["on a plain line", `echo $\\\n(${DELETE})`],
		["in double quotes", `echo "$\\\n(${DELETE})"`],
		["in a default", `echo \${X:-$\\\n(${DELETE})}`],
		["two lines above", `echo $\\\n\\\n(${DELETE})`],
		[
			"in a body a shell is fed as written",
			`bash <<'EOF'\n$\\\n(${DELETE})\nEOF`,
		],
	])("is read with it: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it("is no substitution in single quotes", () => {
		expect(commands(`echo '$\\\n(${DELETE})'`)).not.toContain(DELETE);
	});
});

describe("a backtick pair, read as bash hands its inside on", () => {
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
	])("runs %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["a substitution a kept backslash keeps", `echo \`echo \\\\$(${DELETE})\``],
		[
			"a call between double quotes it leaves, on a plain line",
			`echo \`echo \\"'\\"; ${DELETE}; echo \\"'\\"\``,
		],
		[
			"a call between double quotes it leaves, in a heredoc's body",
			`cat <<EOF\n\`echo \\"'\\"; ${DELETE}; echo \\"'\\"\`\nEOF`,
		],
	])("runs no %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});
});

describe("a substitution's end, found as bash finds it", () => {
	it.each([
		[
			"a case's pattern, in a heredoc's body",
			`cat <<EOF\n$(case x in x) ${DELETE};; esac)\nEOF`,
		],
		[
			"a case's pattern, in double quotes",
			`echo "$(case x in x) ${DELETE};; esac)"`,
		],
		[
			"a case's pattern, in a default",
			`echo \${X:-$(case x in x) ${DELETE};; esac)}`,
		],
		[
			"a case's second pattern",
			`echo "$(case x in y) :;; x) ${DELETE};; esac)"`,
		],
		[
			"a case inside a case",
			`echo "$(case x in x) case y in y) ${DELETE};; esac;; esac)"`,
		],
		["a comment's bracket", `cat <<EOF\n$(# )\n${DELETE}\n)\nEOF`],
		["a comment's bracket, in double quotes", `echo "$(: # )\n${DELETE}\n)"`],
	])("is past %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["the case's own end", `echo "$(case x in x) :;; esac) ${DELETE}"`],
		["a pattern in brackets", `echo "$(case x in (x) :;; esac) ${DELETE})"`],
		["a # inside a word", `echo "$(echo a#b) ${DELETE}\n)"`],
		[
			"a word that only ends as case does",
			`echo "$(echo suitcase x in y) ${DELETE})"`,
		],
	])("is not past %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});
});
