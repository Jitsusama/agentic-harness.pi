import { describe, expect, it } from "vitest";
import { scriptsRun } from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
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

const API =
	"curl -X DELETE https://compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances/i";

const BIG_RUN = `${'echo "$1"\n'.repeat(1000)}./kc.sh "$@"\n`;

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
	// A thousand lines that hold its second word, a delete of its own,
	// and a call that is its words'.
	"big.sh": `${'echo "$2"\n'.repeat(1000)}${DELETE}\nkubectl --context acme-prod "$@"\n`,
	"note.sh": `echo "run for $1"\n${DELETE}\n`,
	"awk.sh": `awk '{print $1}' hosts\n${DELETE}\n`,
	"comment.sh": `# $1: the message\ngit commit -m "$1"\n${DELETE}\n`,
	// A word of `#` makes the rest of each of these a comment.
	"hash.sh": `bash -c "true $1; ${DELETE}"\n`,
	"hasharg.sh":
		'bash -c "true $1; gcloud compute instances delete $2 --project acme-prod"\n',
	"hashtwo.sh": `bash -c "true $1; ${DELETE}"\n$2\n`,
	"hashrun.sh": 'bash -c "true $1; bash trap.sh"\n',
	"hashkc.sh": 'bash -c "true $1; ./kc.sh"\n',
	"keeps.sh": "./kc.sh\n",
	"own.sh": ". ./kc.sh get ns\n",
	"sudo.sh": 'K="sudo kubectl --context acme-prod"\n$K delete ns x\n',
	"one.sh": "set -e\n$1\n",
	"mask.sh": 'MASK=$((1 << 4))\nexec kubectl --context acme-prod "$@"\n',
	"run.sh": 'exec "$@"\n',
	"fed.sh": "sudo -u deploy bash <<EOF\ncd /srv/app\n$@\nEOF\n",
	"bigrun.sh": BIG_RUN,
	"/srv/tools/bigrun.sh": BIG_RUN,
	"/srv/tools/bigops.sh": BIG_RUN.replace("./kc.sh", "./okc.sh"),
	"ops/okc.sh": 'exec kubectl --context acme-prod "$@"\n',
	"bigmid.sh": `${'echo "$1"\n'.repeat(1000)}./pass.sh "$@"\n`,
	// A wrapper that runs its words, and a file it is handed; a file
	// that hands its words on to that one.
	"bigwrap.sh": `${'echo "$2"\n'.repeat(1000)}"$@"\n`,
	"prep.sh": "kubectl --context acme-prod apply -f app.yaml\n",
	"hands.sh": './prep.sh "$@"\n',
	"open.sh": "bash <<EOF\n$1\n",
	"body.sh": "BODY=${BODY:-'{}'}\nexec kubectl --context acme-prod \"$@\"\n",
	"tag.sh":
		'stamp=`echo $1 | tr a-z A-Z`\nkubectl --context acme-prod "$2" ns "$3"\n',
	"env.sh": "env NAMESPACE=$1 ./deploy.sh\n",
	"quote.sh": "safe=${1//$'\\''/}\nexec kubectl --context acme-prod \"$@\"\n",
	"wide.sh": 'MASK=$((\n  1 << 4\n))\nexec kubectl --context acme-prod "$@"\n',
	"tick.sh": 'out=`echo $1; kubectl --context acme-prod "$2" ns "$3"`\n',
	"joined.sh": "env \\\n  NAMESPACE=$1 \\\n  ./deploy.sh\n",
	"esc.sh": `bash <<EOF\necho \\\\$(${DELETE})\nEOF\n`,
	"bigsecond.sh": `${'echo "$1"\n'.repeat(1000)}./second.sh "$@"\n`,
	"deep.sh": `${'"$('.repeat(40)}true${')"'.repeat(40)}\nkubectl --context acme-prod "$@"\n`,
	"bare.sh": "kubectl --context acme-prod $1\n",
	"all.sh": 'cmd="$*"\n$cmd\n',
	"arm.sh": 'case "$MODE" in\n  dry) exit 0 ;;\n  *) cmd="$@" ;;\nesac\n$cmd\n',
	"wrap.sh": ". ./kc.sh\n",
	"opt.sh": 'helm --kube-context acme-prod $2 uninstall "$1"\n',
	"dry.sh": 'kubectl --context acme-prod delete ns x "$@"\n',
	"ops/there.sh": `${DELETE}\n`,
	"infra/deploy/there.sh": `${DELETE}\n`,
	"/srv/tools/all.sh": "bash there.sh\n",
	"/srv/tools/del.sh": "./kc.sh delete ns x\n",
	"hashdel.sh": 'bash -c "true $1; bash /srv/tools/del.sh"\n',
	"rundel.sh": "bash /srv/tools/del.sh\n",
	// A word with an apostrophe, or of `#`, hides the run in each.
	"/srv/tools/hashtrap.sh": 'bash -c "echo $1; bash trap.sh"\n',
	"/srv/tools/hashthere.sh": 'bash -c "echo $1; bash there.sh"\n',
	"goes.sh": 'cd ops\nbash /srv/tools/hashthere.sh "it\'s"\n',
	"goesto.sh": 'cd "$1"\nbash /srv/tools/hashthere.sh "it\'s"\n',
	"/srv/tools/kc.sh": 'kubectl --context acme-prod "$@"\n',
	"api.sh": `${API}\n`,
	"both.sh": ". ./kc.sh\nbash ./kc.sh\n",
	"after.sh": "bash ./kc.sh\n. ./kc.sh\n",
	"verb.sh": "VERB=delete\nkubectl --context acme-prod $VERB ns x\n",
	"del.py": `import os\nos.system("${DELETE}")\n`,
	"quiet.py": 'print("$1 compute instances delete x --project acme-prod")\n',
	"hello.py": 'print("hello")\n',
	"/srv/tools/hello.py": 'print("hello")\n',
	"pyfirst.sh": 'bash -c "echo $1; python3 api.sh; bash api.sh"\n',
	"/srv/tools/tool": '#!/usr/bin/env python3\nprint("hello")\n',
	// Two files that run each other, with one more word each round.
	"roll.sh": 'kubectl --context acme-prod apply -f app.yaml\n./check.sh "$@"\n',
	"check.sh": './roll.sh --retry "$@"\n',
	// Three that run each other round, the same way.
	"tri1.sh": 'kubectl --context acme-prod apply -f app.yaml\n./tri2.sh "$@"\n',
	"tri2.sh": './tri3.sh "$@"\n',
	"tri3.sh": './tri1.sh --retry "$@"\n',
	// A file whose call is its fourth word, and that runs itself with
	// one more.
	"count.sh": 'kubectl --context acme-prod "$4" ns x\n./count.sh "$@" delete\n',
	// A file that runs itself, first reached four files deep.
	"p1.sh": "./p2.sh\n",
	"p2.sh": "./p3.sh\n",
	"p3.sh": "./self.sh\n",
	"self.sh":
		'[ -n "$1" ] || exec ./self.sh delete ns x\nexec kubectl --context acme-prod "$@"\n',
	"again.sh":
		'kubectl --context acme-prod apply -f app.yaml\n[ "$1" = again ] || ./again.sh again "$@"\n',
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
		[
			"a script it sources with no words, which has its own",
			"bash wrap.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"a command as one word, where it stands bare",
			`bash one.sh '${DELETE}'`,
			DELETE,
		],
		[
			"a verb and its words as one word, where it stands bare",
			"./bare.sh 'delete ns x'",
			"kubectl --context acme-prod delete ns x",
		],
		[
			"all of them, kept in a variable it then runs",
			"bash all.sh 'kubectl --context acme-prod' delete ns x",
			"kubectl --context acme-prod delete ns x",
		],
		[
			"all of them, kept in a variable a case's branch sets",
			"bash arm.sh 'kubectl --context acme-prod' delete ns x",
			"kubectl --context acme-prod delete ns x",
		],
		[
			"a script under a folder changed to between two apostrophes",
			"bash <<EOF\n: ${A:?A isn't set}\ncd ops\n: ${B:?B isn't set}\nbash there.sh\nEOF",
			DELETE,
		],
		[
			"a variable set between two apostrophes and run past them",
			`ssh bastion "cd \${APP:?APP isn't set}; K='kubectl --context acme-prod'; \\$K get pods; cd \${NS:?NS isn't set}; \\$K delete ns x"`,
			"kubectl --context acme-prod delete ns x",
		],
		// The round after: the second reading of a script a quote holds
		// open started where the first had got to, not where it began.
		[
			"a script run by a rooted path past a folder only one reading changes to",
			"bash <<EOF\n: ${A:?A isn't set}\ncd ops\n: ${B:?B isn't set}\nbash /srv/tools/all.sh\nEOF",
			DELETE,
		],
		[
			"a script run by a rooted path only one reading sees, past a folder both change to",
			"bash <<EOF\ncd ops\n: ${A:?A isn't set}\nbash /srv/tools/all.sh\n: ${B:?B isn't set}\nEOF",
			DELETE,
		],
		[
			"a script run by a rooted path past a folder only the first reading changes to",
			"X=${X:-'}'}; cd ops; echo it\\'s; bash /srv/tools/all.sh",
			DELETE,
		],
		[
			"a script under folders changed to before a script read twice and in it",
			"cd infra && bash <<EOF\ncd deploy\n: ${A:?A isn't set}\nbash there.sh\n: ${B:?B isn't set}\ncd logs\nEOF",
			DELETE,
		],
		[
			"a call past a variable one reading takes to hold another call",
			"bash <<EOF\nNS=${NS:?NS isn't set}\nkubectl --context acme-prod -n $NS get pods\nAPP=${APP:?APP isn't set}\nkubectl --context acme-prod -n $NS delete deployment $APP\nEOF",
			"kubectl --context acme-prod -n $NS delete deployment $APP",
		],
		// The round after that: a run was kept for one folder alone, and
		// a file read as it stands hid a later run of it with no words.
		[
			"a script run by a rooted path past a folder left with cd -",
			"cd ops && make && cd - && bash /srv/tools/del.sh",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"a script run by a rooted path past a folder left with popd",
			"pushd ops && make && popd && bash /srv/tools/del.sh",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"a script run with no words after a file that names it was read as it stands",
			"bash hashdel.sh '#'; bash rundel.sh",
			"exec kubectl --context acme-prod delete ns x",
		],
		// The round after that one: a rooted file was read as it stands
		// under the first folder alone, and a run took the place of an
		// earlier one of the same path and words, however each was run.
		[
			"a script a word hides in a rooted file, past a folder left with cd -",
			'cd logs && make && cd - && bash /srv/tools/hashtrap.sh "it\'s"',
			DELETE,
		],
		[
			"a script a word hides in a rooted file, past a folder left with popd",
			"pushd logs && make && popd && bash /srv/tools/hashtrap.sh '#'",
			DELETE,
		],
		[
			"a rooted file's words that weren't filled in, past a folder left with cd -",
			`cd logs && make && cd - && bash /srv/tools/bigrun.sh ${"w".repeat(1100)} delete ns x`,
			"exec kubectl --context acme-prod $@",
		],
		[
			"a rooted file's words that weren't filled in, in the first of two folders",
			`cd ops && bash /srv/tools/bigops.sh ${"w".repeat(1100)} delete ns x`,
			"exec kubectl --context acme-prod $@",
		],
		[
			"a script a rooted file names in a folder no earlier run of it stood in",
			'bash /srv/tools/hashthere.sh ok; bash /srv/tools/hashthere.sh "it\'s"; bash goes.sh',
			DELETE,
		],
		[
			"a script a rooted file names in a folder a word alone leads to",
			'bash /srv/tools/hashthere.sh ok; bash /srv/tools/hashthere.sh "it\'s"; bash goesto.sh ops',
			DELETE,
		],
		[
			"a shell's script a program is handed after",
			"bash api.sh; python3 api.sh",
			API,
		],
		[
			"a shell's script a program is handed first",
			"python3 api.sh; bash api.sh",
			API,
		],
		[
			"a file sourced and then run",
			"bash both.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"a file run and then sourced",
			"bash after.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		[
			"a wrapper a program is handed after, on the same words",
			"./kc.sh delete ns x; python3 ./kc.sh delete ns x",
			"exec kubectl --context acme-prod delete ns x",
		],
		// The round after that: a run read as it stands kept no kind.
		[
			"a shell's script a program is handed first, in a file read as it stands",
			'bash pyfirst.sh "it\'s"',
			API,
		],
		[
			"a call between two apostrophes, a parameter with none past them",
			"bash <<EOF\n: ${A:?A isn't set}\ngcloud projects delete acme-prod --quiet\n: ${B:?B isn't set}\necho ${HOME}\nEOF",
			"gcloud projects delete acme-prod --quiet",
		],
		[
			"one word where it names two, the missing one bare",
			"./opt.sh web",
			"helm --kube-context acme-prod uninstall web",
		],
	])(
		"is asked about for the call they make, given %s",
		(_what, command, call) => {
			expect(judged(command)?.grave).toEqual([call]);
		},
	);

	it("is found as it stands too, given a word whose quote would end it before a second command", () => {
		// The word is one word to the script, and the file is found as
		// it stands whatever a reading with its words makes of it.
		const found = judged(
			"bash kc.sh get \"pods' ; kubectl --context acme-prod delete ns 'x\"",
		);

		expect(found?.writes).toEqual(["exec kubectl --context acme-prod $@"]);
		expect(found?.grave).toEqual([]);
	});

	it.each([
		["words that only read", "./kc.sh get ns"],
		["words that only read, handed on", "bash pass.sh get ns"],
		["words that only read, to a script it sources", "bash wrap.sh get ns"],
		["words a script it sources has others than", "bash own.sh delete ns x"],
	])("is found as it stands, as main found it, given %s", (_what, command) => {
		// No reading knows the words a file is handed surely enough to
		// leave out what main recorded of it.
		const found = judged(command);

		expect(found?.writes).toEqual(["exec kubectl --context acme-prod $@"]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("finds nothing given a program's script, whose $1 is no word of its own", () => {
		expect(judged("python3 quiet.py gcloud")).toBeNull();
	});

	it.each([
		["no words", "./kc.sh"],
		[
			"a word that holds a second command",
			"./kc.sh 'get ns; kubectl --context acme-prod delete ns x'",
		],
		["a word with a quote in it", 'bash kc.sh "it\'s" delete'],
		["words it hands to no script it runs", "bash keeps.sh delete ns x"],
	])("is asked about nothing given %s", (_what, command) => {
		expect(judged(command)?.grave).toEqual([]);
	});

	it.each([
		["no words", "./kc.sh", "exec kubectl --context acme-prod $@"],
		[
			"no words, by a run a word of the command's hides",
			"bash hashkc.sh '#'",
			"exec kubectl --context acme-prod $@",
		],
		[
			"no words, after a file that names it was read as it stands",
			"bash hashkc.sh '#'; bash keeps.sh",
			"exec kubectl --context acme-prod $@",
		],
	])("is recorded for the call it makes, handed %s", (_what, command, call) => {
		expect(judged(command)?.writes).toEqual([call]);
	});

	it("is recorded for the call it makes, handed fewer than it names, the missing one an empty word", () => {
		expect(judged("bash second.sh a")?.writes).toEqual([
			"kubectl --context acme-prod  ns a",
			"kubectl --context acme-prod $2 ns $1",
		]);
	});

	// The round on #2783: a word pasted where the script already quotes
	// opened a quote that took the rest of the file, its delete included.
	it.each([
		["a double quote, inside a quoted string", "bash note.sh '\"'"],
		["an apostrophe, inside a quoted string", 'bash note.sh "it\'s"'],
		["an apostrophe, inside single quotes", 'bash awk.sh "it\'s"'],
		[
			"an apostrophe and a newline, inside a comment",
			'bash comment.sh "it\'s\nso"',
		],
	])(
		"is still asked about a delete of its own, handed %s",
		(_what, command) => {
			expect(judged(command)?.grave).toEqual([DELETE]);
		},
	);

	it("is asked about a delete a word hides, since it is read as it stands too", () => {
		expect(judged("bash hash.sh '#'")?.grave).toEqual([DELETE]);
	});

	it("is asked about a delete a word hides, written with a word of its own", () => {
		expect(judged("bash hasharg.sh '#' cp-1")?.grave).toEqual([
			"gcloud compute instances delete $2 --project acme-prod",
		]);
	});

	it("is asked about a delete a word hides beside one its words make", () => {
		const made = "kubectl --context acme-prod delete ns y";

		expect(judged(`bash hashtwo.sh '#' '${made}'`)?.grave).toEqual([
			made,
			DELETE,
		]);
	});

	it("is asked about a delete in a script whose run a word hides", () => {
		const found = judged("bash hashrun.sh '#'");

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.graveIn).toEqual(["trap.sh"]);
	});

	it("is asked about a delete it holds as its words make it, and as it stands", () => {
		expect(judged("bash dry.sh --now")?.grave).toEqual([
			"kubectl --context acme-prod delete ns x --now",
			"kubectl --context acme-prod delete ns x $@",
		]);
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

	// The round on the filler: each of these read as no delete.
	it.each([
		["past a shift in arithmetic", "bash mask.sh delete ns x"],
		[
			"inside a substitution, to a shell fed a heredoc",
			"bash fed.sh 'out=$(gcloud projects delete acme-prod --quiet)'",
		],
		// The round after, each read as no delete at the commit before.
		[
			"in a heredoc no line ends, fed to a shell",
			"bash open.sh 'true;kubectl --context acme-prod delete ns x'",
		],
		["under a default with a brace in quotes", "bash body.sh delete ns x"],
		["past a word with a backtick in backticks", "bash tag.sh 'a`b' delete x"],
		[
			"where env takes a setting's words apart",
			"bash env.sh 'x kubectl --context acme-prod delete ns web'",
		],
		// And the round after that.
		[
			"under a pattern with a quote a dollar opens",
			"bash quote.sh delete ns x",
		],
		["past a shift on a line of its own", "bash wide.sh delete ns x"],
		["past a word with a quote in backticks", `bash tick.sh "it's" delete web`],
		[
			"where env takes a setting's words apart on a joined line",
			"bash joined.sh 'x kubectl --context acme-prod delete ns web'",
		],
	])("is asked about for a delete its words make %s", (_how, command) => {
		expect(judged(command)?.grave).toHaveLength(1);
	});

	it("is asked about a delete the shell that feeds a heredoc runs itself", () => {
		expect(judged("bash esc.sh")?.grave).toEqual([DELETE]);
	});

	it("looks for a file once in a folder however the folder is spelled", () => {
		const fetched: string[] = [];
		const reads = (path: string) => {
			fetched.push(path);
			return read(path);
		};
		const back = "cd .; cd ./.; cd ops; cd ..; bash kc.sh delete ns x";

		expect(judgeWithScripts(back, PROD, reads)?.grave).toHaveLength(1);
		expect(fetched).toEqual(["kc.sh", "../kc.sh", "ops/kc.sh"]);
	});

	it("is asked about for a program under the home folder, in the script's call too", () => {
		const call = "~/google-cloud-sdk/bin/gcloud projects delete acme-prod";

		expect(judged(`bash run.sh ${call}`)?.grave).toContain(`exec ${call}`);
	});

	it("is asked about each change in a file handed on words that weren't filled in", () => {
		const found = judged(`bash bigrun.sh ${"w".repeat(1100)} delete ns x`);

		expect(found?.grave).toEqual(["exec kubectl --context acme-prod $@"]);
		expect(found?.unread).toEqual(["bigrun.sh"]);
		expect(
			judged(`bash bigrun.sh; bash bigrun.sh ${"w".repeat(1100)} delete ns x`)
				?.grave,
			"read first with no words",
		).toEqual(["exec kubectl --context acme-prod $@"]);
		expect(
			judged(`bash bigmid.sh ${"w".repeat(1100)} delete ns x`)?.grave,
			"two files on",
		).toEqual(["exec kubectl --context acme-prod $@"]);
		expect(
			judged(`bash bigsecond.sh ${"w".repeat(1100)} get`)?.writes,
			"the file it names is read as it stands alone",
		).toEqual(["kubectl --context acme-prod $2 ns $1"]);
	});

	it("leaves a file it was handed and read with as read, where a later run of it isn't filled in", () => {
		const found = judged(
			`bash bigwrap.sh ./prep.sh; bash bigwrap.sh true ${"w".repeat(1100)}`,
		);

		expect(found?.writes).toEqual([
			"kubectl --context acme-prod apply -f app.yaml",
		]);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual(["bigwrap.sh"]);
	});

	it("is asked about each change in a file it names, read with no words, where a later run is past the readings", () => {
		const reads = Array.from(
			{ length: 1023 },
			(_, at) => `bash /srv/tools/kc.sh get a${at}`,
		);
		const found = judged(`bash hands.sh; ${reads.join("; ")}; bash hands.sh x`);

		expect(found?.grave).toEqual([
			"kubectl --context acme-prod apply -f app.yaml",
		]);
		expect(found?.unread).toEqual(["hands.sh"]);
	});

	it("is asked about each change it makes as it stands where it nests too deep to fill", () => {
		expect(judged("bash deep.sh get ns")?.grave).toEqual([
			"kubectl --context acme-prod $@",
		]);
	});

	it("misses a call between two apostrophes where a quote elsewhere is one a shell reads", () => {
		const command = `X=\${X:-"}"}; bash <<EOF\n: \${A:?A isn't set}\n${DELETE}\n: \${B:?B isn't set}\nEOF`;

		expect(judged(command)).toBeNull();
	});

	it("counts a call the two readings of a command word differently once for each", () => {
		const line =
			"kubectl --context acme-prod -n ${NS:?NS isn't set} delete deployment";
		const command = `bash <<EOF\n${line} a\n${line} b\nEOF`;

		expect(judged(command)?.grave).toHaveLength(3);
	});

	it("reads no shift, so words moved by one are missed", () => {
		expect(judged("bash shift.sh x delete ns y")?.grave).toEqual([]);
	});

	it("is read as it stands where its words would make it too long, and asked about each change it then makes", () => {
		const short = judged(`bash big.sh get ${"w".repeat(900)}`);
		const long = judged(`bash big.sh get ${"w".repeat(1100)}`);

		expect(short?.grave).toEqual([DELETE]);
		expect(short?.unread).toEqual([]);
		expect(long?.grave).toEqual([DELETE, "kubectl --context acme-prod $@"]);
		expect(long?.unread).toEqual(["big.sh"]);
	});
});

describe("a script that runs a cloud program another way", () => {
	it("is asked about for what its trap runs", () => {
		expect(judged("bash trap.sh")?.grave).toEqual([DELETE]);
	});

	// A stated limit: only a cloud program's call is followed.
	it("follows no variable that holds less than a program, so asks nothing", () => {
		const found = judged("bash verb.sh");

		expect(found?.writes).toEqual(["kubectl --context acme-prod $VERB ns x"]);
		expect(found?.grave).toEqual([]);
	});

	it("is asked about for a call by a variable that holds the program past another", () => {
		expect(judged("bash sudo.sh")?.grave).toEqual([
			"sudo kubectl --context acme-prod delete ns x",
		]);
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

// The round after: a folder was kept as it was spelled, so one folder
// spelled eight ways spent the eight a command may stand in.
describe("a folder a command changes to", () => {
	it.each([
		["with a slash after it", "cd ops/", ["ops", ""]],
		["as a dot", "cd .", [""]],
		["as dots from where it began", "cd ./.", [""]],
		["as dots from another", "cd ops; cd ./.", ["ops", ""]],
		["and back out of", "cd ops; cd ..", ["", "..", "ops"]],
		["by steps that undo each other", "cd ops/../etc", ["etc", ""]],
		["from the root", "cd /srv/./x/", ["/srv/x", ""]],
		["under the home folder", "cd ~/a/../b", ["~/b", ""]],
		// `~` is no folder's name, so nothing steps out of it.
		["above the home folder", "cd ~/..", ["~/..", ""]],
		["above another's home folder", "cd ~ops/../x", ["~ops/../x", ""]],
	])("is kept with its steps taken, %s", (_how, changes, folders) => {
		expect(
			scriptsRun(`${changes}; bash kc.sh`).map((run) => run.folder),
		).toEqual(folders);
	});

	// The fifteenth round: a path is placed by its own steps, so that
	// a long folder isn't read again for each; it is found as before.
	it.each([
		["under the root", "cd /; bash x.sh", "/x.sh"],
		["past a dot", "cd ops; bash a/./x.sh", "ops/a/x.sh"],
		["past two slashes", "cd ops; bash a//x.sh", "ops/a/x.sh"],
		[
			"above a folder above the start",
			"cd ../..; bash ../x.sh",
			"../../../x.sh",
		],
		["above a folder above home", "cd ~/../a; bash ../x.sh", "~/../x.sh"],
		["two above home", "cd ~/../..; bash x.sh", "~/../../x.sh"],
		["beside home, named as a home is", "cd ~; bash ../~x.sh", "~/../~x.sh"],
		["under home by its names", "cd ~//a/./b/; bash x.sh", "~/a/b/x.sh"],
		["in a folder named as home is", "cd ./~; bash x.sh", "./~/x.sh"],
		["back out of one named so", "cd ./~; cd ..; bash x.sh", "x.sh"],
	])("is where a path is found by its own steps, %s", (_how, command, path) => {
		expect(scriptsRun(command)[0]?.path).toBe(path);
	});

	it("is where a path with steps of its own is found", () => {
		expect(
			scriptsRun("cd ops; bash ../kc.sh; bash ./x/../kc.sh").map(
				(run) => run.path,
			),
		).toEqual(["kc.sh", "../kc.sh", "ops/kc.sh", "./x/../kc.sh"]);
		expect(scriptsRun("cd ~; bash ../x.sh").map((run) => run.path)).toEqual([
			"~/../x.sh",
			"../x.sh",
		]);
	});

	// The round after that: a path from the root was kept for the
	// first folder alone, and the scripts it names looked for there.
	it.each([
		"/srv/there.sh",
		"~/there.sh",
		"$HOME/there.sh",
		"${HOME}/there.sh",
	])("keeps a path that it doesn't change once for each: `%s`", (path) => {
		expect(scriptsRun(`cd ops && bash ${path}`)).toMatchObject([
			{ path, folder: "ops" },
			{ path, folder: "" },
		]);
	});

	it("is left behind where a command is read a second time", () => {
		const command =
			"bash <<EOF\ncd ops\n: ${A:?isn't set}\nbash there.sh\n: ${B:?isn't set}\nEOF";

		expect(scriptsRun(command).map((run) => run.path)).toEqual([
			"ops/there.sh",
			"there.sh",
		]);
	});

	it("reads a file that names no script once for its words, whatever folders the command may stand in", () => {
		const runs = Array.from(
			{ length: 1024 },
			(_, at) => `bash /srv/tools/kc.sh get a${at}`,
		);

		const found = judged(`cd a; cd b; cd c; ${runs.join("; ")}`);

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.unread).toEqual([]);
	});
});

describe("how far the files of one command are read", () => {
	it("reads a program's file once, whatever words and folders it is run with", () => {
		const runs = Array.from(
			{ length: 129 },
			(_, at) => `python3 /srv/tools/hello.py day${at}`,
		);
		const reads = "bash /srv/tools/kc.sh get pods";

		const found = judged(
			`cd a; cd b; cd c; ${reads}; ${runs.join("; ")}; ${reads} -A`,
		);

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.unread).toEqual([]);
	});

	it.each([
		["handed to a program", "python3 /srv/tools/hello.py"],
		["a program's by its first line", "/srv/tools/tool"],
	])("reads a file %s once, whatever words it is run with", (_, program) => {
		const runs = Array.from({ length: 1025 }, (_, at) => `${program} day${at}`);
		const reads = "bash /srv/tools/kc.sh get pods";

		const found = judged(`${reads}; ${runs.join("; ")}; ${reads} -A`);

		expect(found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(found?.unread).toEqual([]);
	});

	it.each([
		["a file that runs itself", "./again.sh web"],
		["two files that run each other", "./roll.sh web"],
		["three files that run each other round", "./tri1.sh web"],
	])("leaves %s at the deepest file, with nothing unread", (_, command) => {
		const found = judged(command);

		expect(found?.writes).toHaveLength(1);
		expect(found?.grave).toEqual([]);
		expect(found?.unread).toEqual([]);
	});

	it("reads a file that runs itself four deep", () => {
		expect(judged("./count.sh a")?.grave).toEqual([
			"kubectl --context acme-prod delete ns x",
		]);
	});

	it("asks about a file first reached at the deepest that runs itself", () => {
		const found = judged("bash p1.sh");

		expect(found?.grave).toEqual([
			"exec kubectl --context acme-prod delete ns x",
		]);
		expect(found?.unread).toEqual([]);
	});

	it("takes as many runs as a file names, one at a time", () => {
		const lines = Array.from({ length: 150_000 }, (_, at) => `./s ${at}`);
		const reads = (path: string) =>
			path === "many.sh" ? `${lines.join("\n")}\n` : read(path);

		expect(() => judgeWithScripts("bash many.sh", PROD, reads)).not.toThrow();
	});
});
