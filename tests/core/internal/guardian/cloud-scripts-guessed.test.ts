import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// HBZALA's read of #2836 at 3baf96df: a quoted word a guess reads as
// commands (`"$(echo case x in y) ; bash a0.sh; ... esac)"`, which
// bash keeps as text) named sixteen files, and those took the sixteen
// places a command's files are read among. The file run below it, and
// the delete that one's trap runs, went unread: main asked, the head
// said nothing. What only a guess runs is now read after all the
// rest and counted apart, so it keeps no path, file or reading from
// what the text's own readings run. It is paid for apart too, from a
// sum of its own: sixteen large files, or one long way of `cd`s, had
// spent the sums a file run with words is read, filled, placed and
// judged from.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE = "gcloud projects delete acme-prod";

/** `count` commands on one line, the `at`th made by `one`. */
const many = (count: number, one: (at: number) => string) =>
	Array.from({ length: count }, (_, at) => one(at)).join("; ");

/** A quoted word holding `runs`, which only a guess reads as commands. */
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;

/** Forty files a guess may name, a trap that runs a delete, and the delete. */
const FILES: Record<string, string> = {
	...Object.fromEntries(
		Array.from({ length: 40 }, (_, at) => [`a${at}.sh`, "echo hi\n"]),
	),
	"run.sh": "trap 'bash del.sh' EXIT\n",
	"del.sh": `${DELETE}\n`,
};

/** What `command` is found to do beside FILES and those of `over`. */
const judged = (command: string, over: Record<string, string> = {}) => {
	const files = { ...FILES, ...over };
	return judgeWithScripts(
		command,
		PROD,
		(path) => files[path.replace(/^\.\/(?!~)/, "")],
	);
};

/** A file that runs the file its first word names. */
const HANDS = 'bash "$1"\n';

/** A file that runs its words as a command. */
const RUNS_WORDS = '"$@"\n';

/** A file that hands the delete's file on, so it is read with words. */
const MID = "bash run.sh del.sh\n";

/** Sixteen files of comments, no two alike, 1.1 million characters each. */
const LARGE = Object.fromEntries(
	Array.from({ length: 16 }, (_, at) => [
		`a${at}.sh`,
		`# ${at}\n${`#${"-".repeat(79)}\n`.repeat(13_581)}`,
	]),
);

/** A long way of `cd`s, each placed in every folder it may leave. */
const far = (between: string) =>
	[
		`cd ${"l".repeat(4097)}`,
		...Array.from({ length: 28_000 }, (_, at) => `cd n${at}`),
	].join(between);

describe("files only a guess runs", () => {
	const sixteen = guess(many(16, (at) => `bash a${at}.sh`));
	const forty = guess(many(40, (at) => `bash a${at}.sh`));

	it.each([
		["a line below it", `${sixteen}\nbash run.sh\n`],
		["the same line", `${sixteen}; bash run.sh\n`],
		[
			"a heredoc that holds it",
			`cat <<EOF\n${sixteen.slice(3, -1)}\nEOF\nbash run.sh\n`,
		],
		[
			"a heredoc whose writer runs them",
			`cat <<EOF\n$(${many(16, (at) => `bash a${at}.sh`)})\nEOF\nbash run.sh\n`,
		],
		[
			"a heredoc that holds it, named as bash may read otherwise",
			`cat <<\`x\`\n${many(16, (at) => `bash a${at}.sh`)}\n\`x\`\nbash run.sh\n`,
		],
	])("take no place from a trap's script run on %s", (_, text) => {
		expect(judged(text)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
		expect(asFile?.unread).toEqual([]);
		expect(asFile?.scripts).toContain("a15.sh");
	});

	it.each([
		["sixteen", sixteen],
		["forty", forty],
	])("take no place from a file a word names, %s of them", (_, word) => {
		const text = `${word}\nbash run.sh del.sh\n`;
		const over = { "run.sh": HANDS };
		expect(judged(text, over)?.grave).toEqual([DELETE]);
		expect(judged("bash e.sh", { ...over, "e.sh": text })?.grave).toEqual([
			DELETE,
		]);
	});

	it("take no path looked for from the rest", () => {
		const word = guess(many(1100, (at) => `bash none${at}.sh`));
		expect(judged(`${word}\nbash run.sh\n`)?.grave).toEqual([DELETE]);
		const handed = judged(`${word}\nbash run.sh del.sh\n`, { "run.sh": HANDS });
		expect(handed?.grave).toEqual([DELETE]);
	});

	it("take no reading from a file read again with its words", () => {
		const word = guess(many(1100, (at) => `bash a0.sh w${at}`));
		const found = judged(`${word}\nbash del.sh\nbash run.sh\n`, {
			"run.sh": `bash del.sh ${DELETE}\n`,
			"del.sh": RUNS_WORDS,
		});
		expect(found?.grave).toContain(DELETE);
	});

	it("take no reading past the depth from one read there with its words", () => {
		const found = judged("bash p.sh; bash q.sh", {
			"p.sh": `${guess("bash a0.sh; bash c2.sh")}\n`,
			"c2.sh": "bash c3.sh\n",
			"c3.sh": "bash c4.sh\n",
			"c4.sh": `${many(4200, (at) => `bash a0.sh w${at}`)}\n`,
			"q.sh": "bash del.sh; bash m2.sh\n",
			"m2.sh": "bash m3.sh\n",
			"m3.sh": "bash m4.sh\n",
			"m4.sh": `bash del.sh ${DELETE}\n`,
			"del.sh": RUNS_WORDS,
		});
		expect(found?.grave).toContain(DELETE);
	});

	it("take none through the files a guessed file runs", () => {
		const text = `${guess("bash g.sh")}\nbash run.sh del.sh\n`;
		const over = {
			"g.sh": `${many(40, (at) => `bash a${at}.sh`)}\n`,
			"run.sh": 'bash r2.sh "$1"\n',
			"r2.sh": HANDS,
		};
		expect(judged(text, over)?.grave).toEqual([DELETE]);
	});

	it("take none where each is sourced by a file run with words", () => {
		const text = `${guess(many(40, (at) => `. a${at}.sh`))}\nbash run.sh del.sh\n`;
		const found = judged("bash e.sh w", { "e.sh": text, "run.sh": HANDS });
		expect(found?.grave).toEqual([DELETE]);
	});

	it.each([
		["as they stand", ""],
		["with a word each", " x"],
	])("take no sum from a file handed its name, read %s", (_, word) => {
		const runs = guess(many(16, (at) => `bash a${at}.sh${word}`));
		const text = `${runs}\nbash mid.sh\n`;
		const over = { ...LARGE, "mid.sh": MID, "run.sh": HANDS };
		expect(judged(text, over)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { ...over, "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
	});

	it("take no sum from where a large file below them is judged", () => {
		const runs = guess(many(16, (at) => `bash a${at}.sh`));
		const large = `${"# a delete, further down\n".repeat(48_000)}${DELETE}\n`;
		const over = { ...LARGE, "mid.sh": MID, "run.sh": HANDS, "del.sh": large };
		const found = judged(`${runs}\nbash mid.sh\n`, over);
		expect(found?.grave).toEqual([DELETE]);
	});

	it("take none for the lines read back to tell what their file sets", () => {
		const text = `${guess("bash sets.sh x")}\nbash mid.sh\n`;
		const over = {
			"sets.sh": `${"x=$1 ".repeat(60)}\n`.repeat(2000),
			"mid.sh": MID,
			"run.sh": HANDS,
		};
		expect(judged(text, over)?.grave).toEqual([DELETE]);
	});

	it("take no sum from where the rest's runs are placed", () => {
		const text = `${guess("bash far.sh")}\nbash mid.sh\n`;
		const over = { "far.sh": `${far("\n")}\n`, "mid.sh": MID, "run.sh": HANDS };
		expect(judged(text, over)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { ...over, "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
	});

	it("take none where the guess is itself a long way of cd's", () => {
		const text = `${guess(far("; "))}\nbash run.sh del.sh\n`;
		const over = { "run.sh": HANDS };
		expect(judged(text, over)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { ...over, "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
		expect(asFile?.unread).toEqual([]);
	});

	it("take none for the words their file hands on to each it sources", () => {
		const sources = many(200, (at) => `. b${at}.sh`).replaceAll("; ", "\n");
		const text = `${guess(`bash s.sh ${"w".repeat(100_000)}`)}\nbash mid.sh\n`;
		const over = { "s.sh": `${sources}\n`, "mid.sh": MID, "run.sh": HANDS };
		expect(judged(text, over)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { ...over, "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
	});

	it("look for paths of their own, however many the rest looked for", () => {
		const gone = `${many(30, (at) => `bash gone${at}.sh`)}; bash del.sh`;
		const text = `${many(1000, (at) => `bash none${at}.sh`)}\ncat <<EOF\n$(${gone})\nEOF\n`;
		expect(judged(text)?.grave).toEqual([DELETE]);
		const asFile = judged("bash e.sh", { "e.sh": text });
		expect(asFile?.grave).toEqual([DELETE]);
	});

	// A reading as bash cut short is counted in the sum it is paid from,
	// and a file so cut is judged by its words too and named unread.
	it.each([
		["alone", "", ["g.sh"]],
		["beside one the text runs", "; bash deploy.sh", ["deploy.sh", "g.sh"]],
	])(
		"are named unread where their reading as bash is cut short, %s",
		(_, more, unread) => {
			const long = "echo hi; ".repeat(60);
			const cut = (word: string) =>
				String.raw`echo $'it\'s ${word}'; ${DELETE}; bash -c '${long}'`;
			const files: Record<string, string> = {
				"g.sh": cut("guessing"),
				"deploy.sh": cut("starting"),
			};
			const found = judgeWithScripts(
				`${guess("bash g.sh")}${more}`,
				PROD,
				(path) => files[path],
				2 * cut("guessing").length + 60,
			);
			expect(found?.unread).toEqual(unread);
			expect(found?.grave.join("\n")).toContain("in g.sh");
		},
	);

	it("are read among sixteen of their own beside sixteen the text runs", () => {
		const text = `${many(15, (at) => `bash a${at}.sh`)}\ncat <<EOF\n$(bash del.sh)\nEOF\n`;
		const found = judged("bash e.sh", { "e.sh": text });
		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts).toHaveLength(17);
	});

	it("are left past sixteen of them, as any file past sixteen is", () => {
		const word = guess(`${many(20, (at) => `bash a${at}.sh`)}; bash del.sh`);
		const found = judged("bash e.sh", { "e.sh": `${word}\nbash a39.sh\n` });
		expect(found?.projects).toEqual([]);
	});

	it("are left past the paths looked for, as any file past them is", () => {
		const none = many(1100, (at) => `bash none${at}.sh`);
		const found = judged("bash e.sh", {
			"e.sh": `${guess(`${none}; bash del.sh`)}\n`,
		});
		expect(found?.projects).toEqual([]);
	});
});

// The other way about: what the text's own readings spend, of each
// sum and each count, takes nothing from what only a guess runs.
describe("files only a guess runs, the rest's sums and counts spent", () => {
	const bigs = Array.from({ length: 8 }, (_, at) => `big${at}.sh`);
	const short = (between: string) =>
		[
			`cd ${"l".repeat(300)}`,
			...Array.from({ length: 400 }, (_, at) => `cd n${at}`),
		].join(between);
	const files: Record<string, string> = {
		...FILES,
		...Object.fromEntries(
			bigs.map((path) => [path, `# ${path}\n${"echo a $1\n".repeat(100)}`]),
		),
		"run.sh": HANDS,
		"mid.sh": MID,
		"words.sh": RUNS_WORDS,
		"far.sh": `${short("\n")}\n`,
		"guess.sh": `${guess("bash run.sh del.sh")}\n`,
		"src.sh": ". run.sh\n",
		"sources.sh": `${Array.from({ length: 60 }, (_, at) => `. a${at % 40}.sh`).join("\n")}\n`,
	};
	const within = (
		reading: number,
		command: string,
		over: Record<string, string> = {},
	) =>
		judgeWithScripts(
			command,
			PROD,
			(path) => ({ ...files, ...over })[path],
			reading,
		);
	const large = `${bigs.map((path) => `bash ${path} x`).join("; ")}\n`;

	it.each([
		["handed words", "bash run.sh del.sh"],
		["read as it stands", "bash mid.sh"],
		["read with a word", "bash mid.sh x"],
	])("are %s from a sum of their own", (_, runs) => {
		const found = within(2_000, `${large}${guess(runs)}\n`);

		expect(found?.grave).toEqual([DELETE]);
		expect(new Set(found?.unread)).toEqual(new Set(bigs));
	});

	it.each([
		[
			"the command's",
			600_000,
			`${short("; ")}\n${guess("bash run.sh del.sh")}\n`,
		],
		["a file's", 5_000, "bash far.sh; bash guess.sh\n"],
		[
			"one handing words on to what it sources",
			2_500,
			`bash sources.sh ${"w ".repeat(40)}\n${guess("bash src.sh del.sh")}\n`,
		],
	])("are placed from a sum of their own, %s", (_, reading, command) => {
		expect(within(reading, command)?.grave).toEqual([DELETE]);
	});

	// The sum pays for fourteen of the text's fifteen files: what a
	// guess's file costs, read as it stands, leaves it the fourteenth.
	it("have their file read as it stands from their own sum", () => {
		const text = `${many(15, (at) => `bash b${at}.sh`)}\n${guess("bash mid.sh")}\n`;
		const over = Object.fromEntries(
			Array.from({ length: 15 }, (_, at) => [`b${at}.sh`, `echo hi ${at}\n`]),
		);
		const found = within(500, text, over);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.unread).toEqual(["b14.sh"]);
	});

	it("leave no file unread where they run past their sum", () => {
		const word = guess(`${short("; ")}; bash a0.sh`);
		const found = within(100_000, `${word}\nbash run.sh del.sh\n`);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.unread).toEqual([]);
	});

	it("have what their file runs counted with them", () => {
		const text = `${many(15, (at) => `bash a${at}.sh`)}\n${guess("bash mid.sh")}\n`;
		expect(judged(text, files)?.grave).toEqual([DELETE]);
	});

	it("have what their file sources counted with them", () => {
		const text = `${many(15, (at) => `. a${at}.sh`)}\n${guess(". mid.sh")}\n`;
		const found = judged("bash e.sh w", { ...files, "e.sh": text });
		expect(found?.grave).toEqual([DELETE]);
	});

	it("are read again with their words past the rest's readings", () => {
		const text = `${many(1100, (at) => `bash words.sh w${at}`)}\n${guess(`bash words.sh ${DELETE}`)}\n`;
		expect(judged(text, files)?.grave).toContain(DELETE);
	});

	it("are read past the depth past the rest's readings there", () => {
		const found = judged("bash words.sh; bash q.sh; bash p.sh", {
			...files,
			"q.sh": "bash c2.sh\n",
			"c2.sh": "bash c3.sh\n",
			"c3.sh": "bash c4.sh\n",
			"c4.sh": `${many(4200, (at) => `bash words.sh w${at}`)}\n`,
			"p.sh": `${guess("bash m2.sh")}\n`,
			"m2.sh": "bash m3.sh\n",
			"m3.sh": "bash m4.sh\n",
			"m4.sh": `bash words.sh ${DELETE}\n`,
		});
		expect(found?.grave).toContain(DELETE);
	});
});

// The council's read of #2836 at 8992510d: counted apart, a guess
// still shared with the text's own readings the key a run is tried
// by, the sum its sourced files' words are placed from and the steps
// a reading as bash is told from, and stood in each for a run the
// text makes: main asked, the head said nothing. All is judged with
// no guess first now, and where one runs a file once more with them,
// which only adds. Bash 5.3.20 ran the delete once in each row that
// asks, with a stand-in for gcloud.
describe("a command judged with no guess first", () => {
	const sixteen = many(16, (at) => `bash a${at}.sh`);
	const handed = { "run.sh": HANDS, "q.sh": MID };
	const past = String.raw`echo $'it\'s' && bash del.sh; echo it\'s`;

	it("has the text's own run read where a guess made it a file sooner", () => {
		const command = `${guess(`bash run.sh del.sh; ${sixteen}`)}\nbash q.sh\n`;

		expect(judged(command, handed)?.grave).toEqual([DELETE]);
	});

	it("pays for no word a file hands on to what a guess in it sources", () => {
		const text = `${guess(many(200, (at) => `. b${at}.sh`))}\n${MID}`;
		const command = `bash e.sh ${"w".repeat(100_000)}`;

		expect(judged(command, { ...handed, "e.sh": text })?.grave).toEqual([
			DELETE,
		]);
	});

	it("has a file only a reading as bash runs read where a guess runs it too", () => {
		const mid = `${past}; echo $'a\\' ${guess("bash del.sh")} \\''\n`;
		const command = `${guess(sixteen)}\nbash run.sh mid.sh\n`;

		expect(judged(command, { ...handed, "mid.sh": mid })?.grave).toEqual([
			DELETE,
		]);
	});

	it("keeps a guess a guess as bash has a dollar-quoted string", () => {
		const command = `${guess(`echo $'a'; ${sixteen}`)}\nbash run.sh\n`;

		expect(judged(command)?.grave).toEqual([DELETE]);
	});

	it("has no guess as bash take the turn of a run only bash's reading makes", () => {
		const word = guess(`echo $'a'; bash run.sh del.sh; ${sixteen}`);
		const command = `${word}\n${past.replace("del", "q")}\n`;

		expect(judged(command, handed)?.grave).toEqual([DELETE]);
	});

	it("is judged with them where the judgement as bash comes to none", () => {
		const files = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`);
		const command = `${past.replace("bash del.sh", files.join(" && "))}\nbash run.sh w.sh\n`;
		const over = { ...handed, "w.sh": "cat <<EOF\n$(bash del.sh)\nEOF\n" };

		expect(judged(command, over)?.grave).toEqual([DELETE]);
	});

	it("is judged with them where only a reading as bash comes to one", () => {
		const mid = "cat <<EOF\n$(bash del.sh)\nEOF\n";

		expect(
			judged(past.replace("del", "mid"), { "mid.sh": mid })?.grave,
		).toEqual([DELETE]);
	});

	// A program's file is judged last. One the text runs was judged
	// from the sum sixteen a guess names had spent, and so as grave.
	it("has a program's file a guess runs judged from the guesses' sum", () => {
		const names = 'run("gcloud projects list --project acme-prod")\n';
		const files: Record<string, string> = {
			"run.sh": 'python3 "$1"\n',
			"own.py": names,
			...Object.fromEntries(
				Array.from({ length: 16 }, (_, at) => [
					`g${at}.py`,
					`# ${at}\n${names.repeat(50)}`,
				]),
			),
		};
		const command = `${guess(many(16, (at) => `python3 g${at}.py`))}\nbash run.sh own.py\n`;
		const found = judgeWithScripts(command, PROD, (path) => files[path], 2_000);

		expect(found?.graveIn).toEqual(
			Array.from({ length: 16 }, (_, at) => `g${at}.py`),
		);
	});

	it("is judged once where no guess runs a file", () => {
		const read: string[] = [];
		const command = "cat <<EOF\n$(echo a)\nEOF\nbash del.sh\n";
		judgeWithScripts(command, PROD, (path) => {
			read.push(path);
			return FILES[path];
		});

		expect(read).toEqual(["del.sh"]);
	});
});

describe("files the text's own readings run", () => {
	// The paths are looked for a file above the delete's, which is
	// one more than may be: main turned at the same count.
	it.each([
		["are read", 1021, [DELETE]],
		["are left", 1022, []],
	])("%s past %i paths looked for, as on main", (_what, count, grave) => {
		const text = `${many(count, (at) => `bash none${at}.sh`)}\nbash run.sh del.sh\n`;
		expect(judged(text, { "run.sh": HANDS })?.grave).toEqual(grave);
	});

	// Bash keeps a backslash before a dot in double quotes, so the
	// file run is `del\.sh`, which only a reading as bash names. A
	// `$'...'` only a guess holds has the text's own read so too, and
	// sixteen files the guess runs take no place from it.
	it("are read as bash names them, a guess alone holding a dollar-quoted string", () => {
		const runs = many(16, (at) => `bash a${at}.sh`);
		const text = `cat <<EOF\n$(echo $'a'; ${runs})\nEOF\nbash "del\\.sh"\n`;
		const over = { "del.sh": "echo hi\n", "del\\.sh": `${DELETE}\n` };

		expect(judged(text, over)?.grave).toEqual([DELETE]);
	});
});

// HBZALA's read of #2904 at 5b1e6e58: sixteen runs on the lines below
// a name bash may read otherwise took the sixteen places, and the file
// the body's own substitution runs went unread, where main asked. Bash
// 5.3.20 ran each delete once. What stands below such a name is read
// in readings of its own, after all that main made.
describe("files the lines below a name bash may read otherwise run", () => {
	const runs = many(16, (at) => `bash a${at}.sh`);

	it.each([
		["a backtick pair", "`a`"],
		["braces", ["$", "{x}"].join("")],
		["square brackets", "$[1]"],
	])("take no place from one the body runs, under %s", (_what, name) => {
		const text = `cat <<${name}\n${runs}\n$(bash del.sh)\n${name}\n`;

		expect(judged(text)?.grave).toEqual([DELETE]);
	});

	// A file the body runs hands the delete's on, so it is come to
	// after all sixteen: what main read beside is judged before them.
	it.each([
		["the body of that name", "$(bash mid.sh)\n$[1]\n"],
		["a body below it", "$[1]\ncat <<E\n$(bash mid.sh)\nE\n"],
	])("take no place from one a file hands on, run in %s", (_what, rest) => {
		const text = `cat <<$[1]\n${runs}\n${rest}`;
		const over = { "mid.sh": "bash del.sh\n" };

		expect(judged(text, over)?.grave).toEqual([DELETE]);
	});

	// Bash ran the delete: the first file's heredoc ends nowhere and
	// runs nothing, and the second's body runs the delete's. Main
	// asked. Read in one judgement with the body's, the sixteen of
	// the first, come to sooner, took every place of a guess's.
	it("take no place from one a later file's body runs", () => {
		const over = {
			"f1.sh": `cat <<$[1]\n${runs}\n`,
			"f2.sh": "cat <<E\n$(bash del.sh)\nE\n",
		};

		expect(judged("bash f1.sh; bash f2.sh\n", over)?.grave).toEqual([DELETE]);
	});

	// Main asked: only a guess, read as bash, names the delete's
	// file. Judged in that guess's turn, the sixteen of the first
	// file, come to sooner, took every place a guess's files have.
	it("take no place from one a later file's guess runs", () => {
		const over = {
			"f1.sh": `cat <<$[1]\n${runs}\n`,
			"f2.sh": `${guess("bash $'del.sh'")}\n`,
		};

		expect(judged("bash f1.sh; bash f2.sh\n", over)?.grave).toEqual([DELETE]);
	});

	it("have nothing judged once more where no name is such a one", () => {
		const read: string[] = [];
		judgeWithScripts("cat <<EOF\n$(bash del.sh)\nEOF\n", PROD, (path) => {
			read.push(path);
			return FILES[path];
		});

		expect(read).toEqual(["del.sh"]);
	});

	it("are followed where a line below runs one", () => {
		const text = "cat <<$(x)\nbody\n$(x)\nbash del.sh\n";

		expect(judged(text)?.grave).toEqual([DELETE]);
	});

	// Bash ran the delete: the file run is `del\.sh`, which only a
	// reading as bash names, and only the lines hold what has the
	// text read so.
	it("take none from one the text's own runs as bash names it", () => {
		const text = `cat <<\`a\`\necho $'a'; ${runs}\n\`a\`\nbash "del\\.sh"\n`;
		const over = { "del.sh": "echo hi\n", "del\\.sh": `${DELETE}\n` };

		expect(judged(text, over)?.grave).toEqual([DELETE]);
	});
});
