import { describe, expect, it } from "vitest";
import {
	judgeWithScripts,
	scriptsRun,
} from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	cutShort,
	type ReadBudget,
	ReadBudgetSpent,
	shellReadings,
	sumAsBash,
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

/** Fetches each of `held`'s files by its name. */
const files = (held: Record<string, string>) => (path: string) =>
	held[path.replace(/^\.\//, "")];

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
		["after a `$$` and its quote", String.raw`echo $$'\' $'\''; ${DELETE} #'`],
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
		["past a `;` in hex", String.raw`bash -c $'echo hi\x3b${DELETE}'`],
		["below a line's end in octal", String.raw`bash -c $'set -e\012${DELETE}'`],
		[
			"past spaces in hex",
			String.raw`bash -c $'gcloud\x20projects\x20delete\x20acme-prod'`,
		],
		[
			"below a line's end by its letter",
			String.raw`bash -c $'true\cJ${DELETE}'`,
		],
		[
			"below a line's end by its number",
			String.raw`bash -c $'true\u000a${DELETE}'`,
		],
		[
			"past a quote in hex and its end",
			String.raw`bash -c $'echo \x22 "; ${DELETE} #"'`,
		],
		[
			"past a backslash double quotes keep",
			String.raw`bash -c "echo $'it\'s done'; ${DELETE}"`,
		],
		[
			"joined inside double quotes",
			`bash -c "echo $'a'; gcloud projects \\\ndelete acme-prod"`,
		],
	])("has the script it hands on read as bash has it, %s", (_w, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran the delete once.
	it.each([
		["a command's name", "$'gcloud' projects delete acme-prod"],
		[
			"a command's name in octal",
			String.raw`$'\147cloud' projects delete acme-prod`,
		],
		[
			"a call's word in hex",
			String.raw`gcloud projects $'\x64elete' acme-prod`,
		],
	])("is asked about as the delete it is, as %s", (_what, script) => {
		expect(judgeProductionCloud(script, PROD)?.grave).toEqual([DELETE]);
	});

	// Bash ran the delete once.
	it.each([
		["a command's name", `$"gcloud" projects delete acme-prod`],
		["a script handed on", `bash -c $"${DELETE}"`],
		["`eval`'s words", `eval $"${DELETE}"`],
	])(
		"is read without its `$` where its quotes are double, as %s",
		(_w, script) => {
			expect(commands(script)).toContain(DELETE);
		},
	);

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
		[
			"a `$( )` past a `$$` and its quote",
			String.raw`bash -c $'echo $(echo $$\'\\\' \')\';\tgcloud projects delete acme-prod)'`,
		],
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
		[
			"double quotes a backslash doesn't open",
			String.raw`bash -c "echo $'a' \"; ${DELETE}; echo \""`,
		],
	])("hides what bash only says, in %s", (_where, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});

	// Bash ran nothing.
	it("is not asked about for its own text", () => {
		expect(judgeProductionCloud(`echo $'${DELETE}'`, PROD)).toBeNull();
	});

	it.each(["echo $'a b'", 'echo $"a b"'])(
		"stands beside the reading it had, which is kept: %s",
		(script) => {
			expect(said(script)).toEqual([["echo $a b"], ["echo a b"]]);
		},
	);

	it("is no quote to the reading it had, where a bracket's end is sought", () => {
		const script = String.raw`echo $(echo $'\')'; ${DELETE})`;

		expect(said(script)[0]).toEqual(["echo $\\", `echo $(\u2026); ${DELETE})`]);
	});

	// Bash refuses this, and the first reading finds what it found.
	it("leaves a `$$` to the reading it had", () => {
		expect(commands(`echo $$(${DELETE})`)).toContain(DELETE);
	});

	// Bash says `aAbA`.
	it("has a backslash's every form read as bash reads it", () => {
		expect(said(String.raw`echo $'a\x41b\101'`)[1]).toEqual(["echo aAbA"]);
	});

	// Bash says `$'a'` as written here.
	it("is none inside double quotes, which are read once", () => {
		expect(said(`echo "$'a'"`)).toEqual([["echo $'a'"]]);
	});
});

describe("the reading as bash", () => {
	const script = String.raw`echo $'it\'s'; ${DELETE}`;
	const each = script.length + 1;

	it("is paid for from a sum of its own", () => {
		const budget = { left: 1000 };

		expect(said(script, budget)).toHaveLength(2);
		expect(budget.left).toBe(1000 - each);
		expect(cutShort(budget)).toBe(0);
	});

	it("is paid for from a sum as large as the budget came", () => {
		expect(said(script, { left: Math.ceil(1.9 * each) })).toHaveLength(2);
	});

	it("is paid for from one sum, every one under a budget", () => {
		const budget = { left: 1000 };
		said(script, budget);
		said(script, budget);

		// Each spends the script's length, and the four words of the call
		// it finds.
		expect(sumAsBash(budget)?.left).toBe(1000 - 2 * (each + 4));
	});

	it("has what is read from its sum paid for from that sum", () => {
		const sum = sumAsBash({ left: 1000 });

		expect(sumAsBash(sum)).toBe(sum);
	});

	// As bash has it the long script is handed to a shell and read
	// again, which the first reading holds for a quote's end.
	it("is left out and counted where its sum runs out, and the first stands", () => {
		const long = "echo hi; ".repeat(40);
		const dear = String.raw`${DELETE}; echo $'\''; bash -c '${long}'`;
		const left = Math.ceil(1.5 * dear.length);
		const budget = { left };

		expect(said(dear)).toHaveLength(2);
		expect(() => said(dear, budget)).not.toThrow();
		expect(cutShort(budget)).toBe(1);
		expect(said(dear, { left })).toEqual([said(dear)[0]]);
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

	// Bash ran the delete twice.
	it("is asked about as often as bash runs a call the first reading finds once", () => {
		const script = String.raw`${DELETE}; echo $'it\'s'; ${DELETE}`;

		expect(judgeProductionCloud(script, PROD)?.writes).toEqual([
			DELETE,
			DELETE,
		]);
	});

	const CREATE = "gcloud compute instances create vm --project acme-prod";
	const past = String.raw`echo $'it\'s'; ${CREATE}`;

	it("has a call only the reading as bash finds paid for from that reading's sum", () => {
		const budget = { left: 1000 };
		const found = judgeProductionCloud(past, { ...PROD, budget });

		expect(found?.writes).toEqual([CREATE]);
		expect(found?.grave).toEqual([]);
		expect(budget.left).toBe(1000 - past.length - 1);
	});

	it("has such a call count as grave where that sum runs out before it is read for it", () => {
		// Enough to read the script and the call's words, and no more.
		const budget = { left: past.length + CREATE.length + 30 };
		const found = judgeProductionCloud(past, { ...PROD, budget });

		expect(found?.grave).toEqual([CREATE]);
		expect(cutShort(budget)).toBe(1);
	});

	it("stops as it did where the budget runs out on a call the first reading finds", () => {
		const budget = { left: 2 * CREATE.length + 30 };

		expect(() => judgeProductionCloud(CREATE, { ...PROD, budget })).toThrow(
			ReadBudgetSpent,
		);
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

describe("the script files a command holding a `$'...'` runs", () => {
	// Sixteen files are read: the first reading finds `x.sh`, and
	// that runs `y.sh`.
	it("are read after every file the first reading finds, and what those run", () => {
		const others = Array.from({ length: 15 }, (_, n) => `a${n}.sh`);
		const command = String.raw`bash x.sh; echo $'it\'s'; ./${others.join("; ./")}`;
		const held = {
			"x.sh": "bash y.sh\n",
			"y.sh": `${DELETE}\n`,
			...Object.fromEntries(others.map((name) => [name, "echo hi\n"])),
		};

		expect(judgeWithScripts(command, PROD, files(held))?.grave).toEqual([
			DELETE,
		]);
	});

	it("are paid for, with what they run, from the sum for readings as bash", () => {
		const own = `${DELETE}\n${"# kept\n".repeat(140)}`;
		const held = {
			"m.sh": own,
			"e.sh": "bash big.sh\n",
			"big.sh": "echo hi\n".repeat(75),
		};
		const command = String.raw`bash m.sh; echo $'it\'s'; ./e.sh`;
		const reading = 2 * own.length + 100;
		const found = judgeWithScripts(command, PROD, files(held), reading);

		expect(found?.writes).toEqual([DELETE]);
		expect(found?.scripts).toEqual(["m.sh", "./e.sh", "big.sh"]);
	});

	it("take nothing from what a program's script the first reading finds is read with", () => {
		const held = {
			"p.py": "run(['gcloud','run','deploy','web','--project','acme-prod'])\n",
			"e.sh": "echo hi\n".repeat(125),
		};
		const command = String.raw`python3 p.py; echo $'it\'s'; ./e.sh`;
		const found = judgeWithScripts(command, PROD, files(held), 1050);

		expect(found?.writes).toHaveLength(1);
		expect(found?.grave).toEqual([]);
	});

	// Bash ran the delete once. The first reading holds it in a quote,
	// and the reading as bash reads the long script once more.
	it("are judged by their words too where a reading as bash is cut short, and named unread", () => {
		const long = "echo hi; ".repeat(60);
		const text = String.raw`echo $'it\'s starting'; ${DELETE}; bash -c '${long}'`;
		const reading = 2 * text.length + 60;
		const found = judgeWithScripts(
			"bash deploy.sh",
			PROD,
			files({ "deploy.sh": text }),
			reading,
		);

		expect(found?.unread).toEqual(["deploy.sh"]);
		expect(found?.grave).toHaveLength(1);
		expect(found?.grave[0]).toContain("in deploy.sh");
	});
});
