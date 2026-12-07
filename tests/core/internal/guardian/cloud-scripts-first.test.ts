import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The fourteenth round on #2783: the readings a file's words make
// spent the characters, the readings and the files a command is
// given, and what was left decided whether a file was read as it
// stands at all. A delete main asks about passed unasked. Each file
// is now read and judged once as it stands before any is read with
// its words, and what those readings spend takes nothing from it.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const APPLY = "kubectl --context acme-prod apply -f app.yaml";

const DELETE = "kubectl --context acme-prod delete ns x";

// A call by a program that a file read as a program's isn't known by.
const API_DELETE =
	"curl -X DELETE https://compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances/i";

// A write by the same, which nothing asks about.
const API_PUT = API_DELETE.replace("DELETE", "PUT");

const BARE_DELETE = "gcloud compute instances delete vm-1 --zone z";

/** A comment line of `length` characters, as a long script has many. */
const padding = (length: number) => `#${"-".repeat(length)}\n`;

/** A variable that holds a long call, used two hundred times for a read. */
const HELD = `K="kubectl --context acme-prod -n ${"n".repeat(180)}"\n${"$K get pods\n".repeat(200)}`;

/** Words that cost a reading that runs them far more than their length. */
const EVALS = "eval ".repeat(40);

/** What a file judged by its words, as a program's is, is asked about as. */
const byWords = (path: string) =>
	`script by bash naming kubectl in ${path} (a program's script, whose calls can't be read)`;

const VERBS = ["build", "push", "migrate", "roll", "tidy"];

/** A script of many verbs whose `up` runs `count` of its own with its words. */
const verbs = (name: string, count: number, roll: string, lead = "") =>
	`${lead}case "$1" in\n  up) ${VERBS.slice(0, count)
		.map((verb) => `./${name} ${verb} "$@"`)
		.join("; ")} ;;\n  roll) ${roll} ;;\nesac\n`;

// A file that runs the nine files its words name.
const NINE = `${Array.from({ length: 9 }, (_, at) => `./"$${at + 1}".sh`).join("; ")}\n`;

const FILES: Record<string, string> = {
	// A helper run at both ends of a chain, as long as a real one.
	"g1.sh": "./api.sh get ns\n./g2.sh\n",
	"g2.sh": "./g3.sh\n",
	"g3.sh": "./g4.sh\n",
	"g4.sh": "./api.sh get pods\n",
	"api.sh": `${padding(4000)}${API_DELETE} "$@"\n`,
	"ops4.sh": verbs("ops4.sh", 4, APPLY),
	"/srv/tools/ops4.sh": verbs("ops4.sh", 4, APPLY),
	"ops5.sh": verbs("ops5.sh", 5, APPLY),
	"ops4s.sh": verbs("ops4s.sh", 4, APPLY, ". ./env.sh\n. ./lib.sh\n"),
	"env.sh": "export STAGE=live\n",
	"lib.sh": 'say() { echo "$@"; }\n',
	"ops4-12k.sh": padding(12_000) + verbs("ops4-12k.sh", 4, APPLY),
	"ops4-16k.sh": padding(16_000) + verbs("ops4-16k.sh", 4, APPLY),
	"ops4-api.sh": padding(16_000) + verbs("ops4-api.sh", 4, API_DELETE),
	"ops3-api.sh": padding(45_000) + verbs("ops3-api.sh", 3, API_DELETE),
	// A project named only where a file's words are filled in, beside
	// a file whose delete names none.
	"point.sh": 'gcloud config set project "$1-$2"\n',
	"bare.sh": `${BARE_DELETE}\n`,
	// A file too long for a short reading, run by one handed a word.
	"words.sh": 'echo "$1"\n./long.sh\n',
	"long.sh": `${padding(4000)}${DELETE}\n`,
	// A file only its runner's words name, run twice.
	"go.sh": './"$1".sh get pods\n./"$1".sh delete ns x\n',
	"kc.sh": 'kubectl --context acme-prod "$@"\n',
	"nine.sh": NINE,
	"nine2.sh": NINE,
	"last.sh": "./del.sh\n",
	"del.sh": `${DELETE}\n`,
	...Object.fromEntries(
		Array.from({ length: 18 }, (_, at) => [`n${at}.sh`, "echo hello\n"]),
	),
	// One name in three folders, and a file from the root that runs it.
	"x.sh": `${APPLY}\n`,
	"a/x.sh": `${APPLY}\n`,
	"/abs/x.sh": `${APPLY}\n`,
	"/srv/runs-x.sh": "./x.sh\n",
	"/srv/padded.sh": `bash kc.sh\n${padding(100)}`,
	// The twenty-first round: a file's first judging was paid from the
	// sum the other readings spend before it.
	"trapped.sh": `${API_DELETE}\ntrap './tail.sh' EXIT\n${padding(3_000)}`,
	"tail.sh": padding(11_000),
	"torn.sh": `${API_DELETE}\n: \${A:-'}'}\n: '\n${padding(6_000)}`,
	"held.sh": `${API_DELETE}\n${HELD}`,
	"quoted.sh": `echo $'a\\'b'; ${DELETE} #'\ntrap './tail.sh' EXIT\n${padding(3_000)}`,
	"quoted-held.sh": `echo $'a\\'b'; ${DELETE} #'\n${HELD}`,
	"twin-a.sh": `echo hi\n${padding(4_500)}`,
	"twin-b.sh": `echo hi\n${padding(4_500)}`,
	"look.py":
		"import subprocess\nsubprocess.run(['kubectl', '--context', 'acme-prod', 'get', 'pods'])\n",
	"pad.sh": padding(300),
	"harmless.sh": "kubectl --context acme-prod get pods\n",
	// The twenty-third round: what only main's reading as bash finds,
	// beside words that cost the other readings their sum.
	"burnt.sh": `echo $'a\\'b'; ./del.sh #'\ntrap '${EVALS}true' EXIT\n`,
	"burner.sh": `trap '${EVALS}true' EXIT\n`,
	"asbash.sh": "echo $'a\\'b'; ./del.sh #'\n",
	"hexed.sh": `kubectl --context acme-prod $'\\x64elete' ns x\n${padding(7_000)}`,
	"evals.sh": `echo $'a\\'b'; ${"eval ".repeat(6)}${DELETE} #'\ntrap '${EVALS}true' EXIT\n`,
	// A file only main's reading as bash runs, and what that runs.
	"quoted-run.sh": "echo $'a\\'b'; ./runs-kc.sh #'\n",
	"runs-kc.sh": "bash ./kc.sh get pods\n",
	"outer.sh": "bash ./quoted-run.sh\n",
	// One beside fifteen that only a `trap`'s words run.
	"traps.sh": `trap '${Array.from({ length: 15 }, (_, at) => `./t${at + 1}.sh`).join("; ")}' EXIT\necho $'a\\'b'; ./del.sh #'\n`,
	...Object.fromEntries(
		Array.from({ length: 15 }, (_, at) => [
			`t${at + 1}.sh`,
			"kubectl --context acme-prod get pods\n",
		]),
	),
	// The twenty-seventh round: one text only main's reading as bash
	// led to, followed from two folders, and what it runs in the second.
	"again.sh": `echo $'a\\'b'; ./wide.sh; cd d; ../wide.sh #'\ntrap '${EVALS}true' EXIT\n`,
	"wide.sh": `./under.sh\n${padding(5_000)}`,
	"again2.sh": `echo $'a\\'b'; ./wide2.sh; cd d; ../wide2.sh #'\ntrap '${EVALS}true' EXIT\n`,
	"wide2.sh": `./under.sh\necho $'x'\n${padding(3_000)}`,
	"d/under.sh": `${DELETE}\n`,
	// The twenty-ninth round: a text both readings follow twice, which
	// the sum can't pay for a second time, beside one only main's
	// reading as bash runs.
	"apart.sh": `echo $'a\\'b'; ./led.sh #'\n./long3.sh; cd d; ../long3.sh\ntrap '${EVALS}true' EXIT\n`,
	"long3.sh": `echo $'x'\n${padding(5_000)}`,
	"led.sh": "./del.sh\n",
	// The thirtieth: main's one sum is spent reading `big.sh`, so it
	// judged `calls.sh` no further and never as bash, beside a file
	// only its reading as bash runs, which no program's name tells of.
	"apart2.sh": `echo $'a\\'b'; ./led2.sh #'\n./calls.sh; ./big.sh\ntrap '${EVALS}true' EXIT\n`,
	"calls.sh": `echo $'x'\n${`curl https://example.com/${"a".repeat(75)}\n`.repeat(38)}`,
	"big.sh": padding(6_000),
	"led2.sh": "./api-del.sh\n",
	"api-del.sh": `${padding(1_500)}${API_DELETE}\n`,
	// Past main's one sum likewise, two files only its reading as
	// bash runs, the first costing that reading's sum most of it.
	"part3.sh": `echo $'a\\'b'; ./led5.sh #'\n./big.sh\ntrap '${EVALS}true' EXIT\n`,
	"led5.sh": "./gets.sh; ./late.sh\n",
	"gets.sh": `curl https://example.com/${"a".repeat(75)}\n`.repeat(30),
	"late.sh": `${padding(500)}${DELETE}\n`,
	// And within main's one sum, where its reading as bash was made.
	"part4.sh": `echo $'a\\'b'; ./led5.sh #'\n./calls.sh\ntrap '${EVALS}true' EXIT\n`,
	// Past main's one sum, two texts whose readings as bash alone
	// find something: forty evals in the first, a delete in the next.
	"part5.sh": `./burn5.sh; ./api5.sh; ./big.sh\ntrap '${EVALS}true' EXIT\n`,
	"burn5.sh": `echo $'a\\'b'; ${EVALS}true #'\n`,
	"api5.sh": `echo $'a\\'b'; ${API_DELETE} #'\n`,
	// One text under two names, the second run by a trap's words alone
	// after a file that spends the readings as bash.
	"two.sh": "./same-a.sh; ./big.sh\ntrap './burn5.sh; ./same-b.sh' EXIT\n",
	"same-a.sh": `${API_PUT}\necho $'a\\'b'; ${API_DELETE} #'\n`,
	"same-b.sh": `${API_PUT}\necho $'a\\'b'; ${API_DELETE} #'\n`,
	// Files only traps' words run, which main never read.
	"trap5.sh": `echo $'a\\'b'; ${API_DELETE} #'\ntrap './mid5.sh' EXIT\n`,
	"mid5.sh": "trap './big.sh' EXIT\n",
	// One text under two names, the lesser reading first: `same-a.sh`
	// past main's sum once `burn6.sh` spent those readings', then
	// `same-b.sh`, which only the reading as bash leads to.
	"rev.sh":
		"./burn6.sh; ./same-a.sh; ./big.sh\necho $'a\\'b'; ./same-b.sh #'\n",
	"burn6.sh": `echo $'a\\'b'; ${"eval ".repeat(6)}curl https://example.com/${"a".repeat(14)} #'\n`,
	// Three files past main's sum as reckoned here, each with a delete
	// only the reading as bash finds.
	"trap7.sh": "./d1.sh; ./d2.sh; ./d3.sh\ntrap './mid5.sh' EXIT\n",
	"d1.sh": `echo $'a\\'b'; ${API_DELETE}1 #'\n`,
	"d2.sh": `echo $'a\\'b'; ${API_DELETE}2 #'\n`,
	"d3.sh": `echo $'a\\'b'; ${API_DELETE}3 #'\n`,
	// A file only the reading as bash leads to, whose own spends that
	// reading's sum, before one only a trap's words run.
	"part6.sh": `echo $'a\\'b'; ./burn5.sh #'\n./big.sh\ntrap './api5.sh' EXIT\n`,
	// A file main's own reading runs, run again by the reading as bash
	// under another spelling, after a file only that reading leads to.
	"anew.sh":
		"./long8.sh\necho $'a\\'b'; ./led8.sh; cd d; cd ..; ./long8.sh #'\n",
	"long8.sh": `curl https://example.com/${"a".repeat(75)}\n`.repeat(38),
	"led8.sh": `${API_DELETE}\n`,
	"turn8.sh":
		"./long8.sh; ./led8.sh\necho $'a\\'b'; cd d; cd ..; ./led8.sh; ./long8.sh #'\n",
	// The long file run again as bash by another program, and the file
	// with the delete after it, both under another spelling.
	"py8.sh":
		"./long8.sh; ./led8.sh\necho $'a\\'b'; cd d; cd ..; python3 ./long8.sh; ./led8.sh #'\n",
	// Two files main looks for under two spellings each, the second naming
	// a delete in a comment alone.
	"twice8.sh": "cd d; cd ..; ./only8.sh; ./words8.sh\n",
	"only8.sh": `curl https://example.com/${"b".repeat(75)}\n`.repeat(38),
	"words8.sh": `# ${DELETE}\n`,
	// One whose own reading runs a file that only as bash runs the delete,
	// and whose reading as bash runs a file that runs a long one.
	"order9.sh": "./hid9.sh\necho $'a\\'b'; ./runs9.sh #'\n",
	"hid9.sh": "echo $'a\\'b'; ./led8.sh #'\n",
	"runs9.sh": "./only8.sh\n",
	// One file run under two spellings, that only as bash runs another.
	"two9.sh": "./hidw9.sh; cd d; cd ..; ./hidw9.sh\n",
	"hidw9.sh": "echo $'a\\'b'; ./words8.sh #'\n",
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string, reading?: number) =>
	judgeWithScripts(command, PROD, read, reading);

describe("a file read as it stands before any is read with its words", () => {
	// Main asks about each of these. The fifteenth commit's head
	// answered null: with the characters spent on words every file
	// was judged as a program's, which knows eight programs by name.
	it.each([
		["of four verbs, sixteen thousand characters long", "./ops4-api.sh up"],
		["of three verbs, forty-five thousand long", "./ops3-api.sh up"],
	])(
		"asks about a delete in a script %s, whose words spend the reading",
		(_, command) => {
			const found = judged(command);

			expect(found?.grave).toEqual([API_DELETE]);
			expect(found?.unread).toEqual([command.replace(" up", "")]);
		},
	);

	it("asks about a helper's delete at every reading that reads it as it stands", () => {
		// 8,450 characters read and judge each file once, as main does.
		for (let reading = 8_450; reading < 40_000; reading += 350)
			expect(
				judged("bash g1.sh", reading)?.grave[0],
				`${reading} characters`,
			).toContain(API_DELETE);
	});

	it("names the helper unread until the reading takes both its runs' words", () => {
		expect(judged("bash g1.sh", 33_000)?.unread).toEqual(["./api.sh"]);
		expect(judged("bash g1.sh", 34_000)?.unread).toEqual([]);
	});

	it("judges a file again as it stands for a project only another's words name", () => {
		const found = judged("bash point.sh acme prod; bash bare.sh");

		expect(judged("bash bare.sh")).toBeNull();
		expect(found?.grave).toEqual([BARE_DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("asks about a delete judged at first where a project the words name isn't judged for", () => {
		const two: CloudJudgement = {
			projects: [...PROD.projects, { id: "bolt-prod", number: "444455556666" }],
		};
		const found = judgeWithScripts(
			"bash point.sh bolt prod; ./ops4-api.sh up",
			two,
			read,
		);

		expect(found?.projects).toEqual(["acme-prod", "bolt-prod"]);
		expect(found?.grave).toEqual([API_DELETE]);
		expect(found?.unread).toEqual(["./ops4-api.sh"]);
	});

	it("judges a file too long to read at first as a program's, and names it unread", () => {
		const found = judged("bash words.sh x", 1_000);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./long.sh (a program's script, whose calls can't be read)",
		]);
		// Named in main's order: the file its reading found, then the one
		// whose words weren't filled in.
		expect(found?.unread).toEqual(["./long.sh", "words.sh"]);
	});

	it("reads a file only its runner's words name each time it is run", () => {
		const found = judged("bash go.sh kc");

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("keeps a file's place from the files that other files' words name", () => {
		const words = (from: number) =>
			Array.from({ length: 9 }, (_, at) => `n${from + at}`).join(" ");
		const found = judged(
			`bash nine.sh ${words(0)}; bash nine2.sh ${words(9)}; bash last.sh`,
		);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts.slice(0, 4)).toEqual([
			"nine.sh",
			"nine2.sh",
			"last.sh",
			"./del.sh",
		]);
		expect(found?.scripts).toHaveLength(16);
		expect(found?.unread).not.toContain("./del.sh");
	});
});

// The fifteenth round: what is read first is what main reads, in
// main's order, so that no other reading takes a file's place.
describe("the files read first after a `cd`", () => {
	it.each([
		[
			"under the folder moved to, then where the command started",
			"cd a && bash x.sh",
			["a/x.sh", "x.sh"],
		],
		[
			"a file's own from the folder it is first run in",
			"cd a && bash /srv/runs-x.sh",
			["/srv/runs-x.sh", "a/x.sh", "./x.sh"],
		],
		[
			"where the command started alone, once a `cd` isn't plain",
			'cd "$X"; cd /abs; bash x.sh',
			["x.sh", "/abs/x.sh"],
		],
	])("are %s", (_what, command, scripts) => {
		expect(judged(command)?.scripts).toEqual(scripts);
	});

	it("have one found past them, with no sum left to read it, judged by its words", () => {
		// After a `cd` nobody can follow, `kc.sh` is no file of the first
		// reading: it is found once the sum is spent, so nothing judged
		// it as it stood either.
		const found = judged("cd rel[12]; bash /srv/padded.sh", 356);

		expect(found?.grave).toEqual([byWords("kc.sh")]);
	});
});

describe("a file only a word names, too long for the reading", () => {
	it("is judged as a program's, and named unread", () => {
		const found = judged("./go.sh long", 3_000);

		expect(judged("./go.sh long")?.grave).toEqual([DELETE]);
		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./long.sh (a program's script, whose calls can't be read)",
		]);
		expect(found?.unread).toEqual(["./long.sh", "./go.sh"]);
	});
});

describe("a script of many verbs that runs its own with its words", () => {
	// Each is asked about on the fifteenth commit's head, for a plain
	// apply, by the readings or the characters its words spend. Main
	// records.
	it.each([
		["five of them", "./ops5.sh up"],
		["four, run twice in one command", "./ops4.sh build && ./ops4.sh up"],
		[
			"four, from a folder the command moves to",
			"cd /srv/tools && ./ops4.sh up",
		],
		["four, and sources two files", "./ops4s.sh up"],
		["four, twelve thousand characters long", "./ops4-12k.sh up"],
	])("records one that runs %s", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("asks about one sixteen thousand characters long, and names it unread", () => {
		const found = judged("./ops4-16k.sh up");

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([APPLY]);
		expect(found?.unread).toEqual(["./ops4-16k.sh"]);
	});
});

describe("a file's first judging, where the other readings spent their sum", () => {
	// Main read each file once and judged it once by its own reading,
	// from one sum. Each of these it records, and the round before
	// answered nothing, or named a file where main named the call.
	it.each([
		["a quote tears it, so it is read twice", "bash torn.sh", 16_000],
		["a variable in it stands for many words", "bash held.sh", 6_000],
	])("is made as main made it where %s", (_, command, reading) => {
		const found = judged(command, reading);

		expect(found?.grave).toEqual([API_DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("is made as main made it, and named unread, where a file only its trap runs is long", () => {
		// Main never read the trap's file. Its reading is counted against
		// main's sum here all the same, which is then too spent to judge
		// the first: so that one is named unread besides.
		const found = judged("bash trapped.sh", 16_000);

		expect(found?.grave).toEqual([API_DELETE]);
		expect(found?.unread).toEqual(["trapped.sh", "./tail.sh"]);
	});

	it("finds what only main's reading as bash finds", () => {
		expect(judged("bash quoted.sh", 16_000)?.grave).toContain(DELETE);
	});

	it("follows no variable in that reading as bash, as main followed none", () => {
		expect(judged("bash quoted-held.sh", 16_000)?.grave).toEqual([DELETE]);
	});

	it("counts a program's file grave where main's sum ran out before it", () => {
		// Main paid for reading both twins and judging both from its one
		// sum, which the second judging ended: it read no call of the
		// program's file, and counted it grave.
		const found = judged(
			"bash twin-a.sh; bash twin-b.sh; python look.py",
			16_000,
		);

		expect(found?.grave).toEqual([
			"script by python naming kubectl in look.py (a program's script, whose calls can't be read)",
		]);
		expect(judged("bash twin-a.sh; python look.py", 16_000)?.grave).toEqual([]);
	});

	it("names a file unread, as main named it, where main's sum ran out on it", () => {
		// Main paid 340 to read the two and 300 to judge the first: its
		// sum ended on the second, which it named unread and counted
		// grave for the program it names. Another sum judges it here and
		// finds a `get`; it is named as main named it all the same.
		const found = judged("bash pad.sh; bash harmless.sh", 700);

		expect(found?.grave).toEqual([
			"script by bash naming kubectl in harmless.sh (a program's script, whose calls can't be read)",
		]);
		expect(found?.unread).toEqual(["harmless.sh"]);
	});

	it("names none where main's sum ran out on a later file that names no program", () => {
		expect(judged("bash harmless.sh; bash pad.sh", 700)).toBeNull();
	});

	it("reads no words of a file main's sum ran out on from a sum that has more", () => {
		// Main read `pad.sh` once for each path and judged it for each:
		// 1,250 by the second file. Read here once, the other sum has
		// enough left to find the `get`, which main couldn't read.
		const found = judged("bash pad.sh; bash ./pad.sh; bash harmless.sh", 1_200);

		expect(found?.grave).toEqual([
			"script by bash naming kubectl in harmless.sh (a program's script, whose calls can't be read)",
		]);
	});
});

describe("what main's reading as bash found, where the other readings spent their sum", () => {
	// Main reads no `trap`'s words. Read here, forty `eval`s spend the
	// sum the steps are read from, and with it went the file main's
	// reading as bash runs: the delete passed unasked.
	it.each([
		["in the file itself", "bash burnt.sh", ["burnt.sh", "./del.sh"]],
		[
			"in a file before it",
			"bash burner.sh; bash asbash.sh",
			["burner.sh", "asbash.sh", "./del.sh"],
		],
	])("follows the file it runs, the sum spent %s", (_, command, scripts) => {
		const found = judged(command, 16_000);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts).toEqual(scripts);
	});

	it("keeps the call it found where the sum for such readings is spent sooner than main's", () => {
		// The steps are read as bash twice here and once on main, so the
		// judging's reading is cut short here alone: by its words the
		// file names a `$'\x64elete'`, which nobody counts grave.
		const found = judged("bash hexed.sh", 16_000);

		expect(found?.grave).toEqual([DELETE]);
	});

	it("names a file unread where main's sum for such readings ran out on it", () => {
		// Main read it as bash for its steps and again to judge it, from
		// one sum the second ended. Each is paid from a sum of its own
		// here, and the two are reckoned together. Each `eval` among a
		// command's words is read once, so a sum main's reading spent
		// reads the file whole here: the sums that run out are smaller.
		const found = judged("bash evals.sh", 6_000);

		expect(found?.grave).toContain(DELETE);
		expect(found?.grave).toContain(byWords("evals.sh"));
		expect(found?.unread).toEqual(["evals.sh"]);
		expect(judged("bash evals.sh", 3_000)?.grave).toEqual([
			byWords("evals.sh"),
		]);
	});

	it("names no file so that was never read as bash", () => {
		const found = judged("bash evals.sh; bash harmless.sh", 6_000);

		expect(found?.grave).toContain(byWords("evals.sh"));
		expect(found?.grave).not.toContain(byWords("harmless.sh"));
	});

	it("reckons a file followed once more as read as bash once more", () => {
		const twice = judged("bash evals.sh; cd g1; bash ../evals.sh", 12_000);

		expect(twice?.grave).toContain(byWords("evals.sh"));
		expect(judged("bash evals.sh", 12_000)?.grave).not.toContain(
			byWords("evals.sh"),
		);
	});

	// Main read a file only that reading led to, and all it runs,
	// after the rest and from that reading's sum, which the readings
	// as bash before it had spent from: read from the other, the
	// helper was read whole and its call with every word went unasked.
	it("reads a file only that reading led to from that reading's sum", () => {
		const found = judged("bash outer.sh", 80);

		expect(found?.grave).toEqual([byWords("./kc.sh")]);
		expect(found?.unread).toEqual([
			"./kc.sh",
			"./runs-kc.sh",
			"./quoted-run.sh",
		]);
	});

	it("judges such a file from that sum too", () => {
		const found = judged("bash quoted-run.sh", 100);

		expect(found?.grave).toEqual([byWords("./kc.sh")]);
		expect(found?.unread).toEqual(["./kc.sh", "quoted-run.sh", "./runs-kc.sh"]);
	});

	it("reads such a file before any that main never read", () => {
		// Sixteen files are read: the fifteen of the `trap` would fill them.
		const found = judged("bash traps.sh", 16_000);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts.slice(0, 2)).toEqual(["traps.sh", "./del.sh"]);
	});

	it("follows a file that reading led to once more for what main paid", () => {
		// The reading as bash has one sum: `wide.sh`, 5,010 a following,
		// is followed twice within 12,000, and paid for twice over it
		// would not be, with nothing said of what it runs from `d`.
		const found = judged("bash again.sh", 12_000);

		expect(found?.grave).toContain(DELETE);
		expect(found?.scripts).toContain("d/under.sh");
	});

	it("follows one once more by its own reading where the sum can't pay for its reading as bash too", () => {
		// `wide2.sh` holds a dollar-quoted string, so each following is
		// its own reading and one as bash, 3,024 apiece. Within 11,000 the
		// second pays for its own alone, as main's did: what that reading
		// runs from `d` is found, and judged by its words.
		const found = judged("bash again2.sh", 11_000);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in d/under.sh (a program's script, whose calls can't be read)",
		]);
		expect(found?.unread).toContain("d/under.sh");
	});

	it("charges nothing for a reading as bash of a text whose own reading the sum can't pay for again", () => {
		// `long3.sh` costs each sum some 5,000 the first time. The second
		// time main's own reading stopped, so its reading as bash was
		// never made: that sum still read `led.sh`, and what it runs.
		const found = judged("bash apart.sh", 9_000);

		expect(found?.unread).toContain("./long3.sh");
		expect(found?.grave).toContain(DELETE);
	});

	it("charges nothing for a reading as bash of a text judged past main's one sum", () => {
		// Main's sum was spent once `big.sh` was read, so it judged
		// `calls.sh` no further, and never as bash: that reading and its
		// 38 calls, some 7,700, would leave the 1,600 of `api-del.sh`
		// unpaid, and `curl` is no program a file is known by.
		const found = judged("bash apart2.sh", 9_000);

		expect(found?.unread).toContain("./calls.sh");
		expect(found?.grave).toContain(API_DELETE);
	});

	it("pays the readings as bash of the texts judged past main's one sum from one sum between them", () => {
		// Main's sum was spent once `big.sh` was read, so it read neither
		// text as bash and asked nothing. Each given that reading's sum
		// anew here, sixteen such texts took thirteen times main's time:
		// so the first's evals spend what the second would be read from.
		const found = judged("bash part5.sh", 5_500);

		expect(found).toBeNull();
	});

	it("reads a text as bash where files only a trap's words run spent main's sum as reckoned here", () => {
		// Main never read `mid5.sh` or `big.sh`, so its sum stood
		// and its reading as bash found the delete. Their reading is
		// counted against main's sum here, which says nothing of what
		// main read as bash.
		const found = judged("bash trap5.sh", 500);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("reads the next text as bash from no more than a led file left of the one sum", () => {
		// `burn5.sh` is led to by the reading as bash alone, and its
		// evals spend the sum every such reading is paid from. So the
		// delete is the reading as ever's, and the reading as bash
		// finds nothing to name a file unread for. Left out of the sum,
		// `api5.sh` would be read from more than was left, its delete
		// found again there and three files named unread with it.
		const found = judged("bash part6.sh", 14_000);

		expect(found?.grave).toEqual([API_DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("reads each text past main's sum as reckoned here from what the one before it left", () => {
		// Main never read `mid5.sh` or `big.sh`, so its one sum paid the
		// three readings as bash in turn. Charged again for the ones
		// before it, the third would be cut.
		const found = judged("bash trap7.sh", 700);

		expect(found?.grave).toEqual([
			`${API_DELETE}1`,
			`${API_DELETE}2`,
			`${API_DELETE}3`,
		]);
	});

	it("keeps what main found in a text under a later name where the first is judged with less", () => {
		// `same-a.sh` is judged past main's sum, after `burn6.sh` spent
		// those readings' sum, and finds its write alone. The same text
		// as `same-b.sh`, a file only the reading as bash led to, is
		// read from that reading's own sum, as main read it.
		const found = judged("bash rev.sh", 5_500);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("keeps what main found in a text under its first name where a second is judged with less", () => {
		// Main judged `same-a.sh` within its sum, as bash too. The same
		// text as `same-b.sh` is judged past it, once `burn5.sh` spent those
		// readings' sum, and finds its write alone: which is added to it.
		const found = judged("bash two.sh", 9_000);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("judges a file main ran, run again as bash under another spelling, from main's own sum", () => {
		// `long8.sh` is run by main's own reading, and again by the
		// reading as bash under another folder's spelling. Main judged it
		// from its own sum first, so `led8.sh`, which only that reading
		// leads to, still has the sum those readings are paid from.
		const found = judged("bash anew.sh", 6_000);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("judges the files read anew as bash in that reading's turn", () => {
		// Main's own reading runs `long8.sh` and then `led8.sh`, and has
		// nothing left for the second. Its reading as bash runs both again
		// under another spelling, `led8.sh` first: so main judged that one
		// anew before the long one spent the sum, and so it is here.
		const found = judged("bash turn8.sh", 6_000);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("judges no file as a shell's again that the reading as bash hands another program", () => {
		// The reading as bash runs `long8.sh` again by `python3`, which main
		// read by its words and charged that reading's sum no judging for:
		// so `led8.sh`, run again after it, is judged anew from that sum.
		const found = judged("bash py8.sh", 6_000);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("reads what only the readings as bash found first in, first read", () => {
		// Main read all that waited on its reading as bash before any file
		// one of them runs: `led8.sh`, found a file deeper than `runs9.sh`,
		// ahead of the long file that one runs, which then spent the sum.
		const found = judged("bash order9.sh", 6_000);

		expect(found?.grave).toEqual([API_DELETE]);
	});

	it("pays the reading as bash of a file each time it is followed", () => {
		const found = judged("bash two9.sh", 280);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./words8.sh (a program's script, whose calls can't be read)",
		]);
	});

	it("judges a file once for each spelling main read it by", () => {
		// Past a `cd` main looked for each file under two spellings, and
		// read and judged `only8.sh` under both: its sum ran out there, so
		// it named `words8.sh` unread and asked about it by its words.
		const found = judged("bash twice8.sh", 20_000);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./words8.sh (a program's script, whose calls can't be read)",
		]);
		expect(found?.unread).toEqual(["./only8.sh", "./words8.sh"]);
	});

	it("still charges the readings as bash for a file only they led to, past main's one sum", () => {
		// Main's sum was spent once `big.sh` was read. `gets.sh`, which
		// only the reading as bash runs, costs that reading's sum its
		// 3,000 and its thirty calls all the same: `late.sh` is past it,
		// as on main, and is known by its words alone.
		const found = judged("bash part3.sh", 5_500);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./late.sh (a program's script, whose calls can't be read)",
		]);
	});

	it("charges the readings as bash for a text judged within main's one sum", () => {
		// Within 13,250 main's sum pays for `calls.sh` whole, so main
		// read it as bash too, some 7,700 of that reading's sum: what is
		// left can't pay for `gets.sh`, and `late.sh` is past it.
		const found = judged("bash part4.sh", 13_250);

		expect(found?.grave).toEqual([
			"script by path naming kubectl in ./late.sh (a program's script, whose calls can't be read)",
		]);
	});
});
