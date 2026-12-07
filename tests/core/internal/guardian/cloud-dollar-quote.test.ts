import { describe, expect, it } from "vitest";
import {
	cutShort,
	type ReadBudget,
	ReadBudgetSpent,
	sumAsBash,
} from "../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import {
	placed,
	scriptsRun,
	stepsApart,
	stepsOf,
} from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	callReadings,
	mainReadings,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";

// A made-up production project, as the person's settings would name one.
const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };

// That, and a second one.
const BOTH = {
	projects: [...PROD.projects, { id: "other-prod", number: "444455556666" }],
};

/** Each reading's commands, each as its words. */
const said = (script: string, budget?: ReadBudget) =>
	shellReadings(script, budget).map((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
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
			"a `$( )` in a `${ }`",
			String.raw`echo ${"${X:-$("}echo $'\')'; ${DELETE})}`,
		],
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
		"stands beside the reading it had, whose `$` is one written: %s",
		(script) => {
			expect(said(script)).toEqual([["echo \\$a b"], ["echo a b"]]);
		},
	);

	it("is no quote to the reading it had, where a bracket's end is sought", () => {
		const script = String.raw`echo $(echo $'\')'; ${DELETE})`;

		expect(said(script)[0]).toEqual([
			"echo \\$\\",
			`echo $(\u2026); ${DELETE})`,
		]);
	});

	// Bash refuses this, and the first reading finds what it found.
	it("leaves a `$$` to the reading it had", () => {
		expect(commands(`echo $$(${DELETE})`)).toContain(DELETE);
	});

	// A quote ends a variable's name once: a `$` a quote kept as
	// written names none, however many quotes follow it.
	it("ends a name at the quote after it, and names none for a `$` alone", () => {
		const words = commands(`echo "$"'ab''c' "$a"'b''c'`);

		expect(words).toContain("echo $abc ${a}bc");
		expect(words.join()).not.toContain("${ab}");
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

// Main ends a `${` at its first `}`, and reads what stands past it
// once more as bash has it. Main asks about each.
describe("main's reading, made once more as bash has it", () => {
	const past = (runs: string) => `echo \${X:-'} $'\\''; ${runs} #'}`;

	it("is among the readings as bash where a reading parts from main's", () => {
		const { asEver, asMain, asBash } = callReadings(past(DELETE));
		const found = (reading: typeof asMain) =>
			reading?.all.map((one) => one.words.map((w) => w.text).join(" "));

		expect(asEver.flatMap(found)).not.toContain(DELETE);
		expect(found(asMain)).not.toContain(DELETE);
		expect(asBash.map(found)).toEqual([["echo ${X:-'} '", DELETE]]);
	});

	it("has the call it finds asked about", () => {
		expect(judgeProductionCloud(past(DELETE), PROD)?.writes).toEqual([DELETE]);
	});

	// The first reading holds each `${` in a quote, so it parts
	// nowhere, and main's as ever is that one.
	it("is made where only the reading as bash parts from it", () => {
		const script = `echo $'a\\'b' \${X:-'}; ${DELETE} #'}`;
		const { asMain, asBash } = callReadings(script);
		const found = asBash.map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
		);

		expect(asMain).toBeUndefined();
		expect(found).toEqual([
			["echo a'b ${X:-'}", DELETE],
			[`echo a'b \${X:-'}; ${DELETE} #'}`],
		]);
	});

	it.each([
		["the readings as ever find", `${DELETE}; echo $'a\\'b' \${X:-'}'}`],
		["they don't", `echo $'it\\'s'; ${DELETE}; echo \${X:-'}'}`],
	])(
		"has a call both readings as bash find, and %s, said once",
		(_w, script) => {
			expect(callReadings(script).asBash).toHaveLength(2);
			expect(judgeProductionCloud(script, PROD)?.writes).toEqual([DELETE]);
		},
	);

	it("has its steps among those of the readings as bash", () => {
		const { asEver, asBash } = stepsApart(past("./teardown.sh"));
		const runs = (steps: typeof asBash) =>
			steps.flat().flatMap((step) => ("run" in step ? [step.run.path] : []));

		expect(runs(asEver)).toEqual([]);
		expect(runs(asBash)).toEqual(["./teardown.sh"]);
	});

	it("is not made of a command that holds no `$'...'`", () => {
		expect(stepsApart("trap './t.sh' EXIT; ./e.sh").asBash).toEqual([]);
	});

	it("has the script file it runs judged", () => {
		const held = files({ "teardown.sh": DELETE });
		const found = judgeWithScripts(past("./teardown.sh"), PROD, held);

		expect(found?.grave).toEqual([DELETE]);
	});
});

// What main makes of a text and no more: a `${` ended at its first
// `}` with nothing inside it run, in each.
describe("main's readings of a text", () => {
	const texts = (script: string, budget?: ReadBudget) =>
		mainReadings(script, budget).map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
		);
	const script = String.raw`echo $'it\'s'; ${DELETE}`;
	const each = script.length + 1;

	it("are its own alone where that meets no `$'...'`", () => {
		const inside = `echo \${X:-$(${DELETE})}`;

		expect(texts(inside)).toEqual([[inside]]);
	});

	it("are its own and the same once more as bash has it, where it meets one", () => {
		expect(texts(`echo \${X:-'} $'\\''; ${DELETE} #'}`)).toEqual([
			[`echo \${X:-'} $\\; ${DELETE} #}`],
			["echo ${X:-'} '", DELETE],
		]);
	});

	it("are paid for as main pays: its own from the budget, the other from the sum", () => {
		const budget = { left: 1000 };
		texts(script, budget);

		expect(budget.left).toBe(1000 - each);
		expect(sumAsBash(budget)?.left).toBe(1000 - (each + 4));
	});

	it("have a sum as large as the budget came", () => {
		expect(texts(script, { left: Math.ceil(1.9 * each) })).toHaveLength(2);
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

		expect(placed(stepsOf(command), "/repo").map((run) => run.path)).toEqual([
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

	// The files only a reading as bash finds are long enough to spend
	// the sum, and are read from that reading's, as main read them:
	// `m.sh` is judged as it was, and none is left unread.
	it("are read apart, so what the readings as ever find is judged as it was", () => {
		const own = `${DELETE}\n${"# kept\n".repeat(140)}`;
		const held = {
			"m.sh": own,
			"e.sh": "bash big.sh\n",
			"big.sh": "echo hi\n".repeat(75),
		};
		const command = String.raw`bash m.sh; echo $'it\'s'; ./e.sh`;
		const reading = 2 * own.length + 100;
		const found = judgeWithScripts(command, PROD, files(held), reading);

		expect(found?.grave).toContain(DELETE);
		expect(found?.scripts).toEqual(["m.sh", "./e.sh", "big.sh"]);
		expect(found?.unread).toEqual([]);
	});

	it("are judged where the readings as ever find nothing", () => {
		const command = String.raw`echo $'it\'s'; ./e.sh`;
		const found = judgeWithScripts(command, PROD, files({ "e.sh": DELETE }));

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts).toEqual(["./e.sh"]);
	});

	// Only `e.sh`'s call is left on the project pointed at.
	it("add what they do to what the rest do", () => {
		const named = "gcloud sql instances delete db --project acme-prod";
		const other = "gcloud sql instances delete db2";
		const held = { "m.sh": named, "e.sh": other };
		const command = String.raw`bash m.sh; echo $'it\'s'; ./e.sh`;
		const ambient = { gcloudProject: "other-prod" };
		const found = judgeWithScripts(command, { ...BOTH, ambient }, files(held));

		expect(found).toEqual({
			command,
			projects: ["acme-prod", "other-prod"],
			pointed: ["other-prod"],
			writes: [named, other],
			grave: [named, other],
			scripts: ["m.sh", "./e.sh"],
			unread: [],
			graveIn: ["m.sh", "./e.sh"],
		});
	});

	// Main reads no `trap`'s words, so of these it finds `e.sh`
	// alone, and that only as bash has the `$'...'`. Sixteen files
	// are read.
	it("are read first among those main's own reading doesn't run, where main's as bash runs them", () => {
		const others = Array.from({ length: 16 }, (_, n) => `./t${n}.sh`);
		const command = String.raw`trap '${others.join("; ")}' EXIT; echo $'it\'s'; ./e.sh`;
		const held = {
			"e.sh": DELETE,
			...Object.fromEntries(others.map((name) => [name.slice(2), "echo hi\n"])),
		};

		expect(judgeWithScripts(command, PROD, files(held))?.grave).toEqual([
			DELETE,
		]);
	});

	// Main reads no `trap`'s words. As ever `x.sh` is the seventeenth
	// file and left unread; with main's reading as bash it is the
	// first, and `a15.sh` is the one left.
	describe("where the second judging reads other files than the first", () => {
		const others = Array.from({ length: 16 }, (_, n) => `./a${n}.sh`);
		const command = `${String.raw`echo $'it\'s'; ./x.sh #'`}\ntrap '${others.join("; ")}; ./x.sh' EXIT`;
		const quiet = Object.fromEntries(
			others.map((name) => [name.slice(2), "echo hi\n"]),
		);

		it("keep what each found, and what each left unread", () => {
			const other = "gcloud sql instances delete db --project acme-prod";
			const held = { ...quiet, "a15.sh": DELETE, "x.sh": other };
			const found = judgeWithScripts(command, PROD, files(held));

			expect(found?.writes).toEqual([DELETE, other]);
			expect(found?.unread).toEqual(["./x.sh", "./a15.sh"]);
		});

		it("stand as first judged where the second finds nothing", () => {
			const held = { ...quiet, "a15.sh": DELETE, "x.sh": "echo hi\n" };
			const found = judgeWithScripts(command, PROD, files(held));

			expect(found?.grave).toEqual([DELETE]);
		});
	});

	it("are not looked for where no reading as bash runs a file", () => {
		let fetched = 0;
		const read = (path: string) => {
			fetched += 1;
			return files({ "m.sh": DELETE })(path);
		};
		judgeWithScripts(String.raw`bash m.sh; echo $'it\'s'`, PROD, read);

		expect(fetched).toBe(1);
	});

	it("are not looked for where a reading as bash finds a step that runs no file", () => {
		let fetched = 0;
		const read = (path: string) => {
			fetched += 1;
			return files({ "m.sh": String.raw`echo $'it\'s'; cd x` })(path);
		};
		judgeWithScripts("bash m.sh", PROD, read);

		expect(fetched).toBe(1);
	});

	// Bash ran the delete once. The first reading holds it in a quote,
	// and the reading as bash reads the long script once more. The
	// file's judging from a sum of its own finds the delete besides.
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
		expect(found?.grave).toHaveLength(2);
		expect(found?.grave[0]).toBe(DELETE);
		expect(found?.grave[1]).toContain("in deploy.sh");
	});
});
