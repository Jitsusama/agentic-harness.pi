import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	ReadBudgetSpent,
	shellCommands,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { nonePast } from "../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up project: which projects are production is the person's
// to say, in their own settings, never in this package.
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const DELETE = "gcloud projects delete acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** What reading `script` takes from a budget. */
function spent(script: string): number {
	const budget = { left: 10_000_000 };
	shellCommands(script, 0, budget);
	return 10_000_000 - budget.left;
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
		["a line below its dollar, on a plain line", `echo $\\\n{ ${DELETE}; }`],
		[
			"past a group after then",
			`echo "\${ if :; then { :; }; fi; ${DELETE}; }"`,
		],
		[
			"past a group after do",
			`echo "\${ while :; do { break; }; done; ${DELETE}; }"`,
		],
		["past a group after a bang", `echo "\${ ! { false; }; ${DELETE}; }"`],
		["past a group in a group", `echo "\${ { { :; }; }; ${DELETE}; }"`],
		["past a function's group", `echo "\${ function f { :; }; ${DELETE}; }"`],
		["past a brace after a quoted fi", `echo "\${ 'fi' }; ${DELETE}; }"`],
		[
			"past a group after else",
			`echo "\${ if false; then :; else { :; }; fi; ${DELETE}; }"`,
		],
		[
			"past a group after elif",
			`echo "\${ if false; then :; elif { :; }; then :; fi; ${DELETE}; }"`,
		],
		["past a group after if", `echo "\${ if { :; }; then :; fi; ${DELETE}; }"`],
		[
			"past a brace that is a case's pattern",
			`x=}; echo "\${ case $x in a) :;; }) ${DELETE};; esac; }"`,
		],
		[
			"past one that is its first pattern, a line below",
			`x=}; echo "\${ case $x in\n}) ${DELETE};; esac; }"`,
		],
		[
			"past one a bar stands before",
			`x=}; echo "\${ case $x in a|}) ${DELETE};; esac; }"`,
		],
		[
			"past one in brackets",
			`x=}; echo "\${ case $x in (}) ${DELETE};; esac; }"`,
		],
		[
			"past one after a pattern that falls through",
			`x=}; echo "\${ case $x in a) :;& }) ${DELETE};; esac; }"`,
		],
		[
			"past one after a case inside the case",
			`x=}; echo "\${ case $x in a) case b in b) :;; esac;; }) ${DELETE};; esac; }"`,
		],
		[
			"past one after an esac a backslash makes a command",
			`x=}; echo "\${ \\esac; case $x in a) :;; }) ${DELETE};; esac; }"`,
		],
		[
			"past one a line below an in that stands a line below its case",
			`x=}; echo "\${ case $x\nin\n}) ${DELETE};; esac; }"`,
		],
		[
			"past one after a quoted esac, which is a command",
			`x=}; echo "\${ case $x in a) 'esac';; }) ${DELETE};; esac; }"`,
		],
		[
			"past one after an esac that is an argument",
			`x=}; echo "\${ case $x in a) echo esac;; }) ${DELETE};; esac; }"`,
		],
		[
			"past one of a case whose in stands a line below",
			`x=}; echo "\${ case $x\nin }) ${DELETE};; esac; }"`,
		],
		[
			"past a group after while",
			`echo "\${ while { false; }; do :; done; ${DELETE}; }"`,
		],
		[
			"past a group after until",
			`echo "\${ until { :; }; do :; done; ${DELETE}; }"`,
		],
		["past a group after time", `echo "\${ time { :; }; ${DELETE}; }"`],
		["past a group after coproc", `echo "\${ coproc { :; }; ${DELETE}; }"`],
		["past a named coproc's group", `echo "\${ coproc c { :; }; ${DELETE}; }"`],
		[
			"after one a done ends, and an apostrophe",
			`echo "\${ for i in 1; do :; done } it's \${ ${DELETE}; }"`,
		],
		[
			"after one an esac ends, and an apostrophe",
			`echo "\${ case x in x) :;; esac } it's \${ ${DELETE}; }"`,
		],
		[
			"after one two closing words end, and an apostrophe",
			`cat <<EOF\n\${ if :; then if :; then :; fi fi } it's \${ ${DELETE}; }\nEOF`,
		],
		[
			"after one a test ends, and an apostrophe",
			`echo "\${ [[ -n x ]] } it's \${ ${DELETE}; }"`,
		],
		["a line below its brace", `echo "\${\\\n ${DELETE}; }"`],
		["in a script it hands a shell", `echo "\${ bash -c '${DELETE}'; }"`],
		[
			"after one a fi ends, and an apostrophe",
			`echo "\${ if :; then :; fi } it's \${ ${DELETE}; }"`,
		],
		[
			"after one a brace is an argument of, and an apostrophe",
			`echo "\${ echo {; } it's \${ ${DELETE}; }"`,
		],
		[
			"after one whose function echoes a brace, and an apostrophe",
			`echo "\${ function f { echo {; }; } it's \${ ${DELETE}; }"`,
		],
		[
			"after one a quoted then is the command of, and an apostrophe",
			`echo "\${ 'then' {; } it's \${ ${DELETE}; }"`,
		],
		[
			"after one a redirection names a brace in, and an apostrophe",
			`echo "\${ >{; } it's \${ ${DELETE}; }"`,
		],
		[
			"after one a quoted brace starts, and an apostrophe",
			`echo "\${ '{'; } it's \${ ${DELETE}; }"`,
		],
		[
			"past a function's group in a later command",
			`echo "\${ :; function f { :; }; ${DELETE}; }"`,
		],
		["in a substitution inside it", `echo \${ echo $(${DELETE}); }`],
		["past a brace a test holds", `echo "\${ [[ -n } ]]; ${DELETE}; }"`],
		[
			"past a brace after a quoted test's end",
			`echo "\${ '[[' -n x ]] }; ${DELETE}; }"`,
		],
	])("is read: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["what follows its closing brace", `echo "\${ echo a; } ${DELETE}; }"`],
		[
			"what follows it past an opening brace in quotes",
			`echo "\${ echo '{'; } ${DELETE}; }"`,
		],
		[
			"what follows it past a quoted function's brace",
			`echo "\${ 'function' f { }; :; }; ${DELETE}; }"`,
		],
		["a bracket where a blank must stand", `echo "\${(${DELETE}); }"`],
		[
			"what follows it past a quoted case",
			`echo "\${ 'case' x in; }; ${DELETE}; }"`,
		],
		[
			"what follows it past a case's end",
			`echo "\${ case x in x) :;; esac; } ${DELETE}; }"`,
		],
		[
			"what follows it past an opening brace that is a pattern",
			`x={; echo "\${ case $x in a) :;; {) :;; esac; } ${DELETE}; }"`,
		],
	])("is not read as one: %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	// The braced reader's end is a guess, so its commands stand beside
	// what the text was always read for and the text is read on as it
	// was: each row ran the delete under bash 5.3.20.
	it.each([
		["past a fi", `echo "\${ if true; then echo a; fi }"; ${DELETE}`],
		["past a brace that is an argument", `echo "\${ echo {; }"; ${DELETE}`],
		["past a case", `echo "\${ case x in x) echo a;; esac }"; ${DELETE}`],
		[
			"past an apostrophe a backslash keeps, which the reader runs on from",
			`echo "\${ echo $'it\\'s'; }"; ${DELETE}`,
		],
		[
			"past the deepest reading",
			`echo ${"$(".repeat(8)}echo "\${ :; }"; ${DELETE}${")".repeat(8)}`,
		],
	])("leaves what follows it read: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["past a brace a redirection names", `echo "\${ >}; ${DELETE}; }"`],
		["past braces inside it, on a plain line", `echo \${ { :; }; ${DELETE}; }`],
		["after an echo of fi", `echo "\${ echo fi }; ${DELETE}; }"`],
		["after an echo of ]]", `echo "\${ echo ]] }; ${DELETE}; }"`],
		["inside another, in double quotes", `echo "\${ echo \${ ${DELETE}; }; }"`],
		[
			"inside another, in a body",
			`cat <<EOF\n\${ echo \${ ${DELETE}; }; }\nEOF`,
		],
	])("is counted once: %s", (_where, script) => {
		expect(commands(script).filter((one) => one === DELETE)).toHaveLength(1);
	});

	// Bash refuses the line, so nothing runs: read on, it only asks.
	it("reads on past an esac that ends no case", () => {
		const script = `x=}; echo "\${ esac; case $x in a) :;; }) ${DELETE};; esac; }"`;

		expect(commands(script)).toContain(DELETE);
	});

	it("leaves a default that opens with no blank one word", () => {
		expect(commands(`echo "\${X:-${DELETE}; }"`)).toHaveLength(1);
	});

	it("is read no deeper than the rest is", () => {
		const nested = (deep: number) =>
			`echo ${"${ ".repeat(deep)}${DELETE}${"; }".repeat(deep)}`;

		expect(commands(nested(8))).toContain(DELETE);
		expect(commands(nested(9))).not.toContain(DELETE);
	});

	it("is paid for once where one stands inside another", () => {
		const inner = "date; ";
		const outer = `echo \${ ${inner}}; `;
		const script = `echo \${ ${outer}} more`;

		// The script, the outer's commands and the inner's, and one each.
		expect(spent(script)).toBe(
			script.length + 1 + outer.length + 1 + inner.length + 1,
		);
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

	// The text was always read on as words past such a dollar, so
	// what it runs is read beside them and the words are read on:
	// each row ran the delete under bash 5.3.20.
	it.each([
		[
			"past an apostrophe in its comment, in double quotes",
			`echo "$\\\n(echo hi # it's\n)"; ${DELETE}`,
		],
		[
			"past a bracket in its comment, in a default",
			`echo \${X:-$\\\n(echo # (\n) # $(${DELETE})}`,
		],
		["in a default's single quotes", `echo \${X:-'$\\\n(' $(${DELETE}) ')'}`],
		[
			"at the deepest reading",
			`echo ${"$(".repeat(8)}echo $\\\n(x; ${DELETE})${")".repeat(8)}`,
		],
	])("leaves what follows it read: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});
});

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

// Bash reads the inside of a `$( )` as commands, so a bracket in a
// comment or after a case's pattern closes nothing to it. Where that
// is can only be guessed, so what lies past such a bracket is read
// beside the rest, and the text is read on from where it always was.
describe("what a substitution holds past a bracket that closes nothing", () => {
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
		[
			"a case whose in is a line below",
			`echo "$(case x\nin x) ${DELETE};; esac)"`,
		],
		[
			"a case past an esac that is an argument",
			`echo "$(case x in y) echo esac;; x) ${DELETE};; esac)"`,
		],
		[
			"a case past a pattern that starts as esac does",
			`echo "$(case esacs in y) :;; esacs) ${DELETE};; esac)"`,
		],
		[
			"a case's pattern past a case inside it",
			`echo "$(case z in x) case y in y) :;; esac;; z) ${DELETE};; esac)"`,
		],
		[
			"a case's pattern past lines that end in no semicolon",
			`echo "$(case x in y) :\n;;\nx) ${DELETE}\nesac)"`,
		],
		[
			"a case's pattern in a word after one whose default holds a #",
			`echo "$(echo \${x:- #a})" "b #" "$(case x in x) ${DELETE};; esac)"`,
		],
		[
			"a case's pattern in a word after one whose backtick pair holds a #",
			`echo "$(echo \`echo a #b\`)" "b #" "$(case x in x) ${DELETE};; esac)"`,
		],
		[
			"a comment's bracket after a default's # in the same word",
			`echo "$(echo \${x:- #a}) it's $(: # )\n${DELETE}\n)"`,
		],
		[
			"a case's pattern in a part past one that held a comment's bracket",
			`echo $(: $(echo "$(# )\n)" a)) $(: $(echo "$(case x in x) ${DELETE};; esac)"))`,
		],
		[
			"a case's pattern in a braced command, past its brace",
			`echo "$(echo \${ case x in x}) :;; esac; ${DELETE}; })"`,
		],
		[
			"a case's pattern in a braced command a bar opens",
			`echo "$(echo \${| case x in x}) :;; esac; ${DELETE}; })"`,
		],
		[
			"a case's pattern in a braced command a tab opens",
			`echo "$(echo \${\tcase x in x}) :;; esac; ${DELETE}; })"`,
		],
		[
			"a case's pattern in a braced command a newline opens",
			`cat <<EOF\n$(echo \${\ncase x in x}) :;; esac; ${DELETE}; })\nEOF`,
		],
		["a comment's bracket", `cat <<EOF\n$(# )\n${DELETE}\n)\nEOF`],
		["a comment's bracket, in double quotes", `echo "$(: # )\n${DELETE}\n)"`],
	])("is read: %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["the case's own end", `echo "$(case x in x) :;; esac) ${DELETE}"`],
		["a pattern in brackets", `echo "$(case x in (x) :;; esac) ${DELETE})"`],
		["a # inside a word", `echo "$(echo a#b) ${DELETE}\n)"`],
		[
			"a word case in a default",
			`echo "$(echo \${x:- case y in z}) ${DELETE})"`,
		],
		[
			"a braced command whose case has ended",
			`echo "$(echo \${ case x in x}) :;; esac; }) ${DELETE}"`,
		],
		[
			"a word that only starts as case does",
			`echo "$(echo cases x in y) ${DELETE})"`,
		],
		[
			"a word that only ends as case does",
			`echo "$(echo suitcase x in y) ${DELETE})"`,
		],
	])("is not read past %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	it.each([
		["a # in a default", `echo "$(echo \${x:- #a})"; ${DELETE}`],
		["a # in a backtick pair", `echo "$(echo \`echo a #b\`)"; ${DELETE}`],
		["a word case", `echo "$(echo case x in y)"; ${DELETE}`],
		[
			"a # in a heredoc inside it",
			`echo "$(cat <<'EOF'\nfix (closes #12)\nEOF\n)" && ${DELETE}`,
		],
		[
			"a word case, in a heredoc's body",
			`cat <<EOF\n$(echo case x in y) it's $(${DELETE})\nEOF`,
		],
	])("leaves what follows it read, past %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it("is read once past two comments' brackets, one inside the other", () => {
		const script = `echo "$(: # x)\n$(: # y)\n${DELETE}\n)\n)"`;

		expect(commands(script).filter((one) => one === DELETE)).toHaveLength(1);
	});
});

// A reading beside may run past the end of what it stands in, so how
// far each has got is kept for the whole script by the depth it was
// read from, whichever reader comes to a stretch: a line repeated
// once took as many readings as lines, a hundred times over, and one
// that mixes the readings took three to the power of the depth.
describe("the readings beside a script's own", () => {
	const braces = `\${ "$(case x in x)"; }\n`;
	const scripts: [string, (count: number) => string][] = [
		["a comment's bracket in each quoted word", `"$(# )" #"\n`],
		["a case in each quoted word", `"$(case x in x)"" #"\n`],
		["an unclosed brace in each quoted word", `"\${ x" #"\n`],
		["a joined dollar on each line", "$\\\n(x\n"],
		["a joined dollar in each quoted word", `"$\\\n(x" #"\n`],
		["braces that hold a case, word after word", `"\${ "$(case x in x)"; }" `],
		["a bracket and a brace on each line", `"$(# )" "\${ x" #"\n`],
		["all three on each line", `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n`],
		["a joined dollar in joined braces", "$\\\n{ $\\\n(x; }\n"],
	].map(([what, line]): [string, (count: number) => string] => [
		what ?? "",
		(count) => (line ?? "").repeat(count),
	]);
	scripts.push(
		[
			"braces that hold a case, line after line of one body",
			(count) => `cat <<EOF\n${braces.repeat(count)}EOF\n`,
		],
		[
			"a case in each quoted word of one default",
			(count) => `echo \${X:-${`"$(case x in x)" `.repeat(count)}}\n`,
		],
	);

	it.each(scripts)(
		"cost twice as much for twice the script: %s",
		(_what, script) => {
			const one = spent(script(150));

			expect(spent(script(300))).toBeLessThan(2.5 * one);
		},
	);

	it.each(scripts)(
		"cost the script forty times over at most: %s",
		(_what, script) => {
			expect(spent(script(300))).toBeLessThan(40 * script(300).length);
		},
	);

	// A part stands where it was cut from, and the record is the
	// whole script's: kept by a part's own places, or anew for each
	// part, a script cost thousands of times its length.
	const three = `$\\\n(x\n"$(# )" #"\n$\\\n{ x\n`;
	const parts: [string, string][] = [
		[
			"in brackets below a long line",
			`: ${"x".repeat(3000)}\n(${three.repeat(100)})`,
		],
		["past a substitution opened on each line", `$(${three}`.repeat(100)],
		["past brackets opened on each line", `(${three}`.repeat(100)],
	];

	it.each(parts)(
		"cost the script two hundred times over at most: %s",
		(_where, script) => {
			expect(spent(script)).toBeLessThan(200 * script.length);
		},
	);

	// A text that is no part of the script, a heredoc's body, a
	// backtick pair as bash hands it on or a script a command hands
	// on, is known by its words, and what it was read as from one
	// depth is said again where it is met: read anew by each reader
	// that came to it, eight of them one inside the other cost five
	// hundred times the script, and five thousand where each body
	// was fed to a shell or each script was sent down a pipe too.
	const bodies = (shell: string) => {
		const opens = Array.from(
			{ length: 8 },
			(_, nth) => `${shell} <<E${nth}\n\${ $(# )\n`,
		);
		return `${opens.join("")}: ${"x".repeat(5000)}\n`;
	};
	const pairs = Array.from({ length: 8 }).reduce<string>(
		(inside) => `"\`\\" \\" ${inside.replace(/[\\`$]/g, "\\$&")}\`"`,
		"x ".repeat(2500),
	);
	const sent = (words: number, last = "") =>
		Array.from({ length: 8 }).reduce<string>(
			(inside) => `eval "${inside.replace(/[\\"$`]/g, "\\$&")}" | sh`,
			`${"x ".repeat(words)}${last}`,
		);
	// Each way of handing a pair on halves the backslashes before a
	// quote its own way, so no two of the 765 texts read here are
	// worded alike and none is said again: measured at 225 times.
	const slashes = (count: number) => "\\".repeat(count);
	const ladder = Array.from({ length: 8 }).reduceRight<string>(
		(inside, _, nth) =>
			`${slashes(2 ** nth - 1)}\`${inside}${slashes(2 ** nth - 1)}\``,
		`${"x ".repeat(3000)}${Array.from({ length: 127 }, (_, nth) => `${slashes(nth + 1)}" `).join("")}`,
	);
	const texts: [string, string, number][] = [
		["a heredoc in each body", bodies("cat"), 60],
		["a heredoc a shell is fed in each body", bodies("bash"), 200],
		["a backtick pair in each pair", pairs, 60],
		[
			"a pair in each pair, each way wording the next anew",
			`echo "${ladder}"`,
			300,
		],
		["a script handed on and sent down a pipe in each", sent(1000), 100],
	];

	it.each(texts)(
		"cost eight texts one inside the other a set number of times: %s",
		(_what, script, times) => {
			expect(spent(script)).toBeLessThan(times * script.length);
		},
	);

	// What is kept is kept by the depth it was read from: nine deep
	// the last script is left unread, and the same words two deep
	// are read whatever was kept of them there.
	it("say a text again only as it was read from the same depth", () => {
		const handed = (script: string) =>
			`eval "${script.replace(/[\\"$`]/g, "\\$&")}"`;
		const deep = Array.from({ length: 9 }).reduce<string>(handed, DELETE);

		expect(commands(deep)).not.toContain(DELETE);
		expect(commands(`${deep}\n${handed(handed(DELETE))}`)).toContain(DELETE);
	});

	// A command is passed up to each reader above the one that found
	// it, and each looks through its words for a script it hands on:
	// one that hands none on is looked through once. One that does
	// is read from each, as it always was: nine deep where it was
	// found, its script is left, and from the reader above it is not.
	it("read what a command hands on from each reader it is passed to", () => {
		const within = (inside: string) => `$(${inside})`;
		const deep = Array.from({ length: 8 }).reduce<string>(
			within,
			`eval "${DELETE}"`,
		);

		expect(commands(deep)).toContain(DELETE);
	});

	it("look once through the words of a command that hands nothing on", () => {
		const script = sent(40_000);
		const from = performance.now();
		const found = shellCommands(script, 0, { left: 100 * script.length });

		expect(performance.now() - from).toBeLessThan(2_000);
		expect(found.map((one) => one.words.length)).toContain(40_000);
	});

	// A command that hands nothing on is kept for the readers above
	// the one that found it, which look through it no more. The first
	// reader has none above, and keeping each of a file's commands
	// there cost a tenth of its reading.
	it("keep a command that hands nothing on for a reader above alone", () => {
		const past = nonePast();
		const found = shellCommands(
			"echo a; echo $(echo b)",
			0,
			undefined,
			undefined,
			past,
		);

		expect(found.map((one) => one.words.map((w) => w.text).join(" "))).toEqual([
			"echo a",
			"echo b",
			"echo $(…)",
		]);
		expect(found.map((one) => past.plain.has(one))).toEqual([
			false,
			true,
			false,
		]);
	});

	// A text said again is said by the same commands, so the guard
	// looks once through one that holds no call and works out once
	// what one runs: without either, this took four to thirteen
	// seconds. The innermost text ends in a delete, which bash 5.3.20
	// runs, so a guard quick for having read nothing fails each row.
	it("have a command they say again looked through once for a call", () => {
		const script = sent(40_000, `; ${DELETE}`);
		const from = performance.now();
		const found = judgeProductionCloud(script, { projects: PROJECTS });

		expect(performance.now() - from).toBeLessThan(2_000);
		expect(found?.writes).toContain(DELETE);
	});

	it("have what a command they say again runs worked out once", () => {
		const script = sent(40_000, `; ${DELETE}`);
		const from = performance.now();
		const found = judgeWithScripts(
			script,
			{ projects: PROJECTS },
			() => undefined,
		);

		expect(performance.now() - from).toBeLessThan(2_000);
		expect(found?.writes).toContain(DELETE);
	});

	it.each([
		["a substitution", "echo $(echo a)"],
		["a substitution in double quotes", 'echo "$(echo a)"'],
		["braces that hold no command", 'echo "${ }"'],
	])(
		"read a text once where nothing is read beside it: %s",
		(_what, script) => {
			const budget = { left: 1_000 };
			const [reading] = shellReadings(script, budget);

			expect(1_000 - budget.left).toBe(spent(script));
			expect(reading?.all).toBe(reading?.own);
		},
	);

	it.each([
		["a script handed on", `eval 'echo a'\neval 'echo a'`, true],
		["what a heredoc's writer runs", "cat <<A\n$(x)\nA\n".repeat(2), true],
		["no text", `eval 'echo a'\ncat <<A\n$(x)\nA\neval 'echo b'`, false],
	])("tell where a text was said again: %s", (_what, script, again) => {
		expect(shellReadings(script).map((one) => one.again)).toEqual([again]);
	});

	it("pay for each command of a text said again", () => {
		const line = `eval "${"a;".repeat(1000)}"\n`;
		const many = line.repeat(50);

		expect(spent(many) - many.length - spent(line)).toBeGreaterThan(40_000);
	});

	it("pay for each command a heredoc's writer ran, said again", () => {
		const body = `cat <<EOF\n$(${"a;".repeat(1000)})\nEOF\n`;
		const many = body.repeat(50);

		expect(spent(many) - many.length - spent(body)).toBeGreaterThan(40_000);
	});

	// Each command comes to the first reader, which hands its script
	// on to be read whole: a reader deeper reads it as it always was,
	// so what is read beside it is found once, not once a reader.
	it("read beside what a command hands on from the first reader alone", () => {
		const within = (inside: string) => `$(${inside})`;
		const deep = Array.from({ length: 4 }).reduce<string>(
			within,
			`eval 'echo "\${ ${DELETE}; }"'`,
		);

		expect(commands(deep).filter((one) => one === DELETE)).toHaveLength(1);
	});

	// Three readers come to the call: the joined bracket's, the
	// joined braces' and the substitution's own. Its inside stands
	// where it was cut from, so the joined bracket in it, read from
	// that depth before, is not read from it again.
	it("read a stretch once from one depth, in a substitution too", () => {
		const script = `$\\\n($\\\n{ $($\\\n(${DELETE}`;
		const found = commands(script).filter((one) => one === DELETE);

		// One for each of the three readers that come to it, at most.
		expect(found.length).toBeGreaterThan(0);
		expect(found.length).toBeLessThanOrEqual(3);
	});

	it("take no walk over a command's words at each brace", () => {
		const count = 100_000;
		const closers = `${"{; ".repeat(count)}${"fi ".repeat(count)}`;
		const script = `echo "\${ ${"{ ".repeat(count)}; ${closers}${"} ".repeat(count)}`;
		const from = performance.now();
		shellCommands(script);

		expect(performance.now() - from).toBeLessThan(2_000);
	});
});
