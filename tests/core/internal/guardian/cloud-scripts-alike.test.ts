import { describe, expect, it } from "vitest";
import {
	alike,
	hides,
} from "../../../../lib/core/internal/guardian/cloud-script-runs.ts";
import {
	madeIn,
	readIn,
	runMade,
	type ScriptRun,
	Spellings,
} from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import {
	handsOn,
	splitWords,
} from "../../../../lib/core/internal/guardian/cloud-script-words.ts";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The seventeenth round on #2783. A file read with a run's words was
// held to run what it runs as it stands where the two readings ran
// the same files as often, whatever words each run had, so a word
// that hid one run and made another in its place lost the run main
// found, unsaid. The two are now alike only where the words fill the
// words of each run and do nothing more, and a reading that isn't
// followed leaves each file main found from it as main found it.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const KC = 'kubectl --context acme-prod "$@"\n';

/** What main records of {@link KC}, read with none of its words. */
const STANDS = "kubectl --context acme-prod $@";

const DELETE = "kubectl --context acme-prod delete ns x";

/** A file a word of `#` hides the delete of. */
const HIDE = 'bash -c "true $1; bash ops/kc.sh delete ns x"\n';

// A folder near the longest path, by its names and as one name.
const LONG = new Array(2048).fill("d").join("/");
const DEEP = "d".repeat(4000);

/** A file too long to place twice within the sum. */
const BIG = `bash -c "true $1; cd ${DEEP}; ${"./y; ".repeat(1500)}bash /w/kc.sh $2 $3"\n`;

/** Three lines that each set a folder's name, read past by main. */
const SET3 =
	": ${D0:=$(cd d0 && pwd)}\n: ${D1:=$(cd d1 && pwd)}\n: ${D2:=$(cd d2 && pwd)}\n";

const FILES: Record<string, string> = {
	"ops/kc.sh": KC,
	"top.sh": KC,
	"/w/kc.sh": KC,
	"hide.sh": HIDE,
	"same.sh": `${HIDE}"$2" ops/kc.sh get pods\n`,
	"word.sh": `${HIDE}$2\n`,
	"swap4.sh": `${HIDE}"$2" "$3" "$4" "$5"\n`,
	"sneak.sh":
		'cd ops\n"$2" "$3" "$4" "$5"\ntrap "cd $6" EXIT\ntrap "cd $7" INT\ntrap "cd $8" TERM\nbash kc.sh delete ns x\nbash -c "true $1; cd d0; cd d1; cd d2; bash kc.sh"\n',
	"kind.sh": 'bash -c "true $1; . ops/kc.sh apply -f x.yaml"\n',
	"sourced.sh": 'bash -c "true $1; . ops/kc.sh"\n',
	"more.sh": 'bash -c "bash ops/kc.sh $1"\n',
	"fewer.sh": 'bash -c "bash ops/kc.sh get $1 pods"\n',
	"swap.sh": `${HIDE}"$2" "$3"\n`,
	"echo.sh": "echo more\n",
	// Files whose words only fill the words of what they run.
	"pass.sh": 'bash ops/kc.sh "$@"\n',
	"ns.sh": 'bash ops/kc.sh get pods -n "team-$1-x"\n',
	"split.sh": "bash ops/kc.sh $1\n",
	"unset.sh": "bash ops/kc.sh $1 pods $2\n",
	"braces.sh": "bash ops/kc.sh ${1} ${2}\n",
	"all.sh": 'bash ops/kc.sh "${@}"\n',
	"star.sh": "bash ops/kc.sh $*\n",
	"source.sh": ". ops/kc.sh\n",
	"source-said.sh": ': "$1"\n. ops/kc.sh\n',
	"source-own.sh": '. ops/kc.sh get "$1"\n',
	"two.sh": "bash ops/kc.sh $1 pods\nbash ops/kc.sh $2 pods\n",
	"empty.sh": "bash ops/kc.sh $1 pods -l ''\n",
	// Words in quotes, which aren't told where they would part.
	"quoted-star.sh": 'bash ops/kc.sh "$*"\n',
	"quoted-unset.sh": 'bash ops/kc.sh $1 pods "$2"\n',
	// A file run from a folder too long to place what it runs under.
	"/w/hand.sh": 'bash top.sh "$@"\n',
	"big.sh": BIG,
	// Five files down, and the fourth runs one the first ran.
	"a.sh": "bash on.sh get pods\nbash b.sh\n",
	"b.sh": "bash c.sh\n",
	"c.sh": "bash d.sh\n",
	"d.sh": "bash on.sh delete ns x\n",
	"on.sh": 'bash ops/kc.sh "$@"\n',
	// Files that run a file only with their words, or in one reading
	// of two, and the file each runs from two folders.
	"/w/run.sh": '"$@"\n',
	"/w/torn.sh": ": ${A:-'}; bash k.sh; : '}\n",
	"k.sh": "kubectl --context acme-prod get pods\n",
	"d/k.sh": `${DELETE}\n`,
	// A file sourced and run by one path, which main's reading ran once.
	"both.sh": `cd ops\n. ./kc.sh\n${SET3}bash kc.sh\n`,
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string) => judgeWithScripts(command, PROD, read);

describe("a file run with words that do more than fill the words of what it runs", () => {
	it.each([
		[
			"hide a run and make another in its place",
			"bash hide.sh '; bash ops/kc.sh get pods #'",
		],
		["hide a run and name the program of the next", "bash same.sh '#' bash"],
		[
			"hide a run and are another themselves",
			"bash word.sh '#' 'bash ops/kc.sh get pods'",
		],
		[
			"hide a run and are each word of another",
			"bash swap4.sh '#' bash ops/kc.sh get pods",
		],
		[
			"hide a run and move another under its folder",
			"bash sneak.sh '#' bash kc.sh get pods d0 d1 d2",
		],
		[
			"make more words of a run than it is handed",
			"bash more.sh 'get pods; x'",
		],
		["leave a run fewer words than it has", "bash fewer.sh '#'"],
	])("records what the file runs as main does where they %s", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toEqual([STANDS]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("finds a file as it stands where a word has it run another way", () => {
		const found = judged("bash kind.sh '; bash ops/kc.sh apply -f x.yaml #'");

		expect(found?.writes).toContain(STANDS);
	});

	it("finds a sourced file as it stands where a word hands it words of its own", () => {
		const found = judged("bash sourced.sh '; . ops/kc.sh delete ns x #'");

		expect(found?.writes).toContain(STANDS);
		expect(found?.grave).toEqual([DELETE]);
	});

	it("finds a sourced file as it stands where a word hands it one word for the file's one", () => {
		const found = judged("bash sourced.sh '; . ops/kc.sh delete #'");

		expect(found?.writes).toContain(STANDS);
	});

	it.each([
		["parts first", "bash swap.sh '#' bash echo.sh; bash swap.sh ok true ok"],
		["parts last", "bash swap.sh ok true ok; bash swap.sh '#' bash echo.sh"],
	])(
		"holds to a reading that %s, whatever another reading of the file does",
		(_, command) => {
			const found = judged(command);

			expect(found?.writes).toEqual([DELETE, STANDS]);
			expect(found?.grave).toEqual([DELETE]);
		},
	);
});

describe("a file run with words that only fill the words of what it runs", () => {
	it.each([
		["each a word of its own", "bash pass.sh get pods"],
		["one within a word", "bash ns.sh web"],
		["one split at its space", "bash split.sh 'get pods'"],
		["one that isn't there", "bash unset.sh get"],
		["each in braces", "bash braces.sh get pods"],
		["all in braces", "bash all.sh get pods"],
		["all by the star", "bash star.sh get pods"],
		["the file's own, to a file it sources", "bash source.sh get pods"],
		["the file's own, past a word it names", "bash source-said.sh get pods"],
		["one to a file it sources with words", "bash source-own.sh pods"],
		["one each to two runs", "bash two.sh get describe"],
		["one beside an empty word of the file's", "bash empty.sh get"],
	])("reads what it runs with them: %s", (_, command) => {
		expect(judged(command)).toBeNull();
	});

	it.each([
		["a word that holds a space", "bash pass.sh get 'my pods'", []],
		[
			"the star of two words",
			"bash quoted-star.sh get pods",
			["kubectl --context acme-prod get pods"],
		],
		["a word that isn't there", "bash quoted-unset.sh get", []],
	])(
		"records what it runs as main does where quotes hold %s",
		(_, command, more) => {
			const found = judged(command);

			expect(found?.writes).toEqual([...more, STANDS]);
			expect(found?.grave).toEqual([]);
		},
	);
});

describe("a file run again from another folder", () => {
	it.each([
		[
			"only its words run a file",
			"bash /w/run.sh bash k.sh; cd d; bash /w/run.sh bash k.sh",
		],
		[
			"only one reading of it runs a file",
			"bash /w/torn.sh; cd d; bash /w/torn.sh",
		],
	])("is read there too where %s", (_, command) => {
		expect(judged(command)?.grave).toEqual([DELETE]);
	});
});

describe("a reading with words that isn't followed", () => {
	it.each([
		[
			"by its names",
			`bash /w/hand.sh get pods; cd ${LONG}; bash /w/hand.sh delete ns x`,
		],
		[
			"by a trap",
			`bash /w/hand.sh get pods; trap 'cd ${LONG}' EXIT; bash /w/hand.sh delete ns x`,
		],
	])(
		"reads a file run again from a folder too long to place under, %s, where the command started",
		(_, command) => {
			expect(judged(command)?.grave).toEqual([DELETE]);
		},
	);

	it("records as main does a file whose reading as it stands is past the placing sum", () => {
		const found = judged("bash big.sh x get pods; bash big.sh '#' get pods");

		expect(found?.writes).toEqual([STANDS]);
		expect(found?.unread).toEqual([]);
	});

	it("records as main does what a file runs past the fourth file", () => {
		const found = judged("bash a.sh");

		expect(found?.writes).toEqual([STANDS]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("records as main does a file sourced and run by one path", () => {
		const found = judged("bash both.sh get pods");

		expect(found?.writes).toEqual([STANDS]);
	});
});

describe("a file sourced with no words of its own", () => {
	const sourced = (...args: string[]): ScriptRun[] => [
		{ path: "kc.sh", kind: "shell", by: "source", folder: "", args },
	];

	it.each([
		["the file's own", ["get", "pods"], true],
		["fewer", ["get"], false],
		["more", ["get", "pods", "x"], false],
		["others", ["get", "nodes"], false],
	])("is read with the file's words where it has %s", (_, has, told) => {
		expect(alike(sourced(...has), sourced(), ["get", "pods"]), `${has}`).toBe(
			told,
		);
	});
});

describe("a file run with no words", () => {
	it("is run with none, whatever words the file that runs it has", () => {
		const run: ScriptRun[] = [
			{ path: "kc.sh", kind: "shell", by: "bash", folder: "", args: [] },
		];

		expect(alike(run, run, ["get", "pods"]), "none handed on").toBe(true);
	});
});

describe("the words a file's text hands a run", () => {
	const hands = (args: string[], words: string[], made: string[]) =>
		handsOn(args, splitWords(words), made);

	it.each([
		["every word, each its own", ["$@"], ["get", "pods"], ["get", "pods"]],
		["a word by its number", ["$2", "$1"], ["a", "b"], ["b", "a"]],
		["a word within another", ["-n", "x$1y"], ["a"], ["-n", "xay"]],
		["two in one word", ["$1$2"], ["a", "b"], ["ab"]],
		["a word split at its spaces", ["$1"], [" a  b "], ["a", "b"]],
		[
			"a word split at a tab and a line's end",
			["$1"],
			["a\tb\nc"],
			["a", "b", "c"],
		],
		["all, joined at their ends", ["x$@y"], ["a", "b c"], ["xa", "b", "cy"]],
		["a word in braces", ["${1}", "${@}"], ["a", "b"], ["a", "a", "b"]],
		["no word for one that isn't there", ["a", "$3", "z"], ["x"], ["a", "z"]],
		["an empty word of its own", ["", "$1"], ["a"], ["", "a"]],
		[
			"a word that names none",
			["$x", "$0", "${0}", "${10}"],
			["a"],
			["$x", "$0", "${0}", "${10}"],
		],
		["the first and a nought", ["$10"], ["a"], ["a0"]],
	])("are %s", (_, args, words, made) => {
		expect(hands(args, words, made), `${args} handed ${words}`).toBe(true);
	});

	it.each([
		["one fewer", ["$@"], ["get", "pods"], ["get"]],
		["one more", ["$@"], ["get", "pods"], ["get", "pods", "x"]],
		["another", ["$1"], ["get"], ["delete"]],
		["one where the shell makes two", ["$1"], ["a b"], ["a b"]],
		["an empty one where the shell makes none", ["$2"], ["a"], [""]],
		["the last of all left out", ["$@", "z"], ["a", "b"], ["a", "z"]],
		["a longer one", ["x$1"], ["a"], ["xab"]],
	])("aren't %s", (_, args, words, made) => {
		expect(hands(args, words, made), `${args} handed ${words}`).toBe(false);
	});

	it("are told no further than the first that differs", () => {
		// 20,000 runs that each name every word, of 20,000 words: each
		// word of each run told, it would be four hundred million.
		const split = splitWords(
			Array.from({ length: 20_000 }, (_, at) => `w${at}`),
		);
		const from = performance.now();

		for (let run = 0; run < 20_000; run += 1)
			expect(handsOn(["$@$@"], split, ["$@$@"]), "its own text").toBe(false);

		expect(performance.now() - from).toBeLessThan(2000);
	});
});

describe("a grave call a filled reading hides", () => {
	it("is told among 200,000 calls by looking each up, not by reading them all for each", () => {
		// Read through for each, eight fillings of 19,000 deletes took
		// under five seconds, too near what they take looked up to tell
		// by the clock; these would take most of a minute.
		const calls = Array.from({ length: 200_000 }, (_, at) => `bq rm a${at}`);
		const from = performance.now();

		expect(hides([...calls], calls), "each call found").toBe(false);
		expect(hides(["bq rm b", ...calls.slice(1)], calls), "one lost").toBe(true);

		expect(performance.now() - from).toBeLessThan(2000);
	});
});

describe("what tells one run of a file from another", () => {
	const run = { kind: "shell", by: "bash", args: ["get", "pods x"] } as const;

	it.each([
		["the text that made it", runMade(1, 0, 0, run)],
		["the folder that text was read in", runMade(0, 1, 0, run)],
		["the folder it ran the file in", runMade(0, 0, 1, run)],
		["how the file is read", runMade(0, 0, 0, { ...run, kind: "named" })],
		["a file sourced", runMade(0, 0, 0, { ...run, by: "source" })],
		[
			"where one word ends",
			runMade(0, 0, 0, { ...run, args: ["get pods", "x"] }),
		],
	])("is %s", (_, other) => {
		expect(other).not.toBe(runMade(0, 0, 0, run));
	});

	it("opens with the reading that made it, whatever its words hold", () => {
		const made = runMade(12, 3, 4, { ...run, args: ["[", "12 3 "] });

		expect(madeIn(made)).toBe(readIn(12, 3));
		expect(madeIn(made)).not.toBe(readIn(1, 23));
	});

	it("is told by no more than its words, however long the folders it is made in", () => {
		// Eight files of 51,000 runs each, read in one folder of 4,000
		// characters and run in another: with both folders written out
		// for each run, two such files held a command five seconds, and
		// main a quarter of one.
		const files: Record<string, string> = {
			"go.sh": `cd /${"j".repeat(4000)}\n${Array.from({ length: 8 }, (_, at) => `bash /srv/r${at}.sh\n`).join("")}`,
		};
		for (let at = 0; at < 8; at += 1)
			files[`/srv/r${at}.sh`] =
				`cd /${"k".repeat(4000)}\n${". /c\n".repeat(51_000)}`;
		const from = performance.now();

		const found = judgeWithScripts("bash go.sh", PROD, (path) => files[path]);

		expect(performance.now() - from).toBeLessThan(8000);
		expect(found).toBeNull();
	}, 30_000);

	it("names a folder by a number, the same for the same folder", () => {
		const spellings = new Spellings();
		const long = spellings.folder(DEEP);

		expect(long).toBe(0);
		expect(spellings.folder("ops")).toBe(1);
		expect(spellings.folder(DEEP)).toBe(long);
	});
});
