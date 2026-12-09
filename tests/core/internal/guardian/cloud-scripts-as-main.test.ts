import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The twenty-third round on #2783. What a text runs as it stands was
// found by the gate's own reader, which reads more than main's did: a
// trap's words, what a default runs, a heredoc named through any
// quoting. Each lost something main found. It is found first by
// main's reader now, and what the readings since find is followed
// after; and each following spends what the text cost to read, as
// main paid to read a file again for each path it came to it by.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE = "kubectl --context acme-prod delete ns x";

/** `count` lines, each made by its number. */
const lines = (count: number, line: (at: number) => string) =>
	`${Array.from({ length: count }, (_, at) => line(at)).join("\n")}\n`;

const FILES: Record<string, string> = {
	"del.sh": `${DELETE}\n`,
	// A file whose steps cost four million characters to place with
	// their words, so that no file after it is placed so.
	"spent.sh": `cd ${"d".repeat(4000)}\n${"./y\n".repeat(1000)}`,
	"hip.sh": "./tip.sh\n",
	"h16/tip.sh": `${DELETE}\n`,
	"ops/there.sh": `${DELETE}\n`,
	// A file run from sixteen folders, and a text whose other reading
	// alone runs it from one more.
	"hips16.sh": lines(16, (at) => `cd h${at}\nbash ../hip.sh\ncd ..`),
	"hips15.sh": lines(15, (at) => `cd h${at}\nbash ../hip.sh\ncd ..`),
	"torn17.sh": ": ${A:-'}'}\ncd h16\nbash ../hip.sh\n: '\n",
	// What main's reader never read: a trap's words, and what a
	// default runs. Each moves the folder, or runs a file of its own.
	"trapcd.sh": "cd ops\ntrap 'cd -' EXIT\nbash there.sh\n",
	"trappopd.sh": "pushd ops\ntrap 'popd' EXIT\nbash there.sh\n",
	"trapaway.sh": "cd ops\ntrap 'cd /tmp' EXIT\nbash there.sh\n",
	"setcd.sh": "cd ops\n: ${OUT:=$(cd build && pwd)}\nbash there.sh\n",
	"trapfile.sh": `trap './cleanup.sh' EXIT\n${lines(14, (at) => `./st${at}.sh`)}./del.sh\n`,
	"setfile.sh": `: \${ENV:=$(./cleanup.sh)}\n${lines(14, (at) => `./st${at}.sh`)}./del.sh\n`,
	"cleanup.sh": "echo bye\n",
	...Object.fromEntries(
		Array.from({ length: 14 }, (_, at) => [`st${at}.sh`, "echo hello\n"]),
	),
	"st-more.sh": "bash more.sh\n",
	// A heredoc main took to end at `E`, and a shell at `EOF`.
	"heredoc.sh": 'cat <<E"O"F\necho one\nE\nbash heredoc-del.sh\nEOF\n',
	"heredoc-del.sh": `${DELETE}\n`,
	// Texts of 400,000 characters: one main read one way, and one a
	// quote has read two ways, whose other reading alone runs a file.
	"long.sh": `bash long-del.sh\n# ${"x".repeat(400_000)}\n`,
	"g3/long-del.sh": `${DELETE}\n`,
	"torn.sh": `: \${A:-'}'}\nbash torn-del.sh\n: '\nbash torn-on.sh\n# ${"x".repeat(200_000)}\n`,
	"g2/torn-del.sh": "echo hello\n",
	"g3/torn-del.sh": `${DELETE}\n`,
	// A file under a folder the readings since lose: each default's
	// `cd` is one more folder to them, and they keep seven.
	"lost.sh": `cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh delete ns x\n`,
	"ops/kc.sh": 'kubectl --context acme-prod "$@"\n',
	// The same, its folder written another way than the command's.
	"lost-dot.sh": `cd ./ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh delete ns x\n`,
	// The same file run twice: with words that read before the folder
	// is lost to the readings since, and with words that delete after.
	"twice.sh": `cd ops\nbash kc.sh get pods\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh delete ns x\n`,
	"pass.sh": 'bash ops/kc.sh "$@"\n',
	// Files that run it with the words another file runs it with, from
	// under the folder the readings since lose.
	"lost-pass.sh": `cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh "$@"\n`,
	"source.sh": ". ops/kc.sh\n",
	"lost-source.sh": `cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}. ./kc.sh\n`,
	// A file that runs it as the lost one does, where its own word
	// makes a comment of the run.
	"hide.sh": 'bash -c "true $1; bash ops/kc.sh delete ns x"\n',
	// A file between: run twice, the run that deletes lost.
	"ops/hand.sh": 'bash kc.sh "$@"\n',
	"twice-hand.sh": `cd ops\nbash hand.sh get pods\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash hand.sh delete ns x\n`,
	"ops/hand-on.sh": ". ./kc.sh\n",
	"twice-hand-on.sh": `cd ops\nbash hand-on.sh get pods\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash hand-on.sh delete ns x\n`,
	// The file that hands its words on under the lost folder, at another
	// path; a file one more between; and one found from the root.
	"ops/again.sh": `cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh "$@"\n`,
	"ops/hand2.sh": 'bash hand.sh "$@"\n',
	"twice-hand2.sh": `cd ops\nbash hand2.sh get pods\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash hand2.sh delete ns x\n`,
	"/w/hand.sh": 'bash kc.sh "$@"\n',
	"twice-up.sh": `cd ops\nbash /w/hand.sh get pods\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash /w/hand.sh delete ns x\n`,
	// Files whose words move what they run: each word a folder a trap
	// changes to; one more folder past the eight kept; a run made a
	// comment of and another in its place, of another file, of the
	// same file read another way, and of a file run once already.
	"traps.sh":
		'cd ops\ntrap "cd $1" EXIT\ntrap "cd $2" INT\ntrap "cd $3" TERM\nbash kc.sh delete ns x\n',
	"deep.sh":
		'cd a\ncd b\ncd c\ntrap "cd $1" EXIT\nbash /w/hand.sh delete ns x\n',
	"a/b/c/kc.sh": 'kubectl --context acme-prod "$@"\n',
	"ops/traps-in.sh":
		'cd in\ntrap "cd $1" EXIT\ntrap "cd $2" INT\ntrap "cd $3" TERM\nbash kd.sh delete ns x\n',
	"ops/in/kd.sh": 'kubectl --context acme-prod "$@"\n',
	"decoy.sh":
		'cd ops\n"$1" "$2" "$3" "$4"\ntrap "cd $5" EXIT\ntrap "cd $6" INT\ntrap "cd $7" TERM\nbash kc.sh delete ns x\n',
	"swap.sh": 'bash -c "true $1; bash ops/kc.sh delete ns x"\n"$2" "$3"\n',
	"kind.sh": 'bash -c "true $1; bash ops/kc.sh delete ns x"\n"$2" ops/kc.sh\n',
	// Files whose words move nothing: each hands them on.
	"on.sh": 'bash pass.sh "$@"\n',
	"hand-reads.sh": "cd ops\nbash hand.sh get pods\n",
	"pass-in.sh": 'cd ops\nbash kc.sh "$@"\n',
	"two.sh": 'bash ops/kc.sh get "$1"\nbash ops/kc.sh describe "$2"\n',
	// Two texts that make one run with the same words: the first loses
	// its folder before it, the second reads it.
	"astray.sh": `cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash kc.sh get pods\n`,
	"arrives.sh": "cd ops\nbash kc.sh get pods\n",
	// A file only a word names, which a word makes a comment of all
	// but the start of, and what it runs as it stands, two files on.
	"word-names.sh": 'bash "$1" "$2"\n',
	"hides.sh": 'bash -c "true $1; bash ops/onward.sh"\n',
	"ops/onward.sh": "bash ops/drops.sh\n",
	"ops/drops.sh": `${DELETE}\n`,
	// A file only a word names, too long to read with what is left.
	"named.sh": 'bash "$1.sh" x\n',
	"lengthy.sh": `${lines(200, () => ": pad")}echo "$1"\n${DELETE}\n`,
	"more.sh": "echo hello\n",
};

/** Each path asked for, in turn. */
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

describe("what a text runs as main read it, found first", () => {
	it("follows what the other reading runs among the followings main's left", () => {
		// Main's reading followed the file from sixteen folders; the
		// other reading's seventeenth, which holds the delete, is past.
		const found = asItStands("bash hip.sh; bash hips16.sh; bash torn17.sh");

		expect(found?.projects).toEqual([]);
		expect(asked).not.toContain("h16/tip.sh");
	});

	it("follows what the other reading runs where main's followings leave one", () => {
		// Main's reading followed the file from fifteen folders, which
		// leaves the other reading's a sixteenth.
		const found = asItStands("bash hip.sh; bash hips15.sh; bash torn17.sh");

		expect(found?.grave).toEqual([DELETE]);
		expect(asked).toContain("h16/tip.sh");
	});

	it("finds a file main's reading ran as it stands, where no reading since reached it", () => {
		// Main records the change: it read nothing a default runs, so
		// the file was under `ops` to it, run with words it never filled.
		const found = judged("bash lost.sh");

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.scripts).toEqual(["lost.sh", "ops/kc.sh"]);
		// Recorded as main recorded it: neither asked about nor unread.
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it.each([
		"bash ops/kc.sh get pods; bash lost.sh",
		"bash lost.sh; bash ops/kc.sh get pods",
		"bash ops/kc.sh get pods; bash lost-dot.sh",
		"bash twice.sh",
	])(
		"finds it so where another run of the file was reached: `%s`",
		(command) => {
			// Main records the change. One run of the file was read with
			// its words, which only read; the run that deletes was not.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it.each([
		"bash pass.sh get pods; bash lost-pass.sh delete ns x",
		"bash source.sh get pods; bash lost-source.sh delete ns x",
		"bash hide.sh '#'; bash lost.sh",
	])(
		"finds it so where another text ran the file with the same words: `%s`",
		(command) => {
			// Main records the change. The words are the lost run's too,
			// and the text that ran the file with them is another.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it.each(["bash twice-hand.sh", "bash twice-hand-on.sh"])(
		"finds what a file runs as it stands where a run of that file was lost: `%s`",
		(command) => {
			// Main records the change. The file between was read with the
			// words that read, and what it runs with those that delete
			// was read by none.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it.each([
		"bash lost-pass.sh delete ns x; cd ops; bash ../lost-pass.sh get pods",
		"cd ops; bash ../lost-pass.sh get pods; cd ..; bash lost-pass.sh delete ns x",
		"bash lost-pass.sh delete ns x; (cd ops; bash ../lost-pass.sh get pods)",
		"bash lost-pass.sh delete ns x; cd ops; bash again.sh get pods",
	])(
		"finds it so where the same text ran the file from another folder: `%s`",
		(command) => {
			// Main records the change. The text that lost the run reached
			// the file read in another folder, with words that only read.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it.each([
		"bash astray.sh; bash arrives.sh",
		"bash arrives.sh; bash astray.sh",
		"bash arrives.sh; cd ops; : ${D0:=$(cd d0 && pwd)}; : ${D1:=$(cd d1 && pwd)}; : ${D2:=$(cd d2 && pwd)}; bash kc.sh get pods",
	])(
		"finds it so where another text made the same run and read it: `%s`",
		(command) => {
			// Main records the change. The run is the same in its folder
			// and its words, and the text that read it is not the one that
			// lost it.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it("follows what a file read as it stands runs, where only a word named the file that ran it", () => {
		// Main finds nothing: it filled in no word, so it never met the
		// file. Its run is read as it stands, and so is what that runs.
		const found = judged("bash word-names.sh hides.sh '#'");

		expect(found?.grave).toEqual([DELETE]);
		expect(asked).toContain("ops/drops.sh");
	});

	it("finds what a file found from the root runs where a run of it was made in a lost folder", () => {
		// Main records the change. The file between has one path from
		// every folder, and the run that deletes was made in others.
		const found = judged("bash twice-up.sh");

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.grave).toEqual([]);
	});

	it("finds what a lost file runs through a file between as it stands", () => {
		// Main records the change. Only the first file between lost a
		// run; the script is two files on from it.
		const found = judged("bash twice-hand2.sh");

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.grave).toEqual([]);
	});

	it.each([
		["lose the folder to the reading with them", "bash traps.sh d0 d1 d2"],
		[
			"lose it so in a file read under a folder",
			"cd ops; bash traps-in.sh d0 d1 d2",
		],
		[
			"lose it and run the file there with other words",
			"bash decoy.sh bash kc.sh get pods d0 d1 d2",
		],
		["move a run of a rooted file to other folders", "bash deep.sh d"],
		["put a run of another file in its place", "bash swap.sh '#' bash more.sh"],
	])(
		"finds what a file runs as it stands where its words %s",
		(_what, command) => {
			// Main records the change. The reading as it stands reached the
			// run, and the reading with the words made another of it.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
		},
	);

	it("finds it so where its words put the file sourced in the place of its run", () => {
		// Main records the change, beside what the sourced reading makes.
		const found = judged("bash kind.sh '#' .");

		expect(found?.writes).toContain("kubectl --context acme-prod $@");
		expect(found?.grave).toEqual([]);
	});

	it.each([
		"bash ops/kc.sh get pods",
		"bash pass.sh get pods",
		"bash on.sh get pods",
		"bash hand-reads.sh",
		"bash two.sh pods ns",
		"bash pass-in.sh get pods; cd ops; bash ../pass-in.sh get pods",
	])(
		"finds as it stands a file each run of which was read with its words: `%s`",
		(command) => {
			// Main records the change, whatever the words make of the file.
			const found = judged(command);

			expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
			expect(found?.grave).toEqual([]);
			expect(found?.unread).toEqual([]);
		},
	);

	it("names a file unread where it is met past the budget, ahead of the file that ran it", () => {
		const found = judged("bash named.sh lengthy", 3000);

		expect(found?.unread).toEqual(["lengthy.sh", "named.sh"]);
	});

	it("keeps the folder main's reading was in, whatever a trap or a default does", () => {
		// Main asks about each: it read no trap's words and nothing a
		// default runs, so no `cd` there moved it.
		for (const file of ["trapcd", "trappopd", "trapaway", "setcd"]) {
			expect(asItStands(`bash ${file}.sh`)?.grave, file).toEqual([DELETE]);
			expect(judged(`bash ${file}.sh`)?.grave, file).toEqual([DELETE]);
		}
	});

	it("finds what a heredoc's body runs past where main took it to end", () => {
		// Main asks: it named a heredoc by one pair of quotes at most,
		// so the lines past its `E` were commands to it.
		expect(judged("bash heredoc.sh")?.grave).toEqual([DELETE]);
		expect(asItStands("bash heredoc.sh")?.grave).toEqual([DELETE]);
	});

	it("gives a file only a trap or a default runs no place ahead of main's sixteen", () => {
		// Main asks: the file, fourteen steps and the delete are its
		// sixteen. The trap's own file, found first, would be one.
		expect(judged("bash trapfile.sh")?.grave).toEqual([DELETE]);
		expect(judged("bash setfile.sh")?.grave).toEqual([DELETE]);
		// It is named as unread, past the sixteen.
		expect(judged("bash trapfile.sh")?.unread).toEqual(["./cleanup.sh"]);
	});

	it("finds a file under the folder main kept among sixteen, ahead of one found after", () => {
		// Main asks: the script under `ops` is its sixteenth file. With
		// the folder lost at the trap, the last file's own took its place.
		const steps = Array.from({ length: 13 }, (_, at) => `bash st${at}.sh`);
		const found = judged(
			`bash trapcd.sh; ${steps.join("; ")}; bash st-more.sh`,
		);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.unread).toEqual(["there.sh", "more.sh"]);
	});
});

describe("a path main's reading left unread, past a limit", () => {
	// The nineteenth round's council. Main named a file past the
	// sixteen or the depth under the two places it looked for it; the
	// readings since place a run in each folder it may be run from,
	// and their eight names of one run left no room for main's.
	const unreadOf = (command: string, files: Record<string, string>) =>
		judgeWithScripts(command, PROD, (path) => files[path])?.unread;

	it("is named as main named it where the other readings lost its folder", () => {
		const files: Record<string, string> = {
			"lost17.sh": `${lines(15, (at) => `bash s${at}.sh`)}cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash x.sh\n`,
			"s0.sh": "kubectl --context acme-prod apply -f app.yaml\n",
		};
		for (let at = 1; at < 15; at += 1) files[`s${at}.sh`] = "echo hello\n";

		expect(unreadOf("bash lost17.sh", files)?.slice(0, 2)).toEqual([
			"ops/x.sh",
			"x.sh",
		]);
	});

	it("is named ahead of each place the other readings put the one before it, past the depth", () => {
		const files: Record<string, string> = {
			"s1.sh": "bash s2.sh\n",
			"s2.sh": "bash s3.sh\n",
			"s3.sh": "bash s4.sh\n",
			"s4.sh": "cd a\ncd b\ncd c\nbash x.sh\nbash y.sh\n",
		};

		expect(unreadOf(`${DELETE}; bash s1.sh`, files)).toEqual([
			"a/b/c/x.sh",
			"x.sh",
			"a/b/c/y.sh",
			"y.sh",
			"c/x.sh",
			"b/c/x.sh",
			"a/c/x.sh",
			"a/b/x.sh",
		]);
	});

	it("is named past the sixteen files a command runs itself", () => {
		const files: Record<string, string> = {
			"a/b/c/f1.sh": "kubectl --context acme-prod apply -f a.yaml\n",
		};
		for (let at = 2; at <= 18; at += 1) files[`a/b/c/f${at}.sh`] = "echo\n";
		const command = `cd a; cd b; cd c; ${Array.from({ length: 18 }, (_, at) => `bash f${at + 1}.sh`).join("; ")}`;

		expect(unreadOf(command, files)?.slice(0, 5)).toEqual([
			"f16.sh",
			"a/b/c/f17.sh",
			"f17.sh",
			"a/b/c/f18.sh",
			"f18.sh",
		]);
	});

	it("is named past the 1,024 paths a command looks for", () => {
		const files: Record<string, string> = {
			"many.sh": `${lines(1023, (at) => `bash n${at}.sh`)}cd ops\n${lines(3, (at) => `: \${D${at}:=$(cd d${at} && pwd)}`)}bash x.sh\n`,
		};

		expect(unreadOf(`${DELETE}; bash many.sh`, files)?.slice(0, 2)).toEqual([
			"ops/x.sh",
			"x.sh",
		]);
	});

	it("is named ahead of what only the other readings of a file before it run", () => {
		// A trap's eight files, which main never read, and then the
		// one file main's reading of the next text runs past the depth.
		const files: Record<string, string> = {
			"s1.sh": "bash s2.sh\n",
			"s2.sh": "bash s3.sh\n",
			"s3.sh": "bash s4.sh\nbash t4.sh\n",
			"s4.sh": `trap '${lines(8, (at) => `bash z${at}.sh`)
				.trim()
				.replaceAll("\n", "; ")}' EXIT\n`,
			"t4.sh": "bash y.sh\n",
		};

		expect(unreadOf(`${DELETE}; bash s1.sh`, files)?.[0]).toBe("y.sh");
	});

	it("is not named for a trap that runs it past the depth, where it is read nearer", () => {
		const files: Record<string, string> = {
			"s1.sh": "bash s2.sh\ntrap 'bash w.sh' EXIT\n",
			"s2.sh": "bash s3.sh\n",
			"s3.sh": "bash s4.sh\n",
			"s4.sh": "trap 'bash z.sh' EXIT\n",
			"w.sh": "bash z.sh\n",
			"z.sh": "echo\n",
		};

		expect(unreadOf(`${DELETE}; bash s1.sh`, files)).toEqual([]);
	});

	it("names no file fetched before that is come to by one more path than it is followed by", () => {
		const files: Record<string, string> = {
			"hips18.sh": lines(18, (at) => `cd h${at}\nbash ../hip.sh\ncd ..`),
			"hip.sh": "./tip.sh\n",
			"h17/tip.sh": `${DELETE}\n`,
		};

		expect(unreadOf("bash hips18.sh", files)).toEqual([]);
	});

	it("names no path past the depth that was looked for above and wasn't there", () => {
		const files: Record<string, string> = {
			"s1.sh": "bash gone.sh\nbash s2.sh\n",
			"s2.sh": "bash s3.sh\n",
			"s3.sh": "bash s4.sh\n",
			"s4.sh": "bash gone.sh\n",
		};

		expect(unreadOf(`${DELETE}; bash s1.sh`, files)).toEqual([]);
	});

	it("names no file read above that is run again past the depth by another path", () => {
		// Main named `d/../s1.sh`, which is `s1.sh`, read first of all.
		const files: Record<string, string> = {
			"s1.sh": "bash s2.sh\n",
			"s2.sh": "bash s3.sh\n",
			"s3.sh": "bash s4.sh\n",
			"s4.sh": "cd d\nbash ../s1.sh\n",
		};

		expect(unreadOf(`${DELETE}; bash s1.sh`, files)).toEqual([
			"../s1.sh",
			"d/s2.sh",
		]);
	});
});

describe("what following a text again costs", () => {
	it("follows a text from another folder for what main paid to read it there, and no further", () => {
		// Main asks about neither: it read a file again, and paid
		// again, for each path it came to it by, and its sum was spent
		// on the third. Followed for nothing, as often as it is come
		// to, a text the sum bought once is walked seventeen times.
		const thrice =
			"cd g1; bash ../long.sh; cd ../g2; bash ../long.sh; cd ../g3; bash ../long.sh";
		const twice = "cd g1; bash ../long.sh; cd ../g3; bash ../long.sh";

		expect(asItStands(thrice)?.grave ?? []).toEqual([]);
		expect(asked).not.toContain("g3/long-del.sh");
		// Main's sum is reckoned with the reading of what it never read,
		// so the file found is named as one that sum ran out on besides.
		expect(asItStands(twice)?.grave).toEqual([
			DELETE,
			"script by bash naming kubectl in g3/long-del.sh (a program's script, whose calls can't be read)",
		]);
	});

	it("follows what the other reading runs from another folder for what it cost to read, from a like sum", () => {
		const thrice =
			"cd g1; bash ../torn.sh; cd ../g2; bash ../torn.sh; cd ../g3; bash ../torn.sh";
		const twice = "cd g1; bash ../torn.sh; cd ../g3; bash ../torn.sh";

		expect(asItStands(thrice)?.grave ?? []).toEqual([]);
		expect(asked).toContain("g2/torn-del.sh");
		expect(asked).not.toContain("g3/torn-del.sh");
		// What main's reading runs is still found there, from its own.
		expect(asked).toContain("g3/torn-on.sh");
		expect(asItStands(twice)?.grave).toEqual([DELETE]);
	});

	it("pays for main's reading from a sum no other reading spends", () => {
		// Main asks: its sum bought the three. The other reading of the
		// first costs twice as much, and would leave none for the third.
		const found = asItStands(
			"cd g1; bash ../torn.sh; cd ../g2; bash ../torn.sh; cd ../g3; bash ../long.sh",
		);

		expect(asked).toContain("g3/long-del.sh");
		// Past the sum for judging it, the file is asked about by name.
		expect(found?.graveIn).toEqual(["g3/long-del.sh"]);
	});
});
