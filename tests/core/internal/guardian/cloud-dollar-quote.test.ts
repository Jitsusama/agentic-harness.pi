import { describe, expect, it } from "vitest";
import { scriptsRun } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	type ReadBudget,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";

// A made-up production project, as the person's settings would name one.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** Each reading's commands, each as its words. */
const said = (script: string, budget?: ReadBudget) =>
	shellReadings(script, budget).map((reading) =>
		reading.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** The commands `script` runs in any reading. */
const commands = (script: string) => said(script).flat();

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
		["in a script handed on", String.raw`bash -c "bash -c \$'${DELETE}'"`],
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

	// Bash ran the delete once.
	it.each([
		["a `$( )`", String.raw`echo $(echo $'\')'; ${DELETE})`],
		["a `( )`", String.raw`(echo $'\')'; ${DELETE})`],
		["a quoted `$( )`", String.raw`echo "$(echo $'\')'; ${DELETE})"`],
		["a quoted `$( )` it ends", String.raw`echo "$(echo $'\'')"; ${DELETE}`],
	])("is a quote where the end of %s is sought", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran the delete once.
	it.each([
		["a shell's heredoc", String.raw`echo $'it\'s'; ${DELETE}`, "bash <<'EOF'"],
		[
			"a heredoc piped to a shell",
			String.raw`echo $'\''; ${DELETE}`,
			"cat <<EOF | bash",
		],
	])("is read so in %s", (_where, line, opens) => {
		expect(commands(`${opens}\n${line}\nEOF\n`)).toContain(DELETE);
	});

	// Bash ran nothing.
	it.each([
		["a quote after it", String.raw`echo $'a' '; ${DELETE}; echo '`],
		["its own text", String.raw`echo $'${DELETE}'`],
	])("hides what bash only says, in %s", (_where, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	it("stands beside the reading it had, which is kept", () => {
		expect(said("echo $'a b'")).toEqual([["echo $a b"], ["echo a b"]]);
	});

	it("is no quote to the reading it had, where a bracket's end is sought", () => {
		const script = String.raw`echo $(echo $'\')'; ${DELETE})`;

		expect(said(script)[0]).toEqual(["echo $\\", `echo $(\u2026); ${DELETE})`]);
	});

	it("leaves a backslash's other forms as written", () => {
		expect(commands(String.raw`echo $'a\x41b'`)).toContain(
			String.raw`echo a\x41b`,
		);
	});

	// Bash says `$'a'` as written here.
	it("is none inside double quotes, which are read once", () => {
		expect(said(`echo "$'a'"`)).toEqual([["echo $'a'"]]);
	});
});

describe("the reading more", () => {
	it("is paid for from a sum of its own", () => {
		const script = String.raw`echo $'it\'s'; ${DELETE}`;

		expect(commands(script)).toContain(DELETE);
		expect(cost(script)).toBeLessThan(1.5 * script.length);
	});

	// As bash has it the long script is handed to a shell and read
	// again, which the first reading holds for a quote's end.
	it("is left out where its sum runs out, and the first stands", () => {
		const long = "echo hi; ".repeat(40);
		const script = String.raw`${DELETE}; echo $'\''; bash -c '${long}'`;
		const left = 1.5 * script.length;

		expect(cost(script)).toBeLessThan(left);
		expect(said(script)).toHaveLength(2);
		const found = () => said(script, { left });

		expect(found).not.toThrow();
		expect(found()).toEqual([said(script)[0]]);
	});
});

describe("a command holding a `$'...'`", () => {
	// Bash ran the delete once in each.
	it.each([
		["past one", String.raw`echo $'it\'s done'; ${DELETE}`],
		["handed on in one", String.raw`bash -c $'set -e\n${DELETE}'`],
	])("is asked about for the delete it runs %s", (_where, script) => {
		expect(judgeProductionCloud(script, PROD)?.writes).toEqual([DELETE]);
	});

	it.each([
		["a call both readings find", `echo $'a'; ${DELETE}`, [DELETE]],
		[
			"a call written twice",
			`${DELETE}; echo $'a'; ${DELETE}`,
			[DELETE, DELETE],
		],
	])("is asked about as often as before for %s", (_what, script, writes) => {
		expect(judgeProductionCloud(script, PROD)?.writes).toEqual(writes);
	});

	it("has the script file it runs past one found", () => {
		const command = String.raw`echo $'it\'s done'; ./teardown.sh`;

		expect(scriptsRun(command).map((run) => run.path)).toEqual([
			"./teardown.sh",
		]);
	});

	it("is read from where it stood each time", () => {
		const command = String.raw`cd ops; echo $'it\'s done'; ./teardown.sh`;

		expect(scriptsRun(command, "/repo").map((run) => run.path)).toEqual([
			"/repo/ops/teardown.sh",
			"/repo/teardown.sh",
		]);
	});
});
