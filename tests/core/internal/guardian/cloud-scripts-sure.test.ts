import { describe, expect, it } from "vitest";
import { hides } from "../../../../lib/core/internal/guardian/cloud-script-runs.ts";
import {
	moved,
	runMade,
	Spellings,
	stepsOf,
} from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import {
	plainWords,
	rewords,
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
//
// The eighteenth. That held only where the words were what the file
// was handed, and a word a shell reads again, a file that sets its
// own words and a folder nothing reads each made them other words,
// unsaid: a delete ran where main recorded a change and this found
// none. A reading with words is now held to only where each word is
// plain and neither text may change its words or its folder; where
// one isn't, each file main's reading ran is found as main found it.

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
	"strict.sh": 'set -euo pipefail\nset +o posix\nbash ops/kc.sh "$@"\n',
	"runs-gone.sh": 'bash gone.sh\nbash ops/kc.sh "$@"\n',
	"here.sh":
		'cd "$(dirname "$0")"\necho "$(basename ${BASH_SOURCE[0]})"\nkubectl --context acme-prod "$@"\n',
	"moves-after.sh": 'bash ops/kc.sh "$@"\ncd "$OLDPWD"\n',
	"runs-unnamed.sh": 'bash "$DIR/kc.sh" delete ns x\nbash ops/kc.sh "$@"\n',
	"runs-named.sh": '$1 "$DIR/kc.sh" delete ns x\n',
	"runs-told.sh": 'bash `echo ops/kc.sh` delete ns x\nbash ops/kc.sh "$@"\n',
	"runs-any.sh": 'bash ops/*.sh delete ns x\nbash ops/kc.sh "$@"\n',
	"runs-one.sh": 'bash ops/k?.sh delete ns x\nbash ops/kc.sh "$@"\n',
	"runs-some.sh": 'bash ops/k[c].sh delete ns x\nbash ops/kc.sh "$@"\n',
	"runs-each.sh": 'bash ops/{kc,kd}.sh delete ns x\nbash ops/kc.sh "$@"\n',
	// Files whose words aren't surely what a run of theirs is handed.
	"w.sh": "bash ops/kc.sh --namespace=$1 $2\n",
	"reset.sh": 'set -- delete ns x\nbash ops/kc.sh "$@"\n',
	"reset-past.sh": 'set -e -- delete ns x\nbash ops/kc.sh "$@"\n',
	"shifted.sh": 'shift\nbash ops/kc.sh "$@"\n',
	"fn.sh": 'run() { bash ops/kc.sh "$@"; }\nrun delete ns x\n',
	"named.sh": 'function run { bash ops/kc.sh "$@"; }\nrun delete ns x\n',
	"evals.sh": 'eval "$SETS"\nbash ops/kc.sh "$@"\n',
	"self.sh": 'bash ops/kc.sh "$@"\n[ "$1" = get ] && bash "$0" delete ns x\n',
	"self-source.sh":
		'bash ops/kc.sh "$@"\n[ "$1" = get ] && bash "${BASH_SOURCE[0]}" delete ns x\n',
	"splits.sh": "IFS=,\n$1\n",
	"made.sh": "$1 -- delete ns x\nbash ops/kc.sh $2 $3\n",
	"moves.sh": 'cd "$DIR"\nbash ops/kc.sh "$@"\n',
	"moves-by-word.sh": 'cd $1\nbash ops/kc.sh "$2" "$3"\n',
	"moves-by-words.sh":
		'cd ops\n"$1" "$2"\n"$1" "$3"\n"$1" "$4"\nbash kc.sh delete ns x\n',
	"sources-sets.sh": '. ./sets.sh\nbash ops/kc.sh "$@"\n',
	"sources-cds.sh": '. ./cds.sh\nbash ops/kc.sh "$@"\n',
	"sources-pushes.sh": '. ./pushes.sh\nbash ops/kc.sh "$@"\n',
	"sources-pops.sh": '. ./pops.sh\nbash ops/kc.sh "$@"\n',
	"sources-says.sh": '. ./says.sh\nbash ops/kc.sh "$@"\n',
	"sets.sh": "set -- delete ns x\n",
	"cds.sh": "cd /elsewhere\n",
	"pushes.sh": "pushd /elsewhere\n",
	"pops.sh": "popd\n",
	"says.sh": "export KUBECONFIG=/x\n",
	"does.sh": '"$@"\n',
	"sources-told.sh": '. ./does.sh cd /elsewhere\nbash ops/kc.sh "$@"\n',
	"runs-cds.sh": 'bash cds.sh\nbash ops/kc.sh "$@"\n',
	"runs-sets.sh": 'bash sets.sh\nbash ops/kc.sh "$@"\n',
	"sources-gone.sh": '. ./gone.sh\nbash ops/kc.sh "$@"\n',
	// Four files down to a run of a file never read, and to one of a
	// file that runs its words.
	"p1.sh": "bash p2.sh\n",
	"p2.sh": "bash p3.sh\n",
	"p3.sh": "bash p4.sh\n",
	"p4.sh": "bash never.sh delete ns x\n",
	"never.sh": 'bash ops/kc.sh "$@"\n',
	"q1.sh": "bash q2.sh\n",
	"q2.sh": "bash q3.sh\n",
	"q3.sh": "bash q4.sh\n",
	"q4.sh": "bash /w/run.sh bash ops/kc.sh delete ns x\n",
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
		["one that isn't there", "bash unset.sh get"],
		["each in braces", "bash braces.sh get pods"],
		["all in braces", "bash all.sh get pods"],
		["all by the star", "bash star.sh get pods"],
		["the file's own, to a file it sources", "bash source.sh get pods"],
		["the file's own, past a word it names", "bash source-said.sh get pods"],
		["one to a file it sources with words", "bash source-own.sh pods"],
		["one each to two runs", "bash two.sh get describe"],
		["options a file sets for itself", "bash strict.sh get pods"],
		["a file it runs that isn't there", "bash runs-gone.sh get pods"],
		["a file that moves to its own folder first", "bash here.sh get pods"],
		["a file that moves once it has run", "bash moves-after.sh get pods"],
		["a file it sources that says a name", "bash sources-says.sh get pods"],
		["a file it runs that moves", "bash runs-cds.sh get pods"],
		["a file it runs that sets its words", "bash runs-sets.sh get pods"],
		[
			"a word a file with none of its own is handed",
			"bash ops/kc.sh get pods; bash echo.sh 'a b'",
		],
	])("reads what it runs with them: %s", (_, command) => {
		expect(judged(command)).toBeNull();
	});

	it.each([
		["a word that holds a space", "bash pass.sh get 'my pods'", []],
		["a word split at its space", "bash split.sh 'get pods'", []],
		["an empty word of the file's", "bash empty.sh get", []],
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

describe("a file run with words that aren't surely what it is handed", () => {
	it.each([
		[
			"a word holds what a shell reads again",
			"bash more.sh '--v=1${IFS}delete${IFS}ns${IFS}x get'",
		],
		["a word opens with a space", "bash w.sh ' run' 'diff --image=nginx'"],
		[
			"a word sets the words of a file sourced after",
			"bash sourced.sh '--v=1; set -- delete ns x' get",
		],
		["the file sets its own words", "bash reset.sh get pods"],
		["the file sets them past an option", "bash reset-past.sh get pods"],
		["the file shifts its words", "bash shifted.sh get delete ns x"],
		["a function of the file has its own", "bash fn.sh get pods"],
		["a function it names so has its own", "bash named.sh get pods"],
		[
			"the file has a text of its own read as a command",
			"bash evals.sh get pods",
		],
		["the file runs itself with others", "bash self.sh get pods"],
		["the file runs itself by its source", "bash self-source.sh get pods"],
		["a word of the file's sets the others", "bash made.sh set get pods"],
		[
			"the file splits its words otherwise",
			"bash ops/kc.sh get pods; bash splits.sh bash,ops/kc.sh,delete,ns,x",
		],
		["the file moves to a folder that isn't read", "bash moves.sh get pods"],
		[
			"a word names the home folder, and is itself to the file",
			"bash moves-by-word.sh ~ get pods",
		],
		["a word moves it back", "bash moves-by-word.sh - get pods"],
		[
			"a word moves it to a folder it names",
			"bash moves-by-word.sh ops get pods",
		],
		[
			"its words move it more often than is followed",
			"bash moves-by-words.sh cd d0 d1 d2",
		],
		[
			"the command moves to a folder that isn't read",
			"cd /tm?/x; bash ops/kc.sh get pods",
		],
		["a file it sources can't be read", "bash sources-gone.sh get pods"],
		["a file it sources sets its words", "bash sources-sets.sh get pods"],
		["a file it sources moves it", "bash sources-cds.sh get pods"],
		["a file it sources moves it, kept", "bash sources-pushes.sh get pods"],
		["a file it sources moves it back", "bash sources-pops.sh get pods"],
		[
			"a file it sources moves it by its words",
			"bash sources-told.sh get pods",
		],
		[
			"the command sources one that moves it",
			". ./cds.sh; bash ops/kc.sh get pods",
		],
		[
			"a file it runs has a path that names none",
			"bash runs-unnamed.sh get pods",
		],
		[
			"a file its words name so isn't looked for till then",
			"bash ops/kc.sh get pods; bash runs-named.sh bash",
		],
		[
			"a file it runs is named by what a command says",
			"bash runs-told.sh get pods",
		],
		["a file it runs is any of a folder's", "bash runs-any.sh get pods"],
		["a file it runs is any of a name's", "bash runs-one.sh get pods"],
		["a file it runs is any of a letter's", "bash runs-some.sh get pods"],
		["a file it runs is each of a list", "bash runs-each.sh get pods"],
		[
			"a run past the fourth file isn't read",
			"bash ops/kc.sh get pods; bash p1.sh",
		],
		[
			"a file past the fourth runs its words",
			"bash /w/run.sh true; bash ops/kc.sh get pods; bash q1.sh",
		],
	])("records what main does where %s", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toEqual([STANDS]);
		expect(found?.grave).toEqual([]);
	});

	it.each([
		["", "a b", "$X", "a;b", "#", "'", '"', "a*", "a?", "{a,b}", "a\tb"],
		["`x`", "a|b", "a&b", "(a)", "a<b", "!x", "a\\b", "a\nb", "[a]"],
	])("tells a word a shell may read as more than itself: %#", (...words) => {
		for (const word of words)
			expect(plainWords(["get", word]), JSON.stringify(word)).toBe(false);
	});

	it("tells words a shell reads as themselves", () => {
		const told = [[], ["get", "-n", "a.b/c:d=e@f%g+h,i~j_k"], ["get", "~/x"]];

		expect(told.map(plainWords)).toEqual([true, true, false]);
	});

	it.each([
		"shift",
		"x; shift 2",
		"eval x",
		"IFS=,",
		"function f { :; }",
		"f() { :; }",
		"f ()\n{ :; }",
		"echo $0",
		"echo ${0}",
		"x=${BASH_SOURCE[0]}",
		'exec "$0" x',
		"bash $BASH_SOURCE x",
		"set --",
		"set -- a",
		"set a",
		"set -e x",
		"set -e -- a",
		"set -o pipefail a",
		'"set" "--" "a"',
	])("holds that a text may change its words: %s", (text) => {
		expect({ text, rewords: rewords(text) }).toEqual({ text, rewords: true });
	});

	it.each([
		'kubectl --context acme-prod "$@"',
		"set -e",
		"set -euo pipefail",
		"set -o pipefail; x",
		"x; set +o posix\ny",
		"set -e # a b",
		"set -e\nkubectl x",
		"set -e\t-u",
		"set -e && x",
		"set -e | x",
		"(set -e) x",
		"helm upgrade --set a=b",
		"kubectl config set-context x",
		"unset X; preset; setup; reshift; evaluate; functions",
		"mongosh --eval x; git diff --function-context; x --shift; eval-x; shift-x",
		"echo $(date) $10 $((1+2))",
		'cd "$(dirname "$0")"; x=$(basename $0)',
		'cd "$(dirname "${0}")"; x=$(basename ${0})',
		'cd "$(dirname "${BASH_SOURCE[0]}")"; x=$(basename ${BASH_SOURCE[0]})',
		"$(basename x)()",
	])("holds that a text keeps its words: %s", (text) => {
		expect({ text, rewords: rewords(text) }).toEqual({ text, rewords: false });
	});

	it("looks a text of 40,000 names through once each", () => {
		const from = performance.now();

		const long = ["a-".repeat(40_000), `a${" ".repeat(400_000)}b`];

		expect(long.map(rewords)).toEqual([false, false]);

		expect(performance.now() - from).toBeLessThan(1000);
	});

	it.each(["cd $D", "cd `x`", "cd a*", "cd a?", "cd -", "cd", "popd"])(
		"holds that a text moves to a folder that isn't read: %s",
		(text) => {
			expect(moved(stepsOf(`${text}; bash x.sh`))).toBeUndefined();
		},
	);

	it.each([
		["cd ops; cd d", '[["ops","d"]]'],
		["pushd ops", '[["ops"]]'],
		["true", "[[]]"],
	])("tells where a text moves by plain steps: %s", (text, to) => {
		expect(moved(stepsOf(`${text}; bash x.sh; cd /`))).toBe(to);
	});

	it.each(["bash y.sh; cd $D; true", "cd $D; cd $E; true"])(
		"tells of no step past the last file a text runs: %s",
		(text) => {
			expect(moved(stepsOf(text))).toBe("[[]]");
		},
	);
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
