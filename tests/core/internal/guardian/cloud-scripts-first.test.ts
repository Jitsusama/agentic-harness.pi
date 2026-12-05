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

const BARE_DELETE = "gcloud compute instances delete vm-1 --zone z";

/** A comment line of `length` characters, as a long script has many. */
const padding = (length: number) => `#${"-".repeat(length)}\n`;

/** A variable that holds a long call, used two hundred times for a read. */
const HELD = `K="kubectl --context acme-prod -n ${"n".repeat(180)}"\n${"$K get pods\n".repeat(200)}`;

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
		["a file only its trap runs is long", "bash trapped.sh", 16_000],
		["a quote tears it, so it is read twice", "bash torn.sh", 16_000],
		["a variable in it stands for many words", "bash held.sh", 6_000],
	])("is made as main made it where %s", (_, command, reading) => {
		const found = judged(command, reading);

		expect(found?.grave).toEqual([API_DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("finds what only main's reading as bash finds", () => {
		expect(judged("bash quoted.sh", 16_000)?.grave).toEqual([DELETE]);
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
});
