import { describe, expect, it } from "vitest";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// The round on #2759: a wrapper that hands its words to a cloud
// program, a trap, and a program's name in a variable were each read
// as running nothing grave.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE =
	"gcloud compute instances delete cp-1 --project acme-prod --quiet";

const FILES: Record<string, string> = {
	"kc.sh": '#!/bin/sh\nexec kubectl --context acme-prod "$@"\n',
	"star.sh": "gcloud --project acme-prod $*\n",
	"braces.sh": "gcloud --project acme-prod ${@} ${1}\n",
	"second.sh": 'kubectl --context acme-prod "$2" ns "$1"\n',
	"inner.sh": 'bash -c "$1"\n',
	"pass.sh": './kc.sh "$@"\n',
	"fn.sh": 'run() { kubectl --context acme-prod "$@"; }\nrun get pods\n',
	"shift.sh": 'shift\nkubectl --context acme-prod "$@"\n',
	"trap.sh": `trap '${DELETE}' EXIT\n`,
	"var.sh": 'KUBECTL="kubectl --context acme-prod"\n$KUBECTL delete ns x\n',
	"big.sh": 'echo "$@"\n'.repeat(1001),
	"ops/there.sh": `${DELETE}\n`,
	"verb.sh": "VERB=delete\nkubectl --context acme-prod $VERB ns x\n",
	"del.py": `import os\nos.system("${DELETE}")\n`,
	"quiet.py": 'print("$1 compute instances delete x --project acme-prod")\n',
	"hello.py": 'print("hello")\n',
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

const judged = (command: string) => judgeWithScripts(command, PROD, read);

describe("a shell script handed words", () => {
	it.each([
		[
			"all of them, in quotes",
			"./kc.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"all of them, bare",
			"bash star.sh compute instances delete x",
			"gcloud --project acme-prod compute instances delete x",
		],
		[
			"all of them and the first, in braces",
			"bash braces.sh projects delete",
			"gcloud --project acme-prod projects delete projects",
		],
		[
			"each by its number, one of them two words",
			"bash second.sh 'a b' delete",
			"kubectl --context acme-prod delete ns a b",
		],
		[
			"a script for another shell",
			"bash inner.sh 'kubectl --context acme-prod delete ns x'",
			"kubectl --context acme-prod delete ns x",
		],
		[
			"all of them, by a script it sources",
			". ./kc.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"words it hands to a script of its own",
			"bash pass.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
	])(
		"is asked about for the call they make, given %s",
		(_what, command, call) => {
			expect(judged(command)?.grave).toEqual([call]);
		},
	);

	it.each([
		["words that only read", "./kc.sh get ns"],
		["words that only read, handed on", "bash pass.sh get ns"],
		[
			"a word whose quote would end it before a second command",
			"bash kc.sh get \"pods' ; kubectl --context acme-prod delete ns 'x\"",
		],
		[
			"a program's script, whose $1 is no word of its own",
			"python3 quiet.py gcloud",
		],
	])("finds nothing given %s", (_what, command) => {
		expect(judged(command)).toBeNull();
	});

	it.each([
		["no words", "./kc.sh"],
		[
			"a word that holds a second command",
			"./kc.sh 'get ns; kubectl --context acme-prod delete ns x'",
		],
		["a word with a quote in it", 'bash kc.sh "it\'s" delete'],
	])("is asked about nothing given %s", (_what, command) => {
		expect(judged(command)?.grave).toEqual([]);
	});

	it.each([
		["no words", "./kc.sh", "exec kubectl --context acme-prod $@"],
		[
			"fewer than it names",
			"bash second.sh a",
			"kubectl --context acme-prod $2 ns a",
		],
	])("is read as it stands where it is handed %s", (_what, command, call) => {
		expect(judged(command)?.writes).toEqual([call]);
	});

	it("is asked about once for the words that are grave, of two runs", () => {
		const found = judged("./kc.sh get ns; ./kc.sh delete ns x");

		expect(found?.grave).toEqual([
			"exec kubectl --context acme-prod delete ns x",
		]);
		expect(found?.scripts).toEqual(["./kc.sh"]);
	});

	// Stated limits: a function's own words are read as the script's, and
	// a shift is read past.
	it("reads a function's words as the script's, and asks", () => {
		expect(judged("bash fn.sh delete ns x")?.grave).toHaveLength(1);
	});

	it("reads no shift, so words moved by one are missed", () => {
		expect(judged("bash shift.sh x delete ns y")?.grave).toEqual([]);
	});

	it("is read as it stands, and said to be unread, where its words would make it a million characters longer", () => {
		const long = judged(`${DELETE}; bash big.sh ${"w".repeat(1000)}`);
		const short = judged(`${DELETE}; bash big.sh ${"w".repeat(999)}`);

		expect(long?.unread).toEqual(["big.sh"]);
		expect(short?.unread).toEqual([]);
	});
});

describe("a script that runs a cloud program another way", () => {
	it("is asked about for what its trap runs", () => {
		expect(judged("bash trap.sh")?.grave).toEqual([DELETE]);
	});

	// A stated limit: only a cloud program's call is followed.
	it("follows no variable that holds less than a program, and asks", () => {
		const found = judged("bash verb.sh");

		expect(found?.writes).toEqual(["kubectl --context acme-prod $VERB ns x"]);
		expect(found?.grave).toEqual([]);
	});

	it("is asked about for a call by a variable it set to the program", () => {
		expect(judged("bash var.sh")?.grave).toEqual([
			"kubectl --context acme-prod delete ns x",
		]);
	});
});

describe("the files a grave call was found in", () => {
	it("are named apart from the files only read", () => {
		const found = judged(
			"bash trap.sh; cd ops && bash there.sh; bash kc.sh get ns",
		);

		expect(found?.graveIn).toEqual(["trap.sh", "ops/there.sh"]);
		expect(found?.scripts).toEqual(["trap.sh", "ops/there.sh", "kc.sh"]);
	});

	it("leave out a file whose call changes something and isn't grave", () => {
		expect(judged("./kc.sh; bash trap.sh")?.graveIn).toEqual(["trap.sh"]);
	});

	it("name a program's script that names a grave call", () => {
		expect(judged("python3 del.py; python3 hello.py")?.graveIn).toEqual([
			"del.py",
		]);
	});

	it("are none where the command's own words hold it", () => {
		expect(judged(`${DELETE}; bash kc.sh get ns`)?.graveIn).toEqual([]);
	});

	it("name the file a script hands its words to, not the one that hands them", () => {
		expect(judged("bash pass.sh delete ns x")?.graveIn).toEqual(["./kc.sh"]);
	});
});
