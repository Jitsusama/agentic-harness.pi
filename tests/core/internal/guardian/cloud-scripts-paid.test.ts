import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The fifteenth round on #2783. What a file was found to do as it
// stands held for a shell's file only: a program's was judged last,
// from what the words had left, and only where a reading with words
// reached it. And work was done that nothing paid for: a text read
// before handed on its runs unpaid, a word was walked at each `$1`,
// and each `cd` read every folder so far again.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const APPLY = "kubectl --context acme-prod apply -f app.yaml";

const DELETE = "kubectl --context acme-prod delete ns x";

const API_DELETE =
	"curl -X DELETE https://compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances/i";

const PROGRAM_DELETE =
	'import os\nos.system("gcloud compute instances delete vm-1 --project acme-prod --quiet")\n';

const SAID = (path: string) =>
	`script by python3 naming gcloud in ${path} (a program's script, whose calls can't be read)`;

/** A comment line of `length` characters, as a long script has many. */
const padding = (length: number) => `#${"-".repeat(length)}\n`;

/** `count` lines, each made by its number. */
const lines = (count: number, line: (at: number) => string) =>
	`${Array.from({ length: count }, (_, at) => line(at)).join("\n")}\n`;

/** A script whose `up` runs four of its own verbs with its words. */
const verbs = (name: string, roll: string) =>
	`case "$1" in\n  up) ${["build", "push", "migrate", "roll"]
		.map((verb) => `./${name} ${verb} "$@"`)
		.join("; ")} ;;\n  roll) ${roll} ;;\nesac\n`;

// A folder forty deep, and the file at its end.
const DEEP = Array.from({ length: 40 }, () => "dd").join("/");

const APPLY_WORD = 'kubectl --context acme-prod apply -f "$1"\n';

const FILES: Record<string, string> = {
	// More readings than are made, each with a word of its own.
	"warm.sh": lines(1030, (at) => `./say.sh step-${at}`),
	"say.sh": 'echo "$1"\n',
	// A file its runner's words reach from another folder first, so
	// that past the readings it isn't read from where it stood.
	"moves.sh": '(cd "$1" && make)\nbash /srv/tools/far.sh\n',
	"/srv/tools/far.sh": "python3 del.py\n./last.sh\n",
	"del.py": PROGRAM_DELETE,
	"last.sh": `${APPLY}\n`,
	// A program's file beside a script whose words spend the reading.
	"tool.sh": padding(16_000) + verbs("tool.sh", "docker push img"),
	"deploy.py":
		'import subprocess\nsubprocess.run("gcloud run deploy api --project acme-prod", shell=True)\n',
	// A program's file that names no project, beside words that do.
	"point.sh": 'gcloud config set project "$1-$2"\n',
	"bare.py": 'import os\nos.system("gcloud compute instances delete vm-1")\n',
	"ops4-25k.sh": padding(25_000) + verbs("ops4-25k.sh", API_DELETE),
	"ops4-12k.sh": padding(12_000) + verbs("ops4-12k.sh", APPLY),
	"/home/me/repo/ops4-12k.sh": padding(12_000) + verbs("ops4-12k.sh", APPLY),
	// A file that moves forty folders down, one at a time.
	"down.sh": `${"cd dd\n".repeat(40)}bash there.sh\n${DELETE}\n`,
	[`${DEEP}/there.sh`]: "echo there\n",
	// A word walked at each place it is put.
	"walks.sh": `: ${"$1 ".repeat(200)}\n${APPLY}\n`,
	// A heredoc named on each long line.
	"here.sh":
		`true ${"x".repeat(300)}; cat <<EOF\nhello\nEOF\n`.repeat(40) + APPLY_WORD,
	// Flags that take a quoted value, over lines a backslash joins.
	"flags.sh":
		'gcloud run deploy "$SVC" \\\n  --region="$REGION" \\\n  --image="$IMAGE" \\\n  --memory="$MEM"\n'.repeat(
			40,
		) + APPLY_WORD,
	"sets2.sh":
		`true ${"x".repeat(300)}; X="$1" Y="$1"\n`.repeat(40) + APPLY_WORD,
	// A file that moves and runs itself, so that thousands of folders'
	// readings make one long text.
	"/srv/self.sh":
		padding(110_000) +
		["a", "b", "c", "d"].map((to) => `cd ${to}\n/srv/self.sh\n`).join(""),
	// A file only a word names, which runs another.
	"names.sh": './"$1".sh $2\n',
	"t.sh": 'echo "$1"\n./u.sh\n',
	"u.sh": `${APPLY}\n`,
	// A program's file that only a script's word names.
	"run.sh": 'python3 "$1"\n',
	// A word that is two words' letters, and those two.
	"two.sh": "kubectl --context acme-prod $2 ns x\n",
	// A parameter that ends a word on each long line.
	"glued.sh": `echo ${"x".repeat(300)} v$1\n`.repeat(40) + APPLY_WORD,
	// Files run from four folders, long in a word, a path and a `cd`.
	"/srv/word.sh": `./x.sh ${"w".repeat(3000)}\n${APPLY}\n`,
	"/srv/path.sh": `./${"p".repeat(3000)}.sh\n${APPLY}\n`,
	"/srv/turn.sh": `cd ${"d".repeat(3000)}/..\n./x.sh\n${APPLY}\n`,
	// A file that moves twenty thousand folders down.
	"far-down.sh": `${lines(20_000, (at) => `cd a${at}`)}./x.sh\n`,
	// A file that moves as the command does before its sixteen runs.
	"moves16.sh": `cd a\ncd b\n${lines(16, (at) => `bash n${at}.sh`)}bash del.sh\n`,
	// Sixteen files only a folder main doesn't look in holds.
	...Object.fromEntries(
		Array.from({ length: 16 }, (_, at) => [`b/n${at}.sh`, "echo hello\n"]),
	),
	"del.sh": `${DELETE}\n`,
	// A wrapper that hands every word it is run with to its program.
	"all.sh": 'kubectl --context acme-prod "$@"\n',
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string, reading?: number) =>
	judgeWithScripts(command, PROD, read, reading);

describe("what a file was found to do as it stands", () => {
	it("asks about a program's file that no reading with words reaches", () => {
		// Main asks. The sixteenth commit's head answered null: past the
		// readings the file that runs it wasn't read from where it stood.
		const found = judged("bash warm.sh; bash moves.sh sub");

		expect(found?.grave).toContain(SAID("del.py"));
	});

	it("asks about what a shell's file does that no reading with words reaches", () => {
		const found = judged("bash warm.sh; bash moves.sh sub");

		expect(found?.grave).toContain(APPLY);
		expect(found?.unread).toEqual(["./say.sh", "/srv/tools/far.sh"]);
	});

	it("records a program's file beside a script whose words spend the reading", () => {
		// Main records. The sixteenth commit's head asked: the file was
		// judged last, with nothing left to read its call by.
		const found = judged("./tool.sh up && python3 deploy.py");

		expect(found?.writes).toEqual([
			"script by python3 naming gcloud in deploy.py (a program's script, whose calls can't be read)",
		]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual(["./tool.sh"]);
	});

	it("judges a program's file nothing was found in beside a project the words name", () => {
		const found = judged("bash point.sh acme prod; python3 bare.py");

		expect(judged("python3 bare.py")).toBeNull();
		expect(found?.grave).toEqual([SAID("bare.py")]);
	});

	it("asks about a delete judged at first where the reading runs out before a project the words name", () => {
		const two: CloudJudgement = {
			projects: [...PROD.projects, { id: "bolt-prod", number: "444455556666" }],
		};
		const found = judgeWithScripts(
			"bash point.sh bolt prod; ./ops4-25k.sh up",
			two,
			read,
		);

		expect(found?.grave).toEqual([
			"gcloud config set project $1-$2",
			API_DELETE,
		]);
		expect(found?.unread).toEqual(["./ops4-25k.sh", "point.sh"]);
	});

	it("keeps for a file main reads its place from files only other folders hold", () => {
		// Main looks under `a/b` and where the command started; the
		// folders a `cd` in brackets would leave are looked in after.
		const runs = Array.from({ length: 16 }, (_, at) => `bash n${at}.sh`);
		const found = judged(`cd a; cd b; ${runs.join("; ")}; bash del.sh`);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts[0]).toBe("del.sh");
	});

	it("keeps it for a file main reads that another file runs so", () => {
		const found = judged("bash moves16.sh");

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts.slice(0, 2)).toEqual(["moves16.sh", "del.sh"]);
	});

	it("asks about what a file names as it stands where a later run of it isn't read", () => {
		// The file a word names is read with no word, then past the
		// readings with one: what it runs wasn't read with that word.
		const found = judged("./names.sh t; bash warm.sh; ./names.sh t x");

		expect(judged("./names.sh t; ./names.sh t x")?.grave).toEqual([]);
		expect(found?.grave).toEqual([APPLY]);
		expect(found?.unread).toEqual(["./say.sh", "./t.sh"]);
	});

	it("asks about a program's file that only a script's word names", () => {
		const found = judged("bash run.sh del.py");

		expect(found?.grave).toEqual([SAID("del.py")]);
		expect(found?.scripts).toEqual(["run.sh", "del.py"]);
	});

	it("reads a command's own steps unpaid, and its files where they can't be placed", () => {
		// Thirty characters place no folder of forty, and read no file:
		// the file is found as main finds it, and judged as a program's.
		const found = judged(`cd ${"d".repeat(40)} && bash del.sh`, 30);

		expect(found?.grave).toEqual([
			"script by bash naming kubectl in del.sh (a program's script, whose calls can't be read)",
		]);
		expect(found?.unread).toEqual(["del.sh"]);
	});

	it("reads such a file with the words the command runs it with", () => {
		// Four hundred characters place no folder of three hundred, and
		// read the file: its call with every word is asked about.
		const found = judged(
			`cd ${"d".repeat(300)} && bash all.sh delete ns x`,
			400,
		);

		expect(found?.grave).toContain(DELETE);
		expect(found?.unread).toEqual(["all.sh"]);
	});
});

describe("what reading a script with its words is paid for", () => {
	it("reads a file once for the same words, from each folder it is run from", () => {
		// Twice 341 readings; filled and judged, they are 341.
		const found = judged("cd /home/me/repo && ./ops4-12k.sh up");

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("pays for each folder a file's `cd`s lead to, and keeps the file a shell's past them", () => {
		// Its forty `cd`s and the file it runs are placed in eight
		// folders by then, for about five thousand characters.
		const short = judged("bash down.sh", 3_000);
		const whole = judged("bash down.sh", 10_000);

		expect(short?.writes).toEqual([DELETE]);
		expect(short?.unread).toEqual(["down.sh"]);
		expect(whole?.writes).toEqual([DELETE]);
		expect(whole?.unread).toEqual([]);
	});

	it("pays for a word by its length at each place it is put", () => {
		const word = " ".repeat(500);

		expect(judged("bash walks.sh x", 20_000)?.unread).toEqual([]);
		expect(judged(`bash walks.sh '${word}'`, 20_000)?.unread).toEqual([
			"walks.sh",
		]);
	});

	it("pays for the line read back at each heredoc it names", () => {
		// Five lengths of 13,122, and forty lines of 310 read back.
		const short = judged("bash here.sh app.yaml", 70_000);
		const whole = judged("bash here.sh app.yaml", 79_000);

		expect(short?.unread).toEqual(["here.sh"]);
		expect(whole?.grave).toEqual([]);
		expect(whole?.unread).toEqual([]);
	});

	it("reads no line back for a flag's value, which sets no variable", () => {
		// Read back at each of its 120 quotes, the lines would take
		// seven thousand characters more.
		const found = judged("bash flags.sh app.yaml", 31_000);

		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("pays for a line again at each variable set on it", () => {
		// One set on each line is read within 77,000; two take the
		// line once more.
		const short = judged("bash sets2.sh app.yaml", 85_000);
		const whole = judged("bash sets2.sh app.yaml", 92_000);

		expect(short?.unread).toEqual(["sets2.sh"]);
		expect(whole?.grave).toEqual([]);
		expect(whole?.unread).toEqual([]);
	});

	it("keeps one text for the readings that make it alike", () => {
		// Each of 5,120 readings makes the same 110,000 characters,
		// which kept apart are more than one string holds.
		// Nothing is found in it; it is named unread, not read whole.
		expect(judged("/srv/self.sh")).toMatchObject({
			projects: [],
			writes: [],
			grave: [],
			unread: ["/srv/self.sh"],
		});
	});

	it("places a file's runs first without reading each folder again", () => {
		// Read whole for each thing placed in it, twenty thousand
		// folders held a command twelve seconds.
		const from = performance.now();

		// Nothing is found in it; it is named unread, not read whole.
		expect(judged("bash far-down.sh")).toMatchObject({
			projects: [],
			writes: [],
			grave: [],
			unread: ["far-down.sh"],
		});
		expect(performance.now() - from).toBeLessThan(4000);
	});

	it("fills a file again for two words whose letters are one word's", () => {
		const found = judged("./two.sh getdelete; ./two.sh get delete");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("reads no line back for a parameter that ends a word", () => {
		// Read back at each, its forty lines would take twelve
		// thousand characters more than the 63,500 it is read within.
		const found = judged("bash glued.sh app.yaml", 66_000);

		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it.each([
		["each word it is run with", "/srv/word.sh"],
		["its path", "/srv/path.sh"],
		["the folder a `cd` names", "/srv/turn.sh"],
	])(
		"pays to place a run in each folder by the length of %s",
		(_what, path) => {
			// Four folders: read and judged within 6,500 characters, and
			// placed within 24,500.
			const command = `cd a; cd b; cd c; bash ${path}`;

			expect(judged(command, 12_000)?.unread).toEqual([path]);
			expect(judged(command, 26_000)?.unread).toEqual([]);
		},
	);
});

// The risk register's row on a script past the sixteenth. A file
// named past the limit was said only where something else was
// found: with nothing found the answer was null, so a delete in
// the seventeenth file ran with no word that it went unread.
describe("a command whose files go unread where nothing read reaches production", () => {
	const quiet = (count: number) =>
		Array.from({ length: count }, (_, at) => `bash q${at}.sh`).join("; ");
	const fetched = (path: string) =>
		path === "last.sh" ? `${DELETE}\n` : "true\n";

	it("names each file left unread, with nothing found to do", () => {
		const found = judgeWithScripts(`${quiet(16)}; bash last.sh`, PROD, fetched);

		expect(found).toMatchObject({
			projects: [],
			writes: [],
			grave: [],
			graveIn: [],
			unread: ["last.sh"],
		});
		expect(found?.scripts).toHaveLength(16);
	});

	it("is still judged by a file within the limit", () => {
		const found = judgeWithScripts(`${quiet(15)}; bash last.sh`, PROD, fetched);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("is nothing where each file was read and none reaches production", () => {
		expect(judgeWithScripts(quiet(16), PROD, fetched)).toBeNull();
	});
});
