import { describe, expect, it } from "vitest";
import {
	type ReadBudget,
	shellReadings,
	withinBudget,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";

const DELETE = "gcloud projects delete acme-prod";

/** Each reading's commands, each as its words. */
const said = (
	script: string,
	budget?: ReadBudget,
	which: "all" | "own" = "all",
) =>
	shellReadings(script, budget).map((reading) =>
		reading[which].map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** The commands `script` runs in any reading. */
const commands = (script: string, budget?: ReadBudget) =>
	said(script, budget).flat();

/** What reading `script` takes from a budget. */
const cost = (script: string) => {
	const budget = { left: 1e9 };
	shellReadings(script, budget);
	return 1e9 - budget.left;
};

// Bash takes a `$'...'` whole for its text and ends it past each
// apostrophe a backslash stands before. Read as a `$` before a
// quote it ends at that apostrophe, and the next one hides what
// stands after it. Each row was run under bash 5.3.20 with a
// stand-in for gcloud.
describe("a `$'...'`, read once more as bash has it", () => {
	// Bash ran the delete once.
	it.each([
		["before a semicolon", String.raw`echo $'it\'s done'; ${DELETE}`],
		["above a line", `${String.raw`echo $'it\'s done'`}\n${DELETE}`],
		["before a comment", String.raw`echo $'it\'s' && ${DELETE} # it's`],
		["in a name's value", String.raw`x=$'\''; ${DELETE}`],
		["before a `$( )`", String.raw`echo $'\'' $(${DELETE})`],
	])("ends past an apostrophe a backslash stands before, %s", (_w, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran the delete once.
	it.each([
		["whole", String.raw`bash -c $'${DELETE}'`],
		["to `eval`", String.raw`eval $'${DELETE}'`],
		["below a line", String.raw`bash -c $'set -e\n${DELETE}\necho done'`],
		["past a tab", String.raw`bash -c $'gcloud\tprojects delete acme-prod'`],
		[
			"in apostrophes",
			String.raw`bash -c $'\'gcloud\' projects delete acme-prod'`,
		],
		[
			"in double quotes",
			String.raw`bash -c $'\"gcloud\" projects delete acme-prod'`,
		],
		["joined", String.raw`bash -c $'gcloud \\\nprojects delete acme-prod'`],
	])("has the script it hands on read as bash has it, %s", (_w, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran the delete once.
	it("is a command's name", () => {
		expect(commands("$'gcloud' projects delete acme-prod")).toContain(DELETE);
	});

	// Bash ran the delete once, with the `flock` of util-linux 2.42.4.
	it("is the quoted word a runner takes for a command", () => {
		const script = String.raw`flock .lock -c $'${DELETE}'`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran nothing.
	it.each([
		["a quote after it", String.raw`echo $'a' '; ${DELETE}; echo '`],
		["its own text", String.raw`echo $'${DELETE}'`],
	])("hides what bash only says, in %s", (_where, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	// Bash ran the delete once, as it wrote the body.
	it("is read so in what a heredoc's writer runs", () => {
		const ran = String.raw`$(echo $'\''; ${DELETE})`;

		expect(commands(`cat <<EOF\n${ran}\nEOF\n`)).toContain(DELETE);
	});

	it("stands beside the reading it had, which is kept", () => {
		expect(said("echo $'a b'")).toEqual([["echo $a b"], ["echo a b"]]);
	});

	it("leaves a backslash's other forms as written", () => {
		expect(commands(String.raw`echo $'a\x41b'`)).toContain(
			String.raw`echo a\x41b`,
		);
	});

	it("is read so in a text's own reading too", () => {
		const script = String.raw`echo \`date\`; echo $'it\'s'; ${DELETE}`;

		expect(said(script, undefined, "own").flat()).toContain(DELETE);
	});
});

// Bash ends a bracket at the first `)` that no quote, comment or
// name holds. A `(` or a quote that bash takes for a character
// kept each of these open to the end, and a `)` that bash takes
// for one closed the last too soon. Each row was run under bash
// 5.3.20 with a stand-in for gcloud, which ran the delete once.
describe("a bracket bash closes elsewhere", () => {
	it.each([
		["a `$( )` past a `$'...'`", String.raw`x=$(echo $'\''); ${DELETE}`],
		["a quoted `$( )` past one", String.raw`echo "$(echo $'\'')"; ${DELETE}`],
		["one past a comment's `(`", `echo "$(echo a # (\n)"; ${DELETE}`],
		["one past a name's `(`", `echo "$(echo \${x#(})"; ${DELETE}`],
		[
			"one past a `$'...'` holding a `)`",
			String.raw`echo "$(echo $'\')'; ${DELETE})"`,
		],
	])("is read on past, %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["a `$( )`", `echo $(date); ${DELETE}`],
		["a quoted `$( )`", `echo "$(date)"; ${DELETE}`],
		[
			"one bash holds past a comment's `)`",
			`echo "$(echo a # )\n)"; ${DELETE}`,
		],
		["a `( )`", `(cd /tmp && ls); ${DELETE}`],
		["a `( )` holding a quote", `(echo 'a)' "b)"); ${DELETE}`],
	])("is read once where it ends as it was read, %s", (_what, script) => {
		expect(shellReadings(script)).toHaveLength(1);
	});
});

describe("the reading more", () => {
	it("is paid for from a sum of its own", () => {
		const script = String.raw`echo $'it\'s'; ${DELETE}`;

		expect(commands(script)).toContain(DELETE);
		expect(cost(script)).toBeLessThan(1.5 * script.length);
	});

	it("is left out where its sum runs out, and the others stand", () => {
		const long = "echo hi; ".repeat(40);
		const script = String.raw`${DELETE}; echo $'\''; bash -c '${long}'`;
		const left = 1.5 * script.length;

		const found = withinBudget(() => said(script, { left }));

		expect(cost(script)).toBeLessThan(left);
		expect(said(script)).toHaveLength(2);
		expect(found).toHaveLength(1);
		expect(found?.flat()).toContain(DELETE);
	});

	// What a heredoc's writer runs is read beside the text, six deep
	// here, and the sum for it runs out before the line below is met.
	it("is made where the sum beside ran out before a `$'...'` was met", () => {
		const nest = (deep: number): string =>
			deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;
		const dear = `cat <<EOF\n$(${nest(6)})\nEOF\n`;
		const script = String.raw`${dear}echo $'it\'s'; ${DELETE}`;
		const left = 2 * script.length;

		expect(said(script, { left })[0]).toEqual(said(script, { left }, "own")[0]);
		expect(commands(script, { left })).toContain(DELETE);
	});
});
