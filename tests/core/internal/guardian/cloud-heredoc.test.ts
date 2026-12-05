import { describe, expect, it } from "vitest";
import {
	ReadBudgetSpent,
	shellCommands,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up project: which projects are production is the person's
// to say, in their own settings, never in this package.
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const DELETE = "gcloud projects delete acme-prod";
const READ = "gcloud projects describe acme-prod";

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

/** The changes the guard finds in `script`. */
const writes = (script: string) =>
	judgeProductionCloud(script, { projects: PROJECTS })?.writes;

// The shell that writes a heredoc runs each substitution in its body
// before the command it feeds reads a word, whatever that command is,
// and takes no quote or `#` in the body for one (measured on bash 5.3:
// `bash <<EOF` with `echo '$(id)'` or `# $(id)` runs id).
describe("what the shell that writes a heredoc runs itself", () => {
	it.each([
		["a substitution", `cat <<EOF\n$(${DELETE})\nEOF`],
		["backticks", `cat <<EOF\n\`${DELETE}\`\nEOF`],
		["a default", `cat <<EOF\n\${X:-$(${DELETE})}\nEOF`],
		["one in single quotes", `cat <<EOF\necho '$(${DELETE})'\nEOF`],
		["one in double quotes", `cat <<EOF\necho "$(${DELETE})"\nEOF`],
		["one after a #", `cat <<EOF\n# $(${DELETE})\nEOF`],
		[
			"one after a backslash a backslash keeps",
			`cat <<EOF\n\\\\$(${DELETE})\nEOF`,
		],
		[
			"one whose bracket a backslash joins to its dollar",
			`cat <<EOF\n$\\\n(${DELETE})\nEOF`,
		],
		[
			"one below a line a kept backslash ends",
			`cat <<EOF\n\\\\\n$(${DELETE})\nEOF`,
		],
		[
			"one after a # below a name a backslash joins to the line above",
			`cat <<EOF\nx \\\nEOF\n# $(${DELETE})\nEOF`,
		],
		[
			"one after a # below a name joined to two lines above",
			`cat <<EOF\nx \\\ny \\\nEOF\n# $(${DELETE})\nEOF`,
		],
		[
			"one in single quotes below such a name",
			`cat <<EOF\nx \\\nEOF\necho '$(${DELETE})'\nEOF`,
		],
		[
			"one below such a name past the tabs a dash strips",
			`cat <<-EOF\n\tx \\\n\tEOF\n\t# $(${DELETE})\nEOF`,
		],
		[
			"one below a quoted name a backslash stands above",
			`cat <<'EOF'\nx \\\nEOF\n$(${DELETE})\nEOF`,
		],
		["one inside another", `cat <<EOF\n$(echo $(${DELETE}))\nEOF`],
		["one in the second of two bodies", `cat <<A <<B\nx\nA\n$(${DELETE})\nB`],
		["one fed to a file's writer", `tee notes.md <<EOF\n$(${DELETE})\nEOF`],
		[
			"one in single quotes a shell is fed",
			`bash <<EOF\necho '$(${DELETE})'\nEOF`,
		],
		["one after a # a shell is fed", `bash <<EOF\n# $(${DELETE})\nEOF`],
		[
			"one in single quotes piped to a shell",
			`cat <<EOF | sh\necho '$(${DELETE})'\nEOF`,
		],
		[
			"one under a quoted name inside an unquoted body",
			`bash <<OUTER\ncat <<'EOF'\n$(${DELETE})\nEOF\nOUTER`,
		],
		[
			"one under an unquoted name inside a quoted body",
			`bash <<'OUTER'\ncat <<EOF\n$(${DELETE})\nEOF\nOUTER`,
		],
	])("is read: %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
		expect(writes(script)).toEqual([DELETE]);
	});

	it.each([
		["a name in single quotes", `cat <<'EOF'\n$(${DELETE})\nEOF`],
		["a name in double quotes", `cat <<"EOF"\n$(${DELETE})\nEOF`],
		["a name after a backslash", `cat <<\\EOF\n$(${DELETE})\nEOF`],
		["a name quoted in part", `cat <<E"O"F\n$(${DELETE})\nEOF`],
		["a dollar a backslash keeps", `cat <<EOF\n\\$(${DELETE})\nEOF`],
		["backticks a backslash keeps", `cat <<EOF\n\\\`${DELETE}\\\`\nEOF`],
		[
			"one in single quotes below a name a kept backslash stands above",
			`cat <<EOF\nx \\\\\nEOF\necho '$(${DELETE})'`,
		],
		[
			"a dollar joined to a bracket past a tab, under a dash",
			`cat <<-EOF\n\t$\\\n\t(${DELETE})\n\tEOF`,
		],
		["a body that only names the call", `cat <<EOF\n${DELETE} \\$HOME\nEOF`],
	])("is not read where the shell runs none: %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
		expect(writes(script)).toBeUndefined();
	});

	it("ends the body at a name a backslash joins from two lines", () => {
		const script = `cat <<EOF\nhello\nEO\\\nF\n${DELETE}`;

		expect(commands(script)).toEqual(["cat", DELETE]);
	});

	it("finds no change where what it runs only reads", () => {
		const script = `cat <<EOF\n$(${READ})\nEOF`;

		expect(commands(script)).toContain(READ);
		expect(writes(script)).toBeUndefined();
	});

	it.each([
		["at the body's top", `bash <<EOF\n$(${DELETE})\nEOF`],
		["in a word of its command", `bash <<EOF\necho $(${DELETE})\nEOF`],
		["in double quotes", `sh <<EOF\necho "$(${DELETE})"\nEOF`],
	])(
		"counts once what a fed shell's own reading found: %s",
		(_what, script) => {
			const found = shellCommands(script).filter(
				(one) => one.words.map((w) => w.text).join(" ") === DELETE,
			);

			expect(found).toHaveLength(1);
		},
	);

	// Left out only where the fed shell's reading says the same
	// command: the same words, quoted alike, a pipe feeding both or
	// neither.
	it.each([
		["one a pipe feeds", `echo | ${DELETE} # $(${DELETE})`, 2],
		["one with a word more", `${DELETE} --quiet # $(${DELETE})`, 1],
		["one of as many words", `echo a b c # $(${DELETE})`, 1],
	])("is told from a fed shell's command: %s", (_what, line, times) => {
		const found = commands(`bash <<EOF\n${line}\nEOF`).filter(
			(one) => one === DELETE,
		);

		expect(found).toHaveLength(times);
	});

	it("is said in its place again for a body worded as one before", () => {
		const body = `cat <<EOF\n$(${DELETE})\nEOF\n`;
		const twice = [DELETE, "cat", "echo a", DELETE, "cat"];

		expect(commands(`${body}echo a\n${body}`)).toEqual(twice);
	});

	it("is put before the command the heredoc feeds, as it runs before it", () => {
		const script = `echo a; cat <<EOF; echo b\n$(${DELETE})\nEOF`;

		expect(commands(script)).toEqual(["echo a", DELETE, "cat", "echo b"]);
	});

	it("is put before its own heredoc's command where a line names several", () => {
		const two =
			"cat <<A; tee <<B; cat <<C <<D\n$(echo a)\nA\n$(echo b)\nB\n$(echo c)\nC\n$(echo d)\nD";
		const none = "<<A; tee <<B\n$(echo a)\nA\n$(echo b)\nB";

		expect(commands(two)).toEqual([
			"echo a",
			"cat",
			"echo b",
			"tee",
			"echo c",
			"echo d",
			"cat",
		]);
		// One that feeds no command stands after the line's.
		expect(commands(none)).toEqual(["echo b", "tee", "echo a"]);
	});

	it("is counted beside the same words a pipe feeds, or that ran before", () => {
		const post = "http https://api.example/acme-prod/x";
		const piped = `bash <<EOF\n${post}\n# $(echo '{}' | ${post})\nEOF`;
		const before = `${DELETE}\ncat <<EOF\n$(${DELETE})\nEOF`;

		const posts = shellCommands(piped).filter(
			(one) => one.words[0]?.text === "http",
		);

		expect(posts.map((one) => one.piped)).toEqual([true, false]);
		expect(commands(before)).toEqual([DELETE, DELETE, "cat"]);
	});

	it("is counted beside the same words written with a quote", () => {
		const quoted = `"gcloud" projects delete acme-prod`;
		const script = `bash <<EOF\n${quoted}\n# $(${DELETE})\nEOF`;

		const found = commands(script).filter((one) => one === DELETE);

		expect(found).toHaveLength(2);
	});

	it("is paid for from the budget the rest spends", () => {
		const script = "cat <<EOF\n$(date -u)\nEOF";
		const unread = "cat <<'EOF'\n$(date -u)\nEOF";
		const cost = spent(script);

		// What the substitution holds, and one for reading it.
		expect(cost - (spent(unread) - 2)).toBe("date -u".length + 1);
		expect(() => shellCommands(script, 0, { left: cost - 1 })).toThrow(
			ReadBudgetSpent,
		);
	});
});

// The guard reads `$K` as the call K was set to before it, so a
// reading beside the text's own stands whole and after it, and is
// never thinned by its wording: each row ran the delete under bash
// 5.3.20, with gcloud's stand-in.
describe("a variable set before the call that uses it", () => {
	it.each([
		[
			"in a substitution past braces that hold the same words",
			"echo ${ $K projects delete acme-prod # ${\n} $(K=gcloud; $K projects delete acme-prod) # }",
		],
		[
			"in a backtick pair, past a use and a quote that hides the set",
			`echo "\`$K projects delete acme-prod; : \\\\\\"; K=gcloud; $K projects delete acme-prod; : \\\\\\"\`"`,
		],
		[
			"in what a heredoc's writer runs, the fed shell using before it sets",
			"bash <<EOF\n$K projects delete acme-prod; K=gcloud\n# $(K=gcloud; $K projects delete acme-prod)\nEOF",
		],
		[
			"between two bodies worded alike, each fed to a shell",
			`bash <<EOF\necho "\${ $K projects delete acme-prod; }"\nEOF\nK=gcloud\nbash <<EOF\necho "\${ $K projects delete acme-prod; }"\nEOF`,
		],
		[
			"between two bodies worded alike, each fed to cat",
			"cat <<EOF\n${ $K projects delete acme-prod; }\nEOF\nK=gcloud\ncat <<EOF\n${ $K projects delete acme-prod; }\nEOF",
		],
		[
			"between two backtick pairs worded alike",
			'echo `echo \\\\"; : \\"; $K projects delete acme-prod; : \\"; echo \\\\"`\nK=gcloud\necho `echo \\\\"; : \\"; $K projects delete acme-prod; : \\"; echo \\\\"`',
		],
		[
			"in braces, used in a substitution inside them",
			`echo "\${ K=gcloud; echo $($K projects delete acme-prod); }"`,
		],
	])("is read: %s", (_where, script) => {
		expect(writes(script)).toContain(DELETE);
	});
});
