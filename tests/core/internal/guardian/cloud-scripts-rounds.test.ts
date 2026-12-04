import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The eleventh round on #2783: files that run each other were asked
// about or not by the order of two lines or the spelling of a path,
// and a helper run again past the fourth file with the words it was
// read with was asked about. Main recorded each.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const APPLY = "kubectl --context acme-prod apply -f app.yaml";

const KC = "exec kubectl --context acme-prod $@";

const HOME = `cd /srv/tools\n${APPLY}\n[ "$1" = again ] || ./home.sh again "$@"\n`;

const FILES: Record<string, string> = {
	"kc.sh": '#!/bin/sh\nexec kubectl --context acme-prod "$@"\n',
	"roll.sh": `${APPLY}\n./check.sh "$@"\n`,
	"check.sh": './roll.sh --retry "$@"\n',
	"again.sh": `${APPLY}\n[ "$1" = again ] || ./again.sh again "$@"\n`,
	// A file whose call is its fifth word, that runs itself with one more.
	"count5.sh":
		'kubectl --context acme-prod "$5" ns x\n./count5.sh "$@" delete\n',
	// Two that run each other, the third reading of them a delete.
	"roll2.sh": 'kubectl --context acme-prod "$1" ns x\n./check2.sh "$@"\n',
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
	// Two ways down to one round, in either order of the lines.
	"start.sh": './lint.sh "$@"\n./ship.sh "$@"\n',
	"start2.sh": './ship.sh "$@"\n./lint.sh "$@"\n',
	"lint.sh": './gate.sh "$@"\n',
	"gate.sh": './check.sh "$@"\n',
	"ship.sh": './roll.sh "$@"\n',
	// A round with a short way back and a long one.
	"a.sh": `${APPLY}\n./b.sh "$@"\n./c.sh "$@"\n`,
	"b.sh": './a.sh --retry "$@"\n',
	"c.sh": './d.sh "$@"\n',
	"d.sh": './a.sh --retry "$@"\n',
	// A file that runs itself, named two ways.
	"q1.sh": "./q2.sh\n",
	"q2.sh": "bash again.sh web\n",
	"home.sh": HOME,
	"/srv/tools/home.sh": HOME,
	// A helper run with the same words at both ends of four files.
	"top.sh": "./kc.sh get pods\n./m2.sh\n",
	"top2.sh": "bash ./kc.sh get pods\n./m2.sh\n",
	"m2.sh": "./m3.sh\n",
	"m3.sh": "./m4.sh web\n",
	"m4.sh": 'echo "checking $1"\n./kc.sh get pods\n',
	"deploy.sh": "./notify.sh\n./build.sh\n",
	"build.sh": "./push.sh\n",
	"push.sh": "./roll3.sh web\n",
	"roll3.sh": 'kubectl --context acme-prod apply -f "$1".yaml\n./notify.sh\n',
	"notify.sh": "kubectl --context acme-prod apply -f note.yaml\n",
	// A file sourced by each of four, which hands it its own words.
	"dep.sh": ". ./common.sh\n./bld.sh api\n",
	"bld.sh": '. ./common.sh\n./psh.sh "$1" eu\n',
	"psh.sh": '. ./common.sh\n./vfy.sh "$1" "$2" now\n',
	"vfy.sh": '. ./common.sh\necho "$3"\n',
	"common.sh": "gcloud config set project acme-prod\n",
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string) => judgeWithScripts(command, PROD, read);

describe("files that run each other, past the fourth file", () => {
	it.each([
		["reached by two ways down, the short one first", "./start.sh web"],
		["reached by two ways down, the long one first", "./start2.sh web"],
		["with a short way back and a long one", "./a.sh web"],
		["entered by one spelling and gone round by another", "bash q1.sh"],
		["gone round from a folder the file moves to", "./home.sh web"],
	])("leaves a round %s where met, with nothing unread", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toEqual([APPLY]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("reads two files that run each other as far as the fourth", () => {
		expect(judged("./roll2.sh get")?.grave).toEqual([
			"kubectl --context acme-prod delete ns x",
		]);
	});

	it("misses what a file's fifth run of itself would make of it", () => {
		const found = judged("./count5.sh a");

		expect(found?.writes).toEqual(["kubectl --context acme-prod  ns x"]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});
});

describe("a file read above and run again past the fourth file", () => {
	it.each([
		["a helper", "bash e1.sh", "./kc.sh"],
		["a helper that runs itself", "bash h1.sh", "./rk.sh"],
	])("asks about %s run with other words", (_, command, helper) => {
		const found = judged(command);

		expect(found?.grave).toEqual([KC]);
		expect(found?.unread).toEqual([helper]);
	});

	it.each([
		["beside a run of it as it stands", "bash top.sh"],
		["handed to a shell at one end", "bash top2.sh"],
	])("passes over a run with the words it was read with, %s", (_, command) => {
		expect(judged(command)).toBeNull();
	});

	it("passes over a helper its words leave as it stands", () => {
		const found = judged("bash deploy.sh");

		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("passes over a file sourced by each of four, whose words it never uses", () => {
		const found = judged("bash dep.sh");

		expect(found?.writes).toEqual(["gcloud config set project acme-prod"]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});
});
