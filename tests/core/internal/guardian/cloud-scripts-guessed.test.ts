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
		expect(found).toBeNull();
	});

	it("are left past the paths looked for, as any file past them is", () => {
		const none = many(1100, (at) => `bash none${at}.sh`);
		const found = judged("bash e.sh", {
			"e.sh": `${guess(`${none}; bash del.sh`)}\n`,
		});
		expect(found).toBeNull();
	});
});

describe("files the text's own readings run", () => {
	it("are left past the paths looked for, as on main", () => {
		const text = `${many(1100, (at) => `bash run.sh none${at}.sh`)}\nbash run.sh del.sh\n`;
		expect(judged(text, { "run.sh": HANDS })).toBeNull();
	});
});
