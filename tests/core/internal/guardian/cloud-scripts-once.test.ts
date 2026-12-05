import { posix } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The sixteenth round on #2783. What a text runs as it stands was
// placed for nothing and without end: each `cd` made its folder anew,
// as long as all before it, and each run was placed under it again,
// so files of `cd`s held a command for minutes. It is placed for
// nothing still, since what main finds mustn't hang on what is left
// to spend, and does no more than the text is long: a folder is known
// by the names that led to it, and a path is placed under it once.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE = "kubectl --context acme-prod delete ns x";

/** 19,000 deletes, in a file that says the word it is handed. */
const DELETES = `# acme-prod\n${Array.from({ length: 19_000 }, (_, at) => `bq rm a${at}\n`).join("")}echo "$1"\n`;

const APPLY_WORD = 'kubectl --context acme-prod apply -f "$1"\n';

/** `count` lines, each made by its number. */
const lines = (count: number, line: (at: number) => string) =>
	`${Array.from({ length: count }, (_, at) => line(at)).join("\n")}\n`;

// A folder near the longest path, and a name past it.
const DEEP = "d".repeat(4000);
const PAST = "l".repeat(4097);

/** `run`, from each of `count` folders moved to in turn. */
const again = (run: string, count: number) =>
	lines(count, (at) => `cd f${at}\n${run}`);

/** 1,023 runs, each of a path of its own a hundred characters long. */
const LONG = lines(1023, (at) => `./${"p".repeat(100)}${at}`);

const FILES: Record<string, string> = {
	"del.sh": `${DELETE}\n`,
	"/srv/del.sh": `${DELETE}\n`,
	"/srv/only.sh": `${DELETE}\n`,
	"~/bin/mine.sh": `${DELETE}\n`,
	"sub/~x/tilde.sh": `${DELETE}\n`,
	"sub/quoted.sh": `${DELETE}\n`,
	"first-del.sh": `${DELETE}\n`,
	"other/gone.sh": `${DELETE}\n`,
	[`${DEEP}/del.sh`]: `${DELETE}\n`,
	"/srv/x.sh": "echo hello\n",
	// A file whose steps cost three million characters to place with
	// their words, so that no file after it is placed so.
	"spent.sh": `cd ${DEEP}\n${"./y\n".repeat(300)}`,
	// 2,500 folders down, then a file by its whole path.
	"down.sh": `${"cd aaaaaaaaa\n".repeat(2500)}bash /srv/del.sh\n`,
	// Past the longest path, then back from the root and from home.
	"back.sh": `cd ${PAST}\ncd /srv\n./only.sh\n`,
	"home.sh": `cd ${PAST}\ncd ~/bin\n./mine.sh\n`,
	// Past the longest path, then up and aside.
	"aside.sh": `cd ${PAST}\ncd ../other\n./gone.sh\n`,
	// A folder whose second name begins as a home folder does.
	"named.sh": "cd sub/~x\n./tilde.sh\n",
	// A file run where the text starts and again from a folder, by a
	// path that comes to the same; it runs a file beside it.
	"twice.sh": "bash again2.sh\ncd a\nbash ../again2.sh\n",
	"again2.sh": "./first-del.sh\n",
	// A text read two ways by its quotes: with only its `cd`, and
	// with a run before it.
	"quotes.sh": "echo ${X:?isn't}; ./quoted.sh; echo ${Y:?isn't}; cd sub\n",
	// A hundred files sourced, by a script handed a thousand letters.
	"sources.sh": `${lines(100, (at) => `. ./s${at}.sh`)}${APPLY_WORD}`,
	// A long folder, then 2,000 names moved to under it and back.
	"names.sh": `cd ${DEEP}\n${lines(2000, (at) => `cd n${at}\ncd ..`)}`,
	// One path run 4,100 times in a long folder.
	"again.sh": `cd ${DEEP}\n${"./a\n".repeat(4100)}./del.sh\n`,
	// One path written 52 ways in each of 40 folders.
	"w/spelled.sh": `${lines(
		40,
		(folder) =>
			`cd /srv/n${folder}\n${lines(52, (more) => `${"./".repeat(more + 1)}x.sh`)}`,
	)}bash /srv/del.sh\n`,
	// A file by its whole path from each of 2,100 folders.
	"each.sh": `${lines(2100, (at) => `cd a${at}\nbash /srv/x.sh`)}bash /srv/del.sh\n`,
	// A file by a folder from the root, 2,100 times.
	"rooted.sh": `${lines(2100, () => "cd /srv\n./x.sh")}./del.sh\n`,
	// One path in each of 50 folders, each named 41 ways: with more
	// slashes after it, and with more `./` before it.
	"slashed.sh": `${lines(50, (folder) =>
		lines(41, (more) => `cd /srv/n${folder}${"/".repeat(more)}\n./x.sh`),
	)}bash /srv/del.sh\n`,
	"dotted.sh": `${lines(50, (folder) =>
		lines(41, (more) => `cd /srv\ncd ${"./".repeat(more)}n${folder}\n./x.sh`),
	)}bash /srv/del.sh\n`,
	// One path where the text starts, then 1,023 too long to look for
	// from two folders each: 2,047 placings, and one more.
	[`${DEEP}/most.sh`]: `./first.sh\ncd e\n${LONG}bash /srv/del.sh\n`,
	[`${DEEP}/odd.sh`]: `./first.sh\ncd e\n${LONG}./${"p".repeat(100)}\nbash /srv/del.sh\n`,
	[`${DEEP}/over.sh`]: `./first.sh\ncd e\n${LONG}bash /srv/x.sh\nbash /srv/del.sh\n`,
	// Files that run themselves from other folders: one of 25,000
	// calls that change nothing, one of 19,000 deletes that hands
	// its words on.
	"/srv/self.sh": `# acme-prod\n${"bq a\n".repeat(25_000)}${again("/srv/self.sh", 4)}`,
	"/srv/thrice.sh": `${DELETES}${again('/srv/thrice.sh "$@"', 3)}`,
	"deletes.sh": DELETES,
	// Sixteen files of `cd`s alone, each to a folder no other names.
	...Object.fromEntries(
		Array.from({ length: 16 }, (_, file) => [
			`far${file}.sh`,
			`cd ${PAST}\n${lines(28_000, (at) => `cd f${file}n${at}`)}`,
		]),
	),
};

/** The paths asked for, in order. */
const asked: string[] = [];

const read = (path: string) => {
	asked.push(path);
	return FILES[path.replace(/^\.\//, "")];
};

const judged = (command: string, reading?: number) => {
	asked.length = 0;
	return judgeWithScripts(command, PROD, read, reading);
};

/**
 * `command` judged with no file after `spent.sh` placed with its
 * words: what is found past it is what was found as the text stands.
 */
const asItStands = (command: string) =>
	judged(`bash spent.sh; ${command}`, 1_000_000);

describe("what a text runs as it stands, placed for nothing", () => {
	it("asks about a file run by its whole path 2,500 folders down", () => {
		// Main asks, so nothing its `cd`s spend may keep this from it.
		const found = judged("bash down.sh");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("looks from the root again past a folder too long to follow", () => {
		expect(asItStands("bash back.sh")?.grave).toEqual([DELETE]);
		expect(asItStands("bash home.sh")?.grave).toEqual([DELETE]);
	});

	it("follows no folder past 4,096 characters until a `cd` from the root", () => {
		// A stated miss: main, which reads no folder's length, looks
		// under the long name and up from it.
		const found = asItStands("bash aside.sh");

		expect(found).toBeNull();
		expect(asked.filter((path) => path.length > 4096)).toEqual([]);
	});

	it("takes a name that begins as a home folder does for a name, past the first", () => {
		expect(asItStands("bash named.sh")?.grave).toEqual([DELETE]);
	});

	it("starts each reading of a text where the text starts", () => {
		// One reading ends in `sub`; the run of the other isn't there.
		expect(asItStands("bash quotes.sh")).toBeNull();
	});

	it("keeps a file found twice as it was first found, in its first folder", () => {
		// What it runs is beside it there, and not under the second.
		expect(asItStands("bash twice.sh")?.grave).toEqual([DELETE]);
	});
});

describe("what is placed once", () => {
	it("places a path run thousands of times under its folder once", () => {
		// Main asks: it looks for one path, then the delete's.
		const found = asItStands("bash again.sh");

		expect(found?.grave).toEqual([DELETE]);
		expect(asked.filter((path) => path === `${DEEP}/a`)).toHaveLength(1);
	});

	it("takes a path written with `./` for the path, as main does", () => {
		// Main asks: forty paths and the delete's. Each way of writing
		// one taken for a path of its own would be 2,132 placings.
		const found = asItStands("cd w && bash spelled.sh");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("takes a path from the root for one, wherever it is run from", () => {
		// Main asks: one path, then the delete's.
		const found = asItStands("bash each.sh");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("comes to a folder named from the root as the one it is", () => {
		// Main asks: one path, then the delete's.
		expect(asItStands("bash rooted.sh")?.grave).toEqual([DELETE]);
	});

	it("comes to a folder by its names, whatever `./` and slashes are written about them", () => {
		// Main asks: fifty paths and the delete's. Each way of writing
		// a folder taken for one of its own would be 2,050 placings.
		expect(asItStands("bash slashed.sh")?.grave).toEqual([DELETE]);
		expect(asItStands("bash dotted.sh")?.grave).toEqual([DELETE]);
	});

	it("keeps a path as it is written where the command starts in no folder", () => {
		// One character places nothing with its words, and reads no file.
		judged("bash ./none.sh; bash none.sh", 1);

		expect(asked).toEqual(["./none.sh", "none.sh"]);
	});

	it("makes 2,048 placings of a text and no more", () => {
		// Main looks for sixty-four of these and stops.
		const within = asItStands(`cd ${DEEP} && bash most.sh`);
		const past = asItStands(`cd ${DEEP} && bash over.sh`);
		const odd = asItStands(`cd ${DEEP} && bash odd.sh`);

		expect(within?.grave).toEqual([DELETE]);
		expect(past).toBeNull();
		// The last of them is one of the two a run is given.
		expect(odd).toBeNull();
	});

	it("pays for the words a sourced file is handed on, as for its own", () => {
		// A hundred thousand characters of them, placed for fifty
		// thousand: the script is asked about as it stands.
		const word = "w".repeat(1000);
		const short = judged(`bash sources.sh ${word}`, 50_000);
		const whole = judged(`bash sources.sh ${word}`, 500_000);

		expect(short?.unread).toEqual(["sources.sh"]);
		expect(whole?.unread).toEqual([]);
		expect(whole?.grave).toEqual([]);
	});

	it("keeps what a text was found to do once, however many readings find it", () => {
		const from = performance.now();

		judged("/srv/self.sh");

		expect(performance.now() - from).toBeLessThan(4000);
	});

	it("looks once at each filling a file's runs of itself make alike", () => {
		const from = performance.now();

		const found = judged("/srv/thrice.sh x");

		expect(performance.now() - from).toBeLessThan(4000);
		expect(found?.grave).toHaveLength(19_000);
	});

	it("tells what eight fillings hide among 19,000 deletes in seconds", () => {
		const from = performance.now();

		const found = judged(lines(8, (at) => `bash deletes.sh w${at}`));

		expect(performance.now() - from).toBeLessThan(4000);
		expect(found?.grave).toHaveLength(19_000);
	});

	it("finds a name under a long folder without reading the folder again", () => {
		// Tidied whole for each name, the folder was read for thirty-two
		// million characters; by its steps, for the names alone.
		const tidied = vi.spyOn(posix, "normalize");

		judged("bash names.sh");

		const read = tidied.mock.calls.reduce(
			(sum, [path]) => sum + path.length,
			0,
		);
		tidied.mockRestore();
		expect(read).toBeLessThan(1_000_000);
	});

	it("judges sixteen full files of `cd`s past the longest path in seconds", () => {
		const command = Array.from(
			{ length: 16 },
			(_, file) => `bash far${file}.sh`,
		).join("; ");
		const from = performance.now();

		judged(command);

		expect(performance.now() - from).toBeLessThan(4000);
	});
});
