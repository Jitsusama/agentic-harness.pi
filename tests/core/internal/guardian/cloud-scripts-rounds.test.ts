import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The eleventh and twelfth rounds on #2783: files that run each other,
// and a helper run again past the fourth file, were asked about or
// not by the order of two lines, the spelling of a path or a word the
// helper never uses. Main recorded each. Past the fourth file a file
// read above is now read once more with its words, and what that
// reading runs isn't followed.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const APPLY = "kubectl --context acme-prod apply -f app.yaml";

const KC = "exec kubectl --context acme-prod $@";

const SET = "gcloud config set project acme-prod";

const HOME = `cd /srv/tools\n${APPLY}\n[ "$1" = again ] || ./home.sh again "$@"\n`;

const FILES: Record<string, string> = {
	"kc.sh": '#!/bin/sh\nexec kubectl --context acme-prod "$@"\n',
	"roll.sh": `${APPLY}\n./check.sh "$@"\n`,
	"check.sh": './roll.sh --retry "$@"\n',
	"again.sh": `${APPLY}\n[ "$1" = again ] || ./again.sh again "$@"\n`,
	// A file that runs itself with one more word, whose call is its
	// fifth word, and one whose call is its sixth.
	"count5.sh":
		'kubectl --context acme-prod "$5" ns x\n./count5.sh "$@" delete\n',
	"count6.sh":
		'kubectl --context acme-prod "$6" ns x\n./count6.sh "$@" delete\n',
	// Two that run each other, the fifth reading of them a delete.
	"roll2.sh": 'kubectl --context acme-prod "$2" ns x\n./check2.sh "$@"\n',
	"check2.sh": './roll2.sh delete "$@"\n',
	// A helper at both ends of four files, and one that runs itself.
	"e1.sh": "./kc.sh get ns\n./e2.sh\n",
	"e2.sh": "./e3.sh\n",
	"e3.sh": "./e4.sh\n",
	"e4.sh": "./kc.sh delete ns x\n",
	"h1.sh": "./rk.sh get ns\n./h2.sh\n",
	"h2.sh": "./h3.sh\n",
	"h3.sh": "./h4.sh\n",
	"h4.sh": "./rk.sh delete ns x\n",
	"rk.sh":
		'[ "$1" = again ] || ./rk.sh again "$@"\nexec kubectl --context acme-prod "$@"\n',
	// The same helper, run at the far end for a read and with no words.
	"g1.sh": "./kc.sh get ns\n./g2.sh\n",
	"g2.sh": "./g3.sh\n",
	"g3.sh": "./g4.sh\n",
	"g4.sh": "./kc.sh get pods\n",
	"n1.sh": "./kc.sh get ns\n./n2.sh\n",
	"n2.sh": "./n3.sh\n",
	"n3.sh": "./n4.sh\n",
	"n4.sh": "./kc.sh\n",
	// A script of many verbs that runs four of its own with its words:
	// each reading names four more, 256 of them past the fourth file.
	"ops4.sh": `case "$1" in\n  up) ${["build", "push", "migrate", "roll"].map((verb) => `./ops4.sh ${verb} "$@"`).join("; ")} ;;\n  roll) ${APPLY} ;;\nesac\n`,
	// A helper run above, and at the fourth file with as many other
	// words as are read there, and with one more.
	"many.sh": "./kc.sh get ns\n./many2.sh\n",
	"many2.sh": "./many3.sh\n",
	"many3.sh": "./many4.sh\n",
	"many4.sh": Array.from(
		{ length: 4096 },
		(_, at) => `./kc.sh get pod-${at}\n`,
	).join(""),
	"more.sh": "./kc.sh get ns\n./more2.sh\n",
	"more2.sh": "./more3.sh\n",
	"more3.sh": "./more4.sh\n",
	"more4.sh": Array.from(
		{ length: 4097 },
		(_, at) => `./kc.sh get pod-${at}\n`,
	).join(""),
	// A helper that runs a file that isn't there, at both ends.
	"f1.sh": "./hm.sh get ns\n./f2.sh\n",
	"f2.sh": "./f3.sh\n",
	"f3.sh": "./f4.sh\n",
	"f4.sh": "./hm.sh apply -f x.yaml\n",
	"hm.sh": './absent.sh\nexec kubectl --context acme-prod "$@"\n',
	// An entry script its fourth file calls back with other words.
	"ops.sh":
		'[ "$1" = release ] && ./r2.sh\n[ "$1" = release ] || kubectl --context acme-prod "$@"\n',
	"r2.sh": "./r3.sh\n",
	"r3.sh": "./r4.sh\n",
	"r4.sh": "./ops.sh delete ns old\n",
	"ctl.sh":
		'case "$1" in\n  deploy) ./stage.sh ;;\n  *) kubectl --context acme-prod "$@" ;;\nesac\n',
	"stage.sh": "./migrate.sh\n",
	"migrate.sh": "./finish.sh\n",
	"finish.sh": "./ctl.sh delete job migrate\n",
	// Two ways down to one round, in either order of the lines.
	"start.sh": './lint.sh "$@"\n./ship.sh "$@"\n',
	"start2.sh": './ship.sh "$@"\n./lint.sh "$@"\n',
	"lint.sh": './gate.sh "$@"\n',
	"gate.sh": './check.sh "$@"\n',
	"ship.sh": './roll.sh "$@"\n',
	// Two ways down to a round of three, in either order of the lines.
	"tri1.sh": `${APPLY}\n./tri2.sh "$@"\n`,
	"tri2.sh": './tri3.sh "$@"\n',
	"tri3.sh": './tri1.sh --retry "$@"\n',
	"s3.sh": './lint3.sh "$@"\n./ship3.sh "$@"\n',
	"s3b.sh": './ship3.sh "$@"\n./lint3.sh "$@"\n',
	"lint3.sh": './gate3.sh "$@"\n',
	"gate3.sh": 'set -e\n./tri3.sh "$@"\n',
	"ship3.sh": './tri1.sh "$@"\n',
	// A round with a short way back and a long one.
	"a.sh": `${APPLY}\n./b.sh "$@"\n./c.sh "$@"\n`,
	"b.sh": './a.sh --retry "$@"\n',
	"c.sh": './d.sh "$@"\n',
	"d.sh": './a.sh --retry "$@"\n',
	// A file that runs itself, named two ways, and met a file later.
	"q0.sh": "./q1.sh\n",
	"q1.sh": "./q2.sh\n",
	"q2.sh": "bash again.sh web\n",
	"home.sh": HOME,
	"/srv/tools/home.sh": HOME,
	// A round through a wrapper that sources a file and runs its words.
	"release.sh": "./in-env.sh web\n",
	"in-env.sh": `[ "$1" = --in-env ] || exec ./with-env.sh ./in-env.sh --in-env "$@"\n${APPLY}\n`,
	"with-env.sh": '. ./env.sh\nexec "$@"\n',
	"env.sh": `${SET}\n`,
	// The wrapper handed, past the fourth file, a file not met before.
	"wa.sh": "./with-env.sh true\n./wb.sh\n",
	"wb.sh": "./wc.sh\n",
	"wc.sh": "./wd.sh\n",
	"wd.sh": "./with-env.sh ./we.sh\n",
	"we.sh": `${APPLY}\n`,
	// A helper run with the same words at both ends of four files,
	// the far end handing its own on.
	"top.sh": "./kc.sh get pods\n./m2.sh\n",
	"top2.sh": "bash ./kc.sh get pods\n./m2.sh\n",
	"top3.sh": "./kc.sh get pods\n./m2b.sh\n",
	"m2.sh": "./m3.sh\n",
	"m2b.sh": "./m3b.sh\n",
	"m3.sh": "./m4.sh web\n",
	"m3b.sh": "./m4b.sh get pods\n",
	"m4.sh": 'echo "checking $1"\n./kc.sh get pods\n',
	"m4b.sh": './kc.sh "$@"\n',
	"deploy.sh": "./notify.sh\n./build.sh\n",
	"build.sh": "./push.sh\n",
	"push.sh": "./roll3.sh web\n",
	"roll3.sh":
		'kubectl --context acme-prod apply -f "$1".yaml\n./notify.sh "$1"\n',
	"notify.sh": "kubectl --context acme-prod apply -f note.yaml\n",
	// A file sourced by each of four, which hands it its own words.
	"dep.sh": ". ./common.sh\n./bld.sh api\n",
	"bld.sh": '. ./common.sh\n./psh.sh "$1" eu\n',
	"psh.sh": '. ./common.sh\n./vfy.sh "$1" "$2" now\n',
	"vfy.sh": '. ./common.sh\necho "$3"\n',
	"common.sh": `log() { echo "[deploy] $*"; }\n${SET}\n`,
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string) => judgeWithScripts(command, PROD, read);

describe("files that run each other, past the fourth file", () => {
	it.each([
		["reached by two ways down, the short one first", "./start.sh web"],
		["reached by two ways down, the long one first", "./start2.sh web"],
		["of three, reached by the long way down first", "./s3.sh web"],
		["of three, reached by the short way down first", "./s3b.sh web"],
		["with a short way back and a long one", "./a.sh web"],
		["entered by one spelling and gone round by another", "bash q1.sh"],
		["gone round from a folder the file moves to", "./home.sh web"],
	])("records a round %s, with nothing unread", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("records a round through a wrapper that sources a file", () => {
		const found = judged("bash release.sh");

		expect(found?.writes).toEqual([APPLY, SET]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("reads two files that run each other as far as the fifth reading", () => {
		const found = judged("./roll2.sh get");

		expect(found?.grave).toEqual(["kubectl --context acme-prod delete ns x"]);
		expect(found?.unread).toEqual([]);
	});

	it("reads a file's fifth run of itself with its words", () => {
		expect(judged("./count5.sh a")?.grave).toEqual([
			"kubectl --context acme-prod delete ns x",
		]);
	});

	it("records as it stands a file whose sixth run of itself isn't followed", () => {
		// The seventeenth round: what the fifth reading runs is let go, so
		// the file is found as main found it, with none of its words.
		const found = judged("./count6.sh a");

		expect(found?.writes).toEqual([
			"kubectl --context acme-prod  ns x",
			"kubectl --context acme-prod $6 ns x",
		]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("names a file that runs itself by a path first met there as unread", () => {
		const found = judged("bash q0.sh");

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual(["./again.sh"]);
	});
});

describe("a file read above and run again past the fourth file", () => {
	// The thirteenth round: the readings past the fourth file were
	// counted with those above, and 256 of them took a script of four
	// verbs past the 128 there were, so its apply was asked about. Main
	// records.
	it("records a script that runs four of its own verbs with its words", () => {
		const found = judged("./ops4.sh up");

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("reads a helper there 4,096 times with other words, and no more", () => {
		const many = judged("bash many.sh");

		expect(many?.writes).toEqual([KC]);
		expect(many?.unread).toEqual([]);
		expect(judged("bash more.sh")?.unread).toEqual(["./kc.sh"]);
	});

	it.each([
		["a helper", "bash e1.sh", "exec kubectl", "delete ns x"],
		["a helper that runs itself", "bash h1.sh", "exec kubectl", "delete ns x"],
		["an entry script", "./ops.sh release", "kubectl", "delete ns old"],
		[
			"a script of many verbs",
			"./ctl.sh deploy",
			"kubectl",
			"delete job migrate",
		],
	])(
		"asks about %s for the call its words make there",
		(_, command, program, words) => {
			const found = judged(command);

			expect(found?.grave).toEqual([`${program} --context acme-prod ${words}`]);
			expect(found?.unread).toEqual([]);
		},
	);

	it.each([
		["a read at both ends, with other words", "bash g1.sh"],
		["the words it was read with", "bash top.sh"],
		[
			"the words it was read with, handed to a shell at one end",
			"bash top2.sh",
		],
		[
			"the words it was read with, handed on by the fourth file",
			"bash top3.sh",
		],
	])("finds a helper as it stands, run for %s", (_, command) => {
		// Main records the change, whatever the words make of the helper.
		const found = judged(command);

		expect(found?.writes).toEqual([KC]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("records a helper run there with no words for the call it makes", () => {
		const found = judged("bash n1.sh");

		expect(found?.writes).toEqual([KC]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("records a helper handed a word it never uses", () => {
		const found = judged("bash deploy.sh");

		expect(found?.writes).toEqual([
			"kubectl --context acme-prod apply -f note.yaml",
			"kubectl --context acme-prod apply -f web.yaml",
			"kubectl --context acme-prod apply -f $1.yaml",
		]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("records a file sourced by each of four, a function of which says its words", () => {
		const found = judged("bash dep.sh");

		expect(found?.writes).toEqual([SET]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("names a file it is handed there, not met before, as unread", () => {
		const found = judged("bash wa.sh");

		expect(found?.writes).toEqual([SET]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual(["./we.sh"]);
	});

	it("names no file it runs that was looked for above and isn't there", () => {
		const found = judged("bash f1.sh");

		// What the reading past the fourth file runs is let go, so the
		// file is found as it stands too.
		expect(found?.writes).toEqual([
			"exec kubectl --context acme-prod apply -f x.yaml",
			"exec kubectl --context acme-prod $@",
		]);
		expect(found?.unread).toEqual([]);
	});

	const LONG = `#${"-".repeat(4000)}\nexec kubectl --context acme-prod "$@"\n`;

	const long = (path: string) => (path === "./kc.sh" ? LONG : read(path));

	it("pays for filling a file in from the reading it is given", () => {
		// Eight lengths of the helper: read and judged as it stands, then
		// filled, read and judged for each of its two runs. Unpaid, the
		// two fillings would leave the shorter reading enough.
		const short = judgeWithScripts("bash g1.sh", PROD, long, 32_000);

		expect(short?.grave).toEqual([KC]);
		expect(short?.unread).toEqual(["./kc.sh"]);

		const paid = judgeWithScripts("bash g1.sh", PROD, long, 33_000);

		expect(paid?.writes).toEqual([KC]);
		expect(paid?.grave).toEqual([]);
		expect(paid?.unread).toEqual([]);
	});

	// The thirteenth round: the reading may run out on the filling
	// itself, the first or the second. These hold that it is caught
	// there and the file asked about as it stands; the case above
	// holds that the filling is paid for.
	it.each([10_000, 22_000])(
		"asks about the helper as it stands where %d characters run out filling it in",
		(reading) => {
			const found = judgeWithScripts("bash g1.sh", PROD, long, reading);

			expect(found?.writes).toEqual([KC]);
			expect(found?.grave).toEqual([KC]);
			expect(found?.unread).toEqual(["./kc.sh"]);
		},
	);

	it("pays nothing to fill in a run with no words, nor to read it twice", () => {
		const found = judgeWithScripts("bash n1.sh", PROD, long, 20_500);

		expect(found?.writes).toEqual([KC]);
		expect(found?.unread).toEqual([]);
	});

	// Telling whether a word is a variable's value reads its line
	// back, and a file may be all such lines, so each is paid for. A
	// quote or a word that follows no `=` reads nothing back.
	const APPLY_WORD = 'kubectl --context acme-prod apply -f "$1"\n';

	const LINES: Record<string, string> = {
		"quotes.sh": `echo ${'"x" '.repeat(20)}"$1"\n`.repeat(40) + APPLY_WORD,
		"sets.sh": `true ${"x".repeat(300)}; X="$1"\n`.repeat(40) + APPLY_WORD,
	};

	const lines = (path: string) => LINES[path];

	it("pays nothing more to fill in quotes and words that follow no `=`", () => {
		// Five lengths of 3,642: two as it stands, three with its word,
		// which is paid for at each of the 41 places it is put.
		const found = judgeWithScripts(
			"bash quotes.sh app.yaml",
			PROD,
			lines,
			19_500,
		);

		expect(found?.writes).toEqual([
			"kubectl --context acme-prod apply -f app.yaml",
			"kubectl --context acme-prod apply -f $1",
		]);
		expect(found?.unread).toEqual([]);
	});

	it("pays for each line read back to tell that a word is a variable's value", () => {
		// Six lengths of 12,602: five as above, and each line once more.
		const short = judgeWithScripts(
			"bash sets.sh app.yaml",
			PROD,
			lines,
			70_000,
		);
		const whole = judgeWithScripts(
			"bash sets.sh app.yaml",
			PROD,
			lines,
			77_000,
		);

		expect(short?.grave).toEqual(["kubectl --context acme-prod apply -f $1"]);
		expect(short?.unread).toEqual(["sets.sh"]);
		expect(whole?.grave).toEqual([]);
		expect(whole?.unread).toEqual([]);
	});
});
