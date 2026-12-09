import { describe, expect, it } from "vitest";
import {
	placedAtFirst,
	Spellings,
	stepsAsMain,
	stepsOf,
} from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The sixteenth round on #2783. What a text runs as it stands was
// placed for nothing and without end: each `cd` made its folder anew,
// as long as all before it, and each run was placed under it again,
// so files of `cd`s held a command for minutes. It is placed for
// nothing still, since what main finds mustn't hang on what is left
// to spend, and does no more than the text is long: each name of a
// `cd` is one step from the folder before it, and a path is placed
// under that folder once.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE = "kubectl --context acme-prod delete ns x";

/** 19,000 deletes, in a file that says the word it is handed. */
const DELETES = `# acme-prod\n${Array.from({ length: 19_000 }, (_, at) => `bq rm a${at}\n`).join("")}echo "$1"\n`;

const APPLY = "kubectl --context acme-prod apply -f x.yaml";

/**
 * How long, in milliseconds, the two longest readings here may take:
 * each took near three seconds alone on a machine at rest, and what
 * they hold off took a quarter of a minute and more.
 */
const LONGER = 8000;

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
	// A file whose steps cost four million characters to place with
	// their words, so that no file after it is placed so.
	"spent.sh": `cd ${DEEP}\n${"./y\n".repeat(1000)}`,
	// 2,500 folders down, then a file by its whole path.
	"down.sh": `${"cd aaaaaaaaa\n".repeat(2500)}bash /srv/del.sh\n`,
	// Past the longest path, then back from the root and from home.
	"back.sh": `cd ${PAST}\ncd /srv\n./only.sh\n`,
	"home.sh": `cd ${PAST}\ncd ~/bin\n./mine.sh\n`,
	// Past the longest path, then up and aside.
	"aside.sh": `cd ${PAST}\ncd ../other\n./gone.sh\n`,
	// A folder of 4,096 characters, then up and aside.
	"near.sh": `cd ${"m".repeat(4096)}\ncd ../other\n./gone.sh\n`,
	// A folder whose second name begins as a home folder does.
	"named.sh": "cd sub/~x\n./tilde.sh\n",
	// A folder named `~` where the text starts, and a file in it.
	"tilde.sh": "cd ./~\nbash in.sh\n",
	"./~/in.sh": `${DELETE}\n`,
	// Above the home folder, then 820 times into a folder and back.
	"walk.sh": `cd ~/../../tmp/w\n${"cd a\ncd ..\n".repeat(820)}./walked.sh\n`,
	"~/../../tmp/w/walked.sh": `${DELETE}\n`,
	// A file run where the text starts and again from a folder, by a
	// path that comes to the same; it runs a file beside it.
	"twice.sh": "bash again2.sh\ncd a\nbash ../again2.sh\n",
	"again2.sh": "./first-del.sh\n",
	// The same, the file beside it held by the second folder alone.
	"twice2.sh": "bash again3.sh\ncd a\nbash ../again3.sh\n",
	"again3.sh": "./second.sh\n",
	"a/second.sh": `${APPLY}\n`,
	// A shell's file a shell and then another program are handed.
	"a/both.sh": "./both-del.sh\n",
	"a/both-del.sh": `${DELETE}\n`,
	// A file run from sixteen folders, the last holding what it runs,
	// and one that runs it where the text starts.
	"hops.sh": lines(16, (at) => `cd h${at}\nbash ../hop.sh\ncd ..`),
	"hop.sh": "./leaf.sh\n",
	"pre.sh": "bash hop.sh\n",
	"h15/leaf.sh": `${DELETE}\n`,
	// Another run from seventeen.
	"hips.sh": lines(17, (at) => `cd h${at}\nbash ../hip.sh\ncd ..`),
	"hip.sh": "./tip.sh\n",
	"h16/tip.sh": `${DELETE}\n`,
	// A wrapper run from four folders, which runs a tool by its whole
	// path, which runs four hooks beside wherever it is run from; and
	// a chain of three files by their whole paths.
	"wrap.sh": "bash /opt/tool.sh\n",
	"/opt/tool.sh": lines(4, (at) => `./hook${at}.sh`),
	...Object.fromEntries(
		Array.from({ length: 16 }, (_, at) => [
			`svc${at >> 2}/hook${at & 3}.sh`,
			"echo hi\n",
		]),
	),
	"/opt/last.sh": "bash /opt/mid.sh\n",
	// A file under a folder named from the root, run from two folders
	// by a path that isn't written from the root.
	"/abs/two.sh": "bash helper.sh\ncd a\nbash ../helper.sh\n",
	"/abs/helper.sh": "./gone2.sh\n",
	"/abs/a/gone2.sh": `${DELETE}\n`,
	"/repo/wrap.sh": "./hook.sh\n",
	// A file two run, the second from the folder a third is in.
	"/abs/x.sh": "./hook.sh\n",
	"/abs/hook.sh": "./leaf.sh\n",
	"/srv/ops/late.sh": "bash /abs/hook.sh\n",
	"/srv/ops/leaf.sh": `${DELETE}\n`,
	"/repo/svc1/hook.sh": `${DELETE}\n`,
	// One that runs it by a path under its folder, then from the root.
	"/repo/outer.sh": "bash wrap.sh\ncd svc1\nbash /repo/wrap.sh\n",
	// One that runs it under its folder alone, one beside it in a
	// folder, and two that come to it by either spelling of the folder.
	"/repo/inner.sh": "bash wrap.sh\n",
	"/repo/tools/wrap.sh": "./hook.sh\n",
	"bent.sh": "cd /repo/svc0/..\nbash wrap.sh\n",
	"straight.sh": "cd /repo\nbash wrap.sh\n",
	// The path from the root, two files down, so that it is come to
	// after what the files beside it run.
	"deeper.sh": "bash deepest.sh\n",
	"deepest.sh": "cd /repo/svc1\nbash /repo/wrap.sh\n",
	// A file written from the root, run past a `cd` one reading sees.
	"/srv/tools/all.sh": "bash there.sh\n",
	"ops/there.sh": `${DELETE}\n`,
	"/opt/mid.sh": "bash /srv/del.sh\n",
	// A file run from three folders, which sources eight by their
	// whole paths and runs one whose hook the third folder holds.
	"libs.sh": `${lines(8, (at) => `. /opt/lib${at}.sh`)}bash ../via.sh\n`,
	...Object.fromEntries(
		Array.from({ length: 8 }, (_, at) => [`/opt/lib${at}.sh`, "echo hi\n"]),
	),
	"via.sh": "./hook.sh\n",
	// The same, the eight sourced from the home folder.
	"homelibs.sh": `${lines(8, (at) => `. ~/opt/lib${at}.sh`)}bash ../via.sh\n`,
	...Object.fromEntries(
		Array.from({ length: 8 }, (_, at) => [`~/opt/lib${at}.sh`, "echo hi\n"]),
	),
	"svc2/hook.sh": `${DELETE}\n`,
	// 80,000 steps up from wherever it is run.
	"/srv/ups.sh": `cd ${"../".repeat(40_000)}\ncd ${"../".repeat(40_000)}\nbash /srv/del.sh\n`,
	// A file that runs one too long to read in what is left to spend.
	"via-long.sh": "bash too-long.sh\n",
	"too-long.sh": `${DELETE}\n${"echo hello there\n".repeat(70_000)}`,
	// To the root 2,100 times, and a path there each time: one placing.
	"rootagain.sh": `${"cd /\n./x.sh\n".repeat(2100)}cd /srv\n./only.sh\n`,
	// Home likewise, which no name follows as one follows the root.
	"homeagain.sh": `${"cd ~\n./x.sh\n".repeat(2100)}cd /srv\n./only.sh\n`,
	// Up to the root from a folder under it, and two steps up twice.
	"upto.sh": "cd /srv\ncd ..\nbash srv/del.sh\n",
	"uproot.sh": "cd /../srv\n./only.sh\n",
	"../../../../deep.sh": `${DELETE}\n`,
	// Sixteen files that each walk into a long folder and back out
	// of it 50,000 times.
	...Object.fromEntries(
		Array.from({ length: 16 }, (_, at) => [
			`/srv/walk${at}.sh`,
			`cd /${"k".repeat(4000)}\ncd ${"a/../".repeat(50_000)}\n`,
		]),
	),
	// A file that runs kubectl with the words it is handed.
	[`${DEEP}/e/f/k`]: 'kubectl --context acme-prod "$@"\n',
	// A text read two ways by its quotes: main's reading holds only
	// its `cd`, and the other a run before it.
	"quotes.sh": ": ${A:-'}'}\n./quoted.sh\n: \\'; cd sub\n",
	// A hundred files sourced, by a script handed a thousand letters.
	"sources.sh": `${lines(100, (at) => `. ./s${at}.sh`)}${APPLY_WORD}`,
	// A long folder, then 2,000 names moved to under it and back.
	"names.sh": `cd ${DEEP}\n${lines(2000, (at) => `cd n${at}\ncd ..`)}./del.sh\n`,
	// One path run 4,100 times in a long folder.
	"again.sh": `cd ${DEEP}\n${"./a\n".repeat(4100)}./del.sh\n`,
	// One path written 52 ways in each of 40 folders.
	"w/spelled.sh": `${lines(
		40,
		(folder) =>
			`cd /srv/n${folder}\n${lines(52, (more) => `${"./".repeat(more + 1)}x.sh`)}`,
	)}bash /srv/del.sh\n`,
	// A file by its whole path from each of 2,100 folders, none so
	// deep that it is too long to follow.
	"each.sh": `${lines(2100, (at) => `cd /n/a${at}\nbash /srv/x.sh`)}bash /srv/del.sh\n`,
	// A file by a folder from the root, 2,100 times.
	"rooted.sh": `${lines(2100, () => "cd /srv\n./x.sh")}./del.sh\n`,
	// 1,019 paths and the delete's, and one path more.
	"tries.sh": `${lines(1019, (at) => `./q${at}`)}bash /srv/del.sh\n`,
	"triesover.sh": `${lines(1020, (at) => `./q${at}`)}bash /srv/del.sh\n`,
	// A file that runs itself by 2,000 paths, each of which runs it by
	// 2,000 more.
	"fans.sh": lines(2000, () => "cd d\nbash ../fans.sh\ncd .."),
	// Read two ways: a quote that closes `${...}` or is its last
	// character. Main read it the second way, where the run is quoted.
	"hidden.sh": ": ${A:-'}'}\nbash /srv/del.sh\n: '\n",
	"tornall.sh": ": ${A:-'}'}\nbash /srv/tools/all.sh\n: '\n",
	"opsall.sh": "cd ops\nbash /srv/tools/all.sh\n",
	// The second way the `cd` is quoted, and the run is not.
	// A file three down whose other reading runs a fourth.
	"rung1.sh": "bash rung2.sh\n",
	"rung2.sh": "bash rung3.sh\n",
	"rung3.sh": ": ${A:-'}'}\nbash rung4.sh\n: '\n",
	"rung4.sh": `${DELETE}\nbash rung5.sh\n`,
	"rung5.sh": "echo hello\n",
	// Main's reading runs the path where the text starts; the other
	// reads a `cd` first.
	"tornops.sh": ": ${A:-'}'}\ncd ops\n: \\'\nbash /srv/tools/all.sh\n",
	// One path in each of 50 folders, each named 41 ways: with more
	// slashes after it, and with more `./` before it.
	"slashed.sh": `${lines(50, (folder) =>
		lines(41, (more) => `cd /srv/n${folder}${"/".repeat(more)}\n./x.sh`),
	)}bash /srv/del.sh\n`,
	"dotted.sh": `${lines(50, (folder) =>
		lines(41, (more) => `cd /srv\ncd ${"./".repeat(more)}n${folder}\n./x.sh`),
	)}bash /srv/del.sh\n`,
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
	// `./~` is a folder's name, where `~` alone is the home folder.
	return FILES[path.replace(/^\.\/(?!~)/, "")];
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
	it("is all that is found of a file once the placing sum is spent", () => {
		// Every case that judges `asItStands` leans on this.
		const found = asItStands("bash back.sh");

		expect(found?.unread).toEqual(["spent.sh", "back.sh"]);
	});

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

		expect(found?.projects).toEqual([]);
		expect(asked.filter((path) => path.length > 4096)).toEqual([]);
		// One of 4,096 is followed.
		expect(asItStands("bash near.sh")?.grave).toEqual([DELETE]);
		// And the placing that is paid for finds it.
		expect(judged("bash aside.sh")?.grave).toEqual([DELETE]);
	});

	it("takes a folder named `~` where the text starts for that folder", () => {
		// Main asks: tidied to `~` alone it was read as the home folder.
		expect(asItStands("bash tilde.sh")?.grave).toEqual([DELETE]);
		expect(judged("cd ./~ && bash in.sh")?.grave).toEqual([DELETE]);
	});

	it("comes back to a folder above home by a step in and a step out", () => {
		// Main asks. Each step kept as written, the folder grew past the
		// longest path and the file under it was looked for nowhere.
		expect(asItStands("bash walk.sh")?.grave).toEqual([DELETE]);
		expect(judged("bash walk.sh")?.grave).toEqual([DELETE]);
	});

	it("takes a name that begins as a home folder does for a name, past the first", () => {
		expect(asItStands("bash named.sh")?.grave).toEqual([DELETE]);
	});

	it("starts each reading of a text where the text starts", () => {
		// Main's reading ends in `sub`; the run of the other isn't there.
		expect(asItStands("bash quotes.sh")?.projects).toEqual([]);
		expect(asked).toContain("./quoted.sh");
		expect(asked).not.toContain("sub/quoted.sh");
	});

	it("keeps a file found twice in one folder as it was first found", () => {
		// By two paths that come to one: the shell's reading is followed.
		const found = asItStands("cd a && bash b/../both.sh; python3 both.sh");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("follows a file a program is handed first as the shell runs it after", () => {
		// Main asks: by its two paths it read the file twice.
		const found = asItStands("cd a && python3 b/../both.sh; bash both.sh");

		expect(found?.grave).toEqual([DELETE]);
		// Handed to a program again, it is followed as no shell's.
		expect(
			asItStands("python3 a/both.sh; cd a && python3 both.sh")?.projects,
		).toEqual([]);
	});

	it("follows a file found twice from each folder it is run from", () => {
		// Main asks about both: what it runs is beside the first folder
		// and beside the second. Unfilled, an apply there is asked about.
		expect(asItStands("bash twice.sh")?.grave).toEqual([DELETE]);
		expect(asItStands("bash twice2.sh")?.grave).toEqual([APPLY]);
		expect(asked.filter((path) => path === "again3.sh")).toHaveLength(1);
	});

	it("follows a file from sixteen folders more and no further", () => {
		// Main reads sixteen files in all and stops. A run from the
		// folder a file was followed from before is none of the sixteen.
		const within = asItStands("bash hop.sh; bash pre.sh; bash hops.sh");
		const past = asItStands("bash hip.sh; bash hips.sh");

		expect(within?.grave).toEqual([DELETE]);
		expect(past?.projects).toEqual([]);
	});

	it("follows a file found from the root from its first folder alone", () => {
		// Main asks about both, having read a path from the root once.
		// Followed from each folder, the tool's hooks beside the other
		// three took the places of the sixteen that the chain's last
		// file needs, and the libraries spent the sixteen followings.
		const services = (run: string, count: number) =>
			Array.from(
				{ length: count },
				(_, at) => `cd ${at === 0 ? "" : "../"}svc${at}; ${run}`,
			).join("; ");
		const wrapped = `${services("bash ../wrap.sh", 4)}; bash /opt/last.sh`;

		expect(judged(wrapped)?.grave).toEqual([DELETE]);
		expect(asItStands(wrapped)?.grave).toEqual([DELETE]);
		expect(asItStands(services("bash ../libs.sh", 3))?.grave).toEqual([DELETE]);
		expect(asItStands(services("bash ../homelibs.sh", 3))?.grave).toEqual([
			DELETE,
		]);
	});

	it("asks about each file as it stands where the command's own runs aren't all placed", () => {
		// A thousand runs under a long folder spend the placing sum, so
		// the last run's words are never met. Main records the call.
		const runs = lines(1000, (at) => `./k get a${at}`);
		const found = judged(`cd ${DEEP}; cd e; cd f\n${runs}./k delete ns x`);

		expect(found?.grave).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.unread).toEqual([`${DEEP}/e/f/k`]);
	});
});

describe("what is placed once", () => {
	it("places a path run thousands of times under its folder once", () => {
		// Main asks: it looks for one path, then the delete's.
		expect(asItStands("bash again.sh")?.grave).toEqual([DELETE]);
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

	it("looks for 1,024 paths as main wrote them and no more", () => {
		// Main looks for sixty-four and stops. Two files, the two paths
		// the first runs, 1,019 more and the delete's: 1,024.
		expect(asItStands("bash tries.sh")?.grave).toEqual([DELETE]);
		expect(asItStands("bash triesover.sh")?.projects).toEqual([]);
	});

	it("follows what the other reading runs where a quote has a text read two ways", () => {
		// Main read the run as quoted, and so missed it.
		expect(asItStands("bash hidden.sh")?.grave).toEqual([DELETE]);
	});

	it("follows what main's reading found ahead of the other reading's", () => {
		// Main asks: it never read the first file's run. Looked for first
		// from where that file runs it, the path would be looked for from
		// no folder more, and the delete beside the second missed.
		const found = asItStands("bash tornall.sh; bash opsall.sh");

		expect(found?.grave).toEqual([DELETE]);
	});

	it("follows a path main found from the folder main ran it in alone, until it is placed with its words", () => {
		// Main read no `cd`, and followed the path from where it
		// started; so does this, which knows the path by one spelling.
		expect(asItStands("bash tornops.sh")?.projects).toEqual([]);
		// Placed with its words it is followed from the other reading's.
		expect(judged("bash tornops.sh")?.grave).toEqual([DELETE]);
	});

	it("follows what the other reading runs as deep as it is found", () => {
		// The fourth file down: no deeper for being followed after.
		expect(asItStands("bash rung1.sh")?.grave).toEqual([DELETE]);
		expect(asked).not.toContain("rung5.sh");
	});

	it("keeps a file too long to follow as a program's, where only its first reading finds it", () => {
		// Nothing is placed with its words here, so the file that runs
		// it leads to it at first alone.
		expect(asItStands("bash via-long.sh")?.grave).toEqual([
			"script by bash naming kubectl in too-long.sh (a program's script, whose calls can't be read)",
		]);
	});

	it("follows a file under a folder named from the root from each folder it is run from", () => {
		// Main asks about both: it read each by another spelling.
		expect(asItStands("cd /abs && bash two.sh")?.grave).toEqual([DELETE]);
		expect(
			asItStands("cd /repo/svc0; ../wrap.sh; cd /repo/svc1; ../wrap.sh")?.grave,
		).toEqual([DELETE]);
	});

	it("follows a file come to again by another path, between and after runs main read once", () => {
		// Main asks about each: a path it wrote as before it read no
		// more, and one written otherwise it read anew, whatever ran
		// between them and wherever each was run from.
		const between =
			"cd /repo/svc0/..; bash wrap.sh; cd /repo/svc1; bash /repo/wrap.sh; cd /repo; bash wrap.sh";
		const after =
			"cd /repo; bash wrap.sh; cd svc1; bash ../wrap.sh; bash /repo/wrap.sh";
		const below =
			"bash /abs/x.sh; cd /abs; bash x.sh; cd /srv/ops; bash late.sh";

		expect(asItStands(between)?.grave).toEqual([DELETE]);
		expect(asItStands(after)?.grave).toEqual([DELETE]);
		expect(asItStands(below)?.grave).toEqual([DELETE]);
	});

	it("follows a file found from the root anew after a path main wrote otherwise", () => {
		// Main asks about each: it left a step up, a `.` and a slash
		// twice as they were written, so the path from the root was
		// another to it, read anew and followed from its own folder.
		const thenWhole = (first: string) =>
			asItStands(`${first}; cd /repo/svc1; bash /repo/wrap.sh`)?.grave;

		expect(thenWhole("cd /repo/svc0; ../wrap.sh")).toEqual([DELETE]);
		expect(thenWhole("cd /repo/svc0/..; bash wrap.sh")).toEqual([DELETE]);
		expect(thenWhole("cd /repo/.; bash wrap.sh")).toEqual([DELETE]);
		expect(thenWhole("cd //repo; bash wrap.sh")).toEqual([DELETE]);
		expect(asItStands("cd /repo/svc0/..; bash outer.sh")?.grave).toEqual([
			DELETE,
		]);
		expect(thenWhole("cd /; cd .//repo; bash wrap.sh")).toEqual([DELETE]);
		// Each spelling of a path or a folder it wrote otherwise is
		// one still.
		expect(
			thenWhole("cd /repo/svc0/..; bash wrap.sh; cd /repo/.; bash wrap.sh"),
		).toEqual([DELETE]);
		expect(
			thenWhole(
				"cd /repo/svc0/..; bash svc0/../wrap.sh; cd /repo; bash svc0/../wrap.sh",
			),
		).toEqual([DELETE]);
	});

	it("follows it anew after a path under a folder main wrote otherwise, however the file that runs it is named", () => {
		// Main asks about each: the folder kept its step up, its `.`
		// or its slash twice under a file named from the root too, and
		// under each `cd` by a name after it.
		for (const bent of ["/repo/svc0/..", "/repo/.", "//repo"])
			expect(asItStands(`cd ${bent}; bash /repo/outer.sh`)?.grave).toEqual([
				DELETE,
			]);
		expect(
			asItStands(
				"cd /repo/svc0/..; cd tools; bash wrap.sh; cd /repo/svc1; bash /repo/tools/wrap.sh",
			)?.grave,
		).toEqual([DELETE]);
		// It read a file named from the root by its first folder alone.
		expect(
			asItStands(
				"cd /repo/svc0/..; bash /repo/outer.sh; cd /repo; bash /repo/outer.sh",
			)?.grave,
		).toEqual([DELETE]);
	});

	it("follows it from its first folder alone after a path main wrote as it is", () => {
		// Main asks about none: the path from the root was one it had
		// read, and it never looked beside the second folder.
		const thenWhole = (first: string) => {
			const found = asItStands(`${first}; cd /repo/svc1; bash /repo/wrap.sh`);
			return [found?.grave.length, asked.includes("/repo/svc1/hook.sh")];
		};

		expect(thenWhole("cd /repo; bash wrap.sh")).toEqual([0, false]);
		expect(thenWhole("cd /repo/; bash wrap.sh")).toEqual([0, false]);
		expect(thenWhole("cd /; bash repo/wrap.sh")).toEqual([0, false]);
		expect(thenWhole("cd /repo/svc0/..; cd /repo; bash wrap.sh")).toEqual([
			0,
			false,
		]);
		expect(asItStands("cd /repo; bash svc0/../outer.sh")?.grave).toEqual([]);
		expect(asked).not.toContain("/repo/svc1/hook.sh");
	});

	it("follows it from its first folder alone where main wrote the path as it is by one spelling of two", () => {
		// Main asks about none: it dropped a `./` before a folder's
		// name, and read the path by each spelling of it or its folder,
		// in one file or two, one of them the path from the root.
		const thenWhole = (
			first: string,
			then = "cd /repo/svc1; bash /repo/wrap.sh",
		) => {
			const found = asItStands(`${first}; ${then}`);
			return [found?.grave.length, asked.includes("/repo/svc1/hook.sh")];
		};

		expect(thenWhole("cd /; cd ./repo; bash wrap.sh")).toEqual([0, false]);
		expect(
			thenWhole("cd /repo/svc0/..; bash wrap.sh; cd /repo; bash wrap.sh"),
		).toEqual([0, false]);
		expect(thenWhole("cd /repo; bash wrap.sh; bash svc0/../wrap.sh")).toEqual([
			0,
			false,
		]);
		expect(
			thenWhole("bash bent.sh; bash straight.sh", "bash deeper.sh"),
		).toEqual([0, false]);
		// What a file runs is under its folder as main wrote that once.
		expect(
			thenWhole(
				"cd /repo/svc0/..; bash inner.sh; cd /repo; bash inner.sh",
				"bash deeper.sh",
			),
		).toEqual([0, false]);
		expect(
			thenWhole(
				"cd /repo; bash inner.sh; cd /repo/svc0/..; bash svc0/../inner.sh",
				"bash deeper.sh",
			),
		).toEqual([0, false]);
	});

	it("follows a file found from the root from the folder each reading first runs it in", () => {
		// Main asks: its one reading saw the `cd`, as the later one here.
		const torn =
			"bash <<EOF\n: ${A:?A isn't set}\ncd ops\n: ${B:?B isn't set}\nbash /srv/tools/all.sh\nEOF";

		expect(asItStands(torn)?.grave).toEqual([DELETE]);
	});

	it("finds a path from the root once, in the folder main's reading left it in", () => {
		const body =
			": ${A:?A isn't set}\ncd ops\n: ${B:?B isn't set}\nbash /srv/tools/all.sh\n";
		const run = {
			path: "/srv/tools/all.sh",
			kind: "shell",
			by: "bash",
			args: [],
		};

		const spellings = new Spellings();
		const found = placedAtFirst(
			stepsAsMain(body),
			stepsOf(body),
			spellings.start,
			spellings,
		);

		// Main's reading saw the `cd`; the reading that didn't runs
		// the same path, which is found once.
		expect(found.map((one) => [one.run, one.beside])).toEqual([
			[{ ...run, folder: "ops" }, false],
		]);
	});

	it("comes back to the root as the folder it is", () => {
		// Placed for nothing, 2,048 placings would end before the last.
		expect(asItStands("bash rootagain.sh")?.grave).toEqual([DELETE]);
	});

	it("comes back to the home folder as the folder it is", () => {
		expect(asItStands("bash homeagain.sh")?.grave).toEqual([DELETE]);
	});

	it("takes a step up to the root, past it, and past steps up", () => {
		expect(judged("bash upto.sh")?.grave).toEqual([DELETE]);
		expect(judged("bash uproot.sh")?.grave).toEqual([DELETE]);
		expect(judged("cd ../..; bash ../../deep.sh")?.grave).toEqual([DELETE]);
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

	it("knows a path as it is written, under a folder as its `cd`s wrote it", () => {
		// Main's own, path for path: one written with `./` or `$PWD`
		// is another where the text starts in no folder and the same
		// under one, slashes that end a folder are none, and a path
		// from the root is itself wherever it is run from.
		const text =
			"bash ./x.sh\nbash x.sh\ncd a/\nbash ./x.sh\nbash x.sh\ncd b//\nbash x.sh\ncd /r\nbash $PWD/x.sh\nbash /r/x.sh\ncd /\nbash z.sh\nbash /z.sh\ncd //\nbash w.sh\nbash //w.sh\n";
		const spellings = new Spellings();

		const found = placedAtFirst(
			stepsAsMain(text),
			stepsOf(text),
			spellings.start,
			spellings,
		);

		expect(found.map(({ run }) => [run.path, run.folder])).toEqual([
			["./x.sh", ""],
			["x.sh", ""],
			["a/x.sh", "a"],
			["a/b/x.sh", "a/b"],
			["/r/x.sh", "/r"],
			["$PWD/x.sh", ""],
			["/z.sh", "/"],
			["z.sh", ""],
			["/w.sh", "/"],
			["w.sh", ""],
			["//w.sh", "/"],
		]);
	});

	it("finds 2,048 runs of a text and no more", () => {
		// Twice the paths a command looks for: as many may be looked for
		// before, and as many after. A path run twice is found once.
		const spellings = new Spellings();
		const text = `./r0\n${lines(2049, (at) => `./r${at}`)}`;

		const found = placedAtFirst(
			stepsAsMain(text),
			stepsOf(text),
			spellings.start,
			spellings,
		);

		expect(found).toHaveLength(2048);
		expect(found.at(-1)?.run.path).toBe("./r2047");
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

		const found = judged("/srv/self.sh");

		// Half a second alone on a machine at rest; kept each time, eight.
		expect(performance.now() - from).toBeLessThan(2500);
		expect(found?.writes).toEqual(["bq a"]);
	});

	it("looks once at each filling a file's runs of itself make alike", () => {
		const from = performance.now();

		const found = judged("/srv/thrice.sh x");

		// Half a second alone on a machine at rest; looked at each time, six.
		expect(performance.now() - from).toBeLessThan(2500);
		expect(found?.grave).toHaveLength(19_000);
	});

	it("tells what eight fillings hide among 19,000 deletes in seconds", () => {
		const from = performance.now();

		const found = judged(lines(8, (at) => `bash deletes.sh w${at}`));

		expect(performance.now() - from).toBeLessThan(4000);
		expect(found?.grave).toHaveLength(19_000);
	});

	it("comes back out of 2,000 names under a long folder to the one it left", () => {
		expect(judged("bash names.sh")?.grave).toEqual([DELETE]);
	});

	it("walks a folder of steps up by the steps alone", () => {
		// Each step up read the whole folder again: eight readings of
		// these 80,000 took over twenty seconds, and main a moment.
		const from = performance.now();

		const found = judged("cd p; cd q; cd r; bash /srv/ups.sh");

		expect(performance.now() - from).toBeLessThan(4000);
		expect(found?.grave).toEqual([DELETE]);
	});

	it("walks into a folder and back out by its names, however often", () => {
		// Each step read the whole folder again, and sixteen such files
		// took a quarter of a minute. A step reads its own name alone,
		// which takes three seconds on a machine at rest.
		const command = Array.from(
			{ length: 16 },
			(_, file) => `bash /srv/walk${file}.sh`,
		).join("; ");
		const from = performance.now();

		judged(command);

		expect(performance.now() - from).toBeLessThan(LONGER);
	}, 30_000);

	it("follows a file that runs itself by paths without end no further than is looked for", () => {
		// Each path followed, it would be 2,000 readings of the file, then
		// four million, and so on to the depth.
		const from = performance.now();

		judged("bash fans.sh");

		expect(performance.now() - from).toBeLessThan(4000);
	});

	it("judges sixteen full files of `cd`s past the longest path in seconds", () => {
		// Under three seconds on a machine at rest.
		const command = Array.from(
			{ length: 16 },
			(_, file) => `bash far${file}.sh`,
		).join("; ");
		const from = performance.now();

		judged(command);

		expect(performance.now() - from).toBeLessThan(LONGER);
	}, 30_000);
});
