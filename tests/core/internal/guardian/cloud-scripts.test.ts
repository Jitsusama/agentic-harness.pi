import { describe, expect, it } from "vitest";
import { scriptsRun } from "../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE =
	"gcloud compute instances delete cp-1 --project acme-prod --quiet";

// What bare.sh runs handed `cp-1` as its first word, and as it stands.
const BARE = [
	"gcloud compute instances delete cp-1",
	"gcloud compute instances delete $1",
];

/** What a program's script is said as, by what ran it and what it names. */
const said = (by: string, names: string, path: string) =>
	`script by ${by} naming ${names} in ${path} (a program's script, whose calls can't be read)`;
const ASKED = said("bash", "gcloud", "deploy.sh");

/** Script files by the path a command names them with. */
const FILES: Record<string, string> = {
	"deploy.sh": [
		"#!/usr/bin/env bash",
		"set -euo pipefail",
		"# tidy up",
		"cleanup() {",
		`  ${DELETE}`,
		"}",
		'if [ -n "$1" ]; then cleanup; fi',
	].join("\n"),
	"bare.sh": 'gcloud compute instances delete "$1"\n',
	"names.sh": "export CLOUDSDK_CORE_PROJECT=acme-prod\n",
	"list.sh": "gcloud compute instances list --project acme-prod\n",
	"staging.sh": "gcloud compute instances delete cp-1 --project acme-staging\n",
	"outer.sh": "echo start\n./deploy.sh now\n",
	"loop.sh": "bash loop.sh\n",
	"heredoc.sh": "cat <<EOF\nnever closed\n",
	"quote.sh": "echo 'never closed\n",
	"mover.sh": "cd ops\n./there.sh\n",
	"ops/there.sh": `${DELETE}\n`,
	"ops/inner.sh": "./there.sh\n",
	"tool.py": [
		"#!/usr/bin/env python3",
		"import subprocess",
		"subprocess.run(['gcloud','compute','instances','delete','x','--project','acme-prod'])",
	].join("\n"),
	"lines.py": [
		"import subprocess",
		"subprocess.run([",
		"    'gcloud', 'compute',",
		"    'instances', 'delete', 'x',",
		"    '--project', 'acme-prod',",
		"])",
	].join("\n"),
	"apart.py": [
		"verb = 'delete'",
		"call = ['gcloud', 'compute', 'instances']",
		"call.append(verb)",
		"call += ['x', '--project', 'acme-prod']",
	].join("\n"),
	"bare.py":
		"import subprocess\nsubprocess.run(['gcloud','compute','instances','delete','x'])\n",
	"read.py":
		"import subprocess\nsubprocess.run(['gcloud','compute','instances','list','--project','acme-prod'])\n",
	"change.py":
		"import subprocess\nsubprocess.run(['gcloud','run','deploy','web','--project','acme-prod'])\n",
	"notes.py": "print('acme-prod is never deleted')\n",
	"keys.js":
		"require('child_process').execSync('gcloud iam service-accounts keys create k.json --iam-account a@acme-prod.iam.gserviceaccount.com')\n",
	"tidy.js": [
		"const seen = { old: 1 };",
		"delete seen.old;",
		"require('child_process').execSync('gcloud compute instances list --project acme-prod');",
	].join("\n"),
	"sweep.rb":
		"system('gsutil', '-m', 'rm', '-r', 'gs://acme-prod_backups/old')\n",
	run: "#!/usr/bin/env node\nrequire('child_process').execSync('kubectl delete ns x')\n",
	"run-flags":
		"#!/usr/bin/env -S node --no-warnings\nrequire('child_process').execSync('kubectl delete ns x')\n",
	"run-set": `#!/usr/bin/env -S TZ=UTC bash -eu\n${DELETE}\n`,
	plain: `${DELETE}\n`,
	"nix-run": `#!/usr/bin/env nix-shell\n#!nix-shell -i bash -p google-cloud-sdk\n${DELETE}\n`,
	"nix-py":
		"#!/usr/bin/env nix-shell\n#!nix-shell -p python3 -i python3\nrun(['gcloud','compute','instances','delete','x','--project','acme-prod'])\n",
	"staging.py":
		"run(['gcloud','compute','instances','delete','x','--project','acme-staging'])\n",
	"mixed.py":
		"run(['gcloud','compute','instances','delete','x','--project','acme-staging'])\nrun(['gcloud','compute','instances','delete','y'])\n",
	"staging.js":
		"execSync('kubectl --context staging delete ns x')\nexecSync('helm --kube-context=staging uninstall web')\n",
	"swapped.js": "execSync('kubectl --kube-context staging delete ns x')\n",
	"buckets.py":
		"run(['gsutil','-p','acme-staging','ls'])\nrun(['bq','--project_id=acme-staging','ls'])\n",
};

/** A program's script that names gcloud `times` times, each a read. */
const reads = (times: number) =>
	"run(['gcloud','projects','list','--project','acme-prod'])\n".repeat(times);

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

/** What the gate asks about in `command`, its scripts read. */
function grave(command: string, judgement = PROD): readonly string[] {
	return judgeWithScripts(command, judgement, read)?.grave ?? [];
}

/** The paths `command` has fetched, where every one holds `text`. */
function fetchedBy(
	command: string,
	text: (path: string) => string | undefined,
) {
	const fetched: string[] = [];
	const found = judgeWithScripts(command, PROD, (path) => {
		fetched.push(path);
		return text(path);
	});
	return { fetched, found };
}

describe("the script file a command runs", () => {
	it.each([
		["bash deploy.sh now", "shell", "deploy.sh"],
		["bash -eu -o pipefail deploy.sh", "shell", "deploy.sh"],
		["bash -euo pipefail deploy.sh", "shell", "deploy.sh"],
		["bash +o posix deploy.sh", "shell", "deploy.sh"],
		["bash -eou pipefail deploy.sh", "shell", "deploy.sh"],
		["bash -oeu pipefail deploy.sh", "shell", "deploy.sh"],
		["bash -oo errexit pipefail deploy.sh", "shell", "deploy.sh"],
		["ash deploy.sh", "shell", "deploy.sh"],
		["mksh deploy.sh", "shell", "deploy.sh"],
		["bash --rcfile rc deploy.sh", "shell", "deploy.sh"],
		["sh -- deploy.sh", "shell", "deploy.sh"],
		["source deploy.sh", "shell", "deploy.sh"],
		[". ./deploy.sh", "shell", "./deploy.sh"],
		["./deploy.sh", "named", "./deploy.sh"],
		["ops/deploy.sh --now", "named", "ops/deploy.sh"],
		["FORCE=1 ./deploy.sh", "named", "./deploy.sh"],
		["sudo -E env TZ=UTC timeout 30 ./deploy.sh", "named", "./deploy.sh"],
		["sudo -u deploy ./deploy.sh", "named", "./deploy.sh"],
		["sudo -i ./deploy.sh", "named", "./deploy.sh"],
		["doas -u deploy ./deploy.sh", "named", "./deploy.sh"],
		["env -u HOME ./deploy.sh", "named", "./deploy.sh"],
		["timeout -s KILL 5m ./deploy.sh", "named", "./deploy.sh"],
		["stdbuf -o L ./deploy.sh", "named", "./deploy.sh"],
		["bash -- -odd.sh", "shell", "-odd.sh"],
		["nohup bash deploy.sh &", "shell", "deploy.sh"],
		["python3 tool.py", "program", "tool.py"],
		["python3 -W ignore tool.py", "program", "tool.py"],
		["node --require ./hook.js keys.js", "program", "keys.js"],
		["node --disable-warning=X keys.js", "program", "keys.js"],
		["deno run --allow-all keys.js", "program", "keys.js"],
		["bun run keys.js", "program", "keys.js"],
		["bun keys.js", "program", "keys.js"],
		["tsx watch keys.js", "program", "keys.js"],
		["ruby sweep.rb", "program", "sweep.rb"],
		["ruby -I lib sweep.rb", "program", "sweep.rb"],
		["ruby -C lib sweep.rb", "program", "sweep.rb"],
		["node --env-file .env keys.js", "program", "keys.js"],
		["deno run --config deno.json keys.js", "program", "keys.js"],
		["bun --cwd app keys.js", "program", "keys.js"],
		["node --env-file-if-exists .env keys.js", "program", "keys.js"],
		["deno run --import-map map.json keys.js", "program", "keys.js"],
		["tsx --tsconfig tsconfig.json keys.js", "program", "keys.js"],
		["function go { ./deploy.sh; }", "named", "./deploy.sh"],
		["function go() { bash deploy.sh; }", "shell", "deploy.sh"],
		["go() { ./deploy.sh; }", "named", "./deploy.sh"],
		["perl -I lib sweep.pl", "program", "sweep.pl"],
		["echo hi && bash deploy.sh; ls", "shell", "deploy.sh"],
		["echo $(bash deploy.sh)", "shell", "deploy.sh"],
		["if bash deploy.sh; then echo ok; fi", "shell", "deploy.sh"],
		["if true; then bash deploy.sh; fi", "shell", "deploy.sh"],
		["if false; then :; elif ./deploy.sh; then :; fi", "named", "./deploy.sh"],
		["if false; then :; else ./deploy.sh; fi", "named", "./deploy.sh"],
		["while ! ./deploy.sh; do sleep 1; done", "named", "./deploy.sh"],
		["until ./deploy.sh; do sleep 1; done", "named", "./deploy.sh"],
		["for one in a b; do bash deploy.sh; done", "shell", "deploy.sh"],
		["{ ./deploy.sh; }", "named", "./deploy.sh"],
		["! sudo ./deploy.sh", "named", "./deploy.sh"],
	])("is found in `%s`", (command, kind, path) => {
		expect(scriptsRun(command)).toEqual([
			expect.objectContaining({ kind, path }),
		]);
	});

	it.each([
		["bash -c 'echo hi' deploy.sh", "a shell given its script in words"],
		["bash -lc 'echo hi'", "the same, its flags run together"],
		["bash -s deploy.sh", "a shell reading its input"],
		["bash -n deploy.sh", "a shell that checks the file and runs nothing"],
		["python3 -m tool.py", "a module, not a file"],
		["python3 -c 'print(1)' tool.py", "python given its script in words"],
		["node -e 'run()' keys.js", "node given its script in words"],
		["node --check keys.js", "node that checks the file and runs nothing"],
		["node -", "node reading its input"],
		["deno run", "a program told to run and given no file"],
		["cat deploy.sh", "a file read, not run"],
		["vim ./deploy.sh", "a file opened, not run"],
		["echo bash deploy.sh", "a shell named as a word"],
		["echo then bash deploy.sh", "a keyword that isn't the first word"],
		["deploy.sh", "a bare name, looked up where this can't follow"],
		["git commit -m 'bash deploy.sh'", "a quoted word"],
		["bash", "a shell alone"],
		["30 ./deploy.sh", "a number that follows no wrapper"],
		["sudo -u ./deploy.sh", "a wrapper's flag that holds the file as its word"],
		["bash -euo deploy.sh", "a shell's option name, where no file follows it"],
		["bash -eox deploy.sh", "the same, its `o` not the last flag"],
		["bash -oo errexit deploy.sh", "the second of two option names"],
		["function deploy.sh", "a function's name, which runs nothing"],
	])("isn't found in `%s`: %s", (command) => {
		expect(scriptsRun(command)).toEqual([]);
	});

	it("is found once however often the command runs it", () => {
		expect(scriptsRun("bash deploy.sh; bash deploy.sh")).toHaveLength(1);
	});

	it.each([
		["cd ops && bash there.sh", ["ops/there.sh", "there.sh"]],
		["cd ops; ./there.sh", ["ops/there.sh", "./there.sh"]],
		["pushd ops/ && bash ./there.sh", ["ops/there.sh", "./there.sh"]],
		[
			"cd ops && cd deep && bash x.sh",
			["ops/deep/x.sh", "deep/x.sh", "ops/x.sh", "x.sh"],
		],
		["cd /srv/ops && bash there.sh", ["/srv/ops/there.sh", "there.sh"]],
		["(cd ops && true); bash there.sh", ["ops/there.sh", "there.sh"]],
		["cd ops && bash $PWD/there.sh", ["ops/there.sh", "$PWD/there.sh"]],
		["cd ops && bash ${PWD}/there.sh", ["ops/there.sh", "${PWD}/there.sh"]],
		["cd ops && bash $PWDX/there.sh", ["ops/$PWDX/there.sh", "$PWDX/there.sh"]],
		[
			"cd ops && bash $HOMEX/there.sh",
			["ops/$HOMEX/there.sh", "$HOMEX/there.sh"],
		],
	])(
		"is looked for under a folder changed to and where the command began: `%s`",
		(command, paths) => {
			expect(scriptsRun(command).map((run) => run.path)).toEqual(paths);
		},
	);

	it.each([
		['cd "$WHERE" && bash there.sh', "a folder held in a variable"],
		["cd $(pwd)/ops && bash there.sh", "a folder from a substitution"],
		["cd - && bash there.sh", "the folder before"],
		["cd && bash there.sh", "the home folder, by no word"],
	])("is looked for only where the command began after `%s`: %s", (command) => {
		expect(scriptsRun(command).map((run) => run.path)).toEqual(["there.sh"]);
	});

	// The round on #2759: a change of folder that can't be read once
	// dropped every folder known, so `cd ops; cd "$X"; cd ops` hid a file.
	it.each([
		[
			"cd ops && popd && bash there.sh",
			"a folder gone back from",
			["ops/there.sh", "there.sh"],
		],
		[
			'cd ops && cd "$X" && bash there.sh',
			"a folder that can't be read",
			["ops/there.sh", "there.sh"],
		],
		[
			"cd ops && cd $X && cd deep && bash there.sh",
			"one that can't be read, then another",
			["ops/deep/there.sh", "deep/there.sh", "ops/there.sh", "there.sh"],
		],
		[
			"cd a; cd b; cd c; bash x.sh",
			"three, any of which may have been undone",
			[
				"a/b/c/x.sh",
				"c/x.sh",
				"b/c/x.sh",
				"a/c/x.sh",
				"a/b/x.sh",
				"b/x.sh",
				"a/x.sh",
				"x.sh",
			],
		],
		[
			"(cd ops && true); cd deep; bash there.sh",
			"one changed to within brackets, then another",
			["ops/deep/there.sh", "deep/there.sh", "ops/there.sh", "there.sh"],
		],
	])(
		"is still looked for under each folder known after `%s`: %s",
		(command, _what, paths) => {
			expect(scriptsRun(command).map((run) => run.path)).toEqual(paths);
		},
	);

	it("is looked for under no more than eight folders, where the command began among them", () => {
		const moves = Array.from({ length: 6 }, (_, at) => `cd d${at}`).join("; ");
		const paths = scriptsRun(`${moves}; bash there.sh`).map((run) => run.path);

		expect(paths).toHaveLength(8);
		expect(paths).toContain("there.sh");
		expect(paths).toContain("d0/d1/d2/d3/d4/d5/there.sh");
		expect(paths).toContain("d5/there.sh");
	});

	it("is looked for where every folder change held, however many there were", () => {
		const moves = Array.from({ length: 12 }, (_, at) => `cd d${at}`).join("; ");
		const paths = scriptsRun(`${moves}; bash there.sh`).map((run) => run.path);

		expect(paths).toHaveLength(8);
		expect(paths[0]).toBe("d0/d1/d2/d3/d4/d5/d6/d7/d8/d9/d10/d11/there.sh");
		expect(paths).toContain("d11/there.sh");
		expect(paths).toContain("there.sh");
	});

	it("says which folder each was looked for under, and the words it was handed", () => {
		expect(scriptsRun("cd ops && bash there.sh now 'and then'")).toEqual([
			{
				path: "ops/there.sh",
				kind: "shell",
				by: "bash",
				args: ["now", "and then"],
				folder: "ops",
			},
			{
				path: "there.sh",
				kind: "shell",
				by: "bash",
				args: ["now", "and then"],
				folder: "",
			},
		]);
	});

	it("is found once for each set of words it is handed", () => {
		expect(
			scriptsRun("./kc.sh get ns; ./kc.sh delete ns x; ./kc.sh get ns"),
		).toEqual([
			{ path: "./kc.sh", kind: "named", args: ["get", "ns"], folder: "" },
			{
				path: "./kc.sh",
				kind: "named",
				args: ["delete", "ns", "x"],
				folder: "",
			},
		]);
	});
});

describe("a command that runs a shell script", () => {
	it.each([
		"bash deploy.sh now",
		"bash -euo pipefail deploy.sh",
		"sh ./deploy.sh",
		"source deploy.sh",
		"./deploy.sh",
		"sudo -E env TZ=UTC timeout 30 ./deploy.sh",
		"echo hi && bash deploy.sh; ls",
		"if true; then bash deploy.sh; fi",
		"./plain",
		"./run-set",
		"cd ops && bash there.sh",
		"cd ops && bash inner.sh",
		"bash mover.sh",
	])("is asked about for the delete in the file: `%s`", (command) => {
		expect(grave(command)).toEqual([DELETE]);
	});

	it("is asked about for a delete in a script its script runs", () => {
		expect(grave("bash outer.sh")).toEqual([DELETE]);
	});

	it("names the files it read, the command's own first", () => {
		expect(
			judgeWithScripts("bash outer.sh; bash list.sh", PROD, read)?.scripts,
		).toEqual(["outer.sh", "list.sh", "./deploy.sh"]);
	});

	it("names a file by where it was found, not each place looked", () => {
		expect(
			judgeWithScripts("cd ops && bash inner.sh", PROD, read)?.scripts,
		).toEqual(["ops/inner.sh", "ops/there.sh"]);
	});

	it("keeps the command as it was given, not the files' text", () => {
		expect(judgeWithScripts("bash deploy.sh", PROD, read)?.command).toBe(
			"bash deploy.sh",
		);
	});

	it("holds a project the command names for a bare call in the file", () => {
		expect(grave("bash bare.sh cp-1")).toEqual([]);
		expect(grave("PROJECT=acme-prod bash bare.sh cp-1")).toEqual(BARE);
	});

	it("holds a project one file names for a bare call in another", () => {
		expect(grave("source names.sh && bash bare.sh cp-1")).toEqual(BARE);
	});

	it("holds a project a file names for a bare call in the command", () => {
		expect(
			grave("source names.sh && gcloud compute instances delete x"),
		).toEqual(["gcloud compute instances delete x"]);
	});

	it("is judged by where gcloud points for a bare call in the file", () => {
		const found = judgeWithScripts(
			"bash bare.sh cp-1",
			{ ...PROD, ambient: { gcloudProject: "acme-prod" } },
			read,
		);

		expect(found?.pointed).toEqual(["acme-prod"]);
		expect(found?.grave).toEqual(BARE);
	});

	it.each([
		["bash heredoc.sh; bash deploy.sh", "a heredoc"],
		["bash quote.sh; bash deploy.sh", "a quote"],
		["bash deploy.sh; bash heredoc.sh; bash list.sh", "a heredoc, read after"],
	])(
		"reads each file as a text of its own: `%s`, where one leaves %s open",
		(command) => {
			expect(grave(command)).toEqual([DELETE]);
		},
	);

	it("reads the file where the command itself leaves a heredoc open", () => {
		expect(grave("bash deploy.sh; cat <<EOF\nnever closed")).toEqual([DELETE]);
	});

	it.each([
		["bash list.sh", "the file only reads"],
		["bash staging.sh", "the file deletes outside production"],
		["cat deploy.sh", "the file is read, not run"],
		["bash -n deploy.sh", "the file is checked, not run"],
		["bash missing.sh", "the file can't be fetched"],
		["bash -c 'echo hi' deploy.sh", "the file is a word to another script"],
		["cd elsewhere && bash there.sh", "the file is under neither folder"],
	])("finds nothing in `%s`, where %s", (command) => {
		expect(judgeWithScripts(command, PROD, read)).toBeNull();
	});

	it("still finds what the command's own words do", () => {
		expect(grave(`bash list.sh && ${DELETE}`)).toEqual([DELETE]);
	});

	it("reads a script that runs itself once", () => {
		const { fetched, found } = fetchedBy("bash loop.sh", read);

		expect(found).toBeNull();
		expect(fetched).toEqual(["loop.sh"]);
	});

	it("finds nothing with no production project listed, and fetches nothing", () => {
		const fetched: string[] = [];
		const found = judgeWithScripts("bash deploy.sh", { projects: [] }, (p) => {
			fetched.push(p);
			return read(p);
		});

		expect(found).toBeNull();
		expect(fetched).toEqual([]);
	});
});

describe("the limits on the script files read for one command", () => {
	const many = (count: number, from = 0) =>
		Array.from({ length: count }, (_, at) => `bash s${at + from}.sh`).join(
			"; ",
		);
	const numbered = (path: string) => Number(/\d+/.exec(path)?.[0]);

	it("reads no more than sixteen files", () => {
		const { fetched } = fetchedBy(many(20), () => "echo hi\n");

		expect(fetched).toHaveLength(16);
	});

	it("says which files were named and left unread past sixteen", () => {
		const { found } = fetchedBy(`${DELETE}; ${many(20)}`, () => "echo hi\n");

		expect(found?.scripts).toHaveLength(16);
		expect(found?.unread).toEqual(["s16.sh", "s17.sh", "s18.sh", "s19.sh"]);
	});

	it("keeps no more than eight unread paths to show", () => {
		const { found } = fetchedBy(`${DELETE}; ${many(30)}`, () => "echo hi\n");

		expect(found?.unread).toHaveLength(8);
	});

	it("counts a file that can't be fetched as none of the sixteen", () => {
		const { fetched, found } = fetchedBy(
			`${DELETE}; ${many(30)}; bash deploy.sh`,
			(path) => (numbered(path) < 14 ? undefined : "echo hi\n"),
		);

		expect(fetched).toHaveLength(30);
		expect(found?.scripts).toHaveLength(16);
		expect(found?.unread).toEqual(["deploy.sh"]);
	});

	it("reads a file after any number of the sixteen that can't be fetched", () => {
		const { found } = fetchedBy(`${many(40)}; bash deploy.sh`, read);

		expect(found?.grave).toEqual([DELETE]);
	});

	it("looks for no more than a thousand and twenty-four paths, fetched or not", () => {
		const { fetched, found } = fetchedBy(
			`${DELETE}; ${many(1030)}`,
			() => undefined,
		);

		expect(fetched).toHaveLength(1024);
		expect(found?.unread).toEqual([
			"s1024.sh",
			"s1025.sh",
			"s1026.sh",
			"s1027.sh",
			"s1028.sh",
			"s1029.sh",
		]);
	});

	it("counts a file run again with other words once among the sixteen", () => {
		const runs = Array.from({ length: 20 }, (_, at) => `bash list.sh a${at}`);
		const { fetched, found } = fetchedBy(
			`${DELETE}; ${many(15)}; ${runs.join("; ")}; bash deploy.sh`,
			(path) => (numbered(path) >= 0 ? "echo hi\n" : read(path)),
		);

		expect(fetched, "each file is fetched once").toHaveLength(16);
		expect(found?.scripts).toHaveLength(16);
		expect(found?.unread).toEqual(["deploy.sh"]);
	});

	it("reads a file's first run however many times another was run or looked for", () => {
		const runs = (name: string) =>
			Array.from({ length: 200 }, (_, at) => `bash ${name} a${at}`).join("; ");
		const none = fetchedBy(`${runs("gone.sh")}; bash deploy.sh`, read);
		const found = fetchedBy(`${runs("list.sh")}; bash deploy.sh`, read);

		expect(found.found?.grave).toEqual([DELETE]);
		expect(none.found?.grave).toEqual([DELETE]);
		expect(none.fetched).toEqual(["gone.sh", "deploy.sh"]);
	});

	it("reads a file run with other words a thousand and twenty-four times, and asks about each change it makes as it stands past that", () => {
		const wrapper = 'kubectl --context acme-prod "$@"\n';
		const runs = (count: number) =>
			Array.from({ length: count }, (_, at) => `bash kc.sh get a${at}`).join(
				"; ",
			);
		const within = fetchedBy(runs(1024), () => wrapper);
		const past = fetchedBy(runs(1025), () => wrapper);

		expect(within.found?.writes).toEqual(["kubectl --context acme-prod $@"]);
		expect(within.found?.grave).toEqual([]);
		expect(within.found?.unread).toEqual([]);
		expect(past.fetched).toEqual(["kc.sh"]);
		expect(past.found?.grave).toEqual(["kubectl --context acme-prod $@"]);
		expect(past.found?.unread).toEqual(["kc.sh"]);
	});

	it("follows scripts no deeper than four, and says which it left", () => {
		const { fetched, found } = fetchedBy(
			`${DELETE}; bash s1.sh`,
			(path) => `bash s${numbered(path) + 1}.sh\n`,
		);

		expect(fetched).toEqual(["s1.sh", "s2.sh", "s3.sh", "s4.sh"]);
		expect(found?.unread).toEqual(["s5.sh"]);
	});

	it("reads the command's own files before the files those run", () => {
		const { fetched } = fetchedBy(many(15, 100), (path) =>
			numbered(path) >= 100 ? `bash s${numbered(path) - 100}.sh\n` : "true\n",
		);

		expect(
			fetched.slice(0, 15).every((path) => numbered(path) >= 100),
			"the first fifteen fetched are the command's own",
		).toBe(true);
		expect(fetched).toHaveLength(16);
	});

	it("leaves nothing unread where every file is read", () => {
		expect(judgeWithScripts("bash outer.sh", PROD, read)?.unread).toEqual([]);
		expect(
			judgeWithScripts("PROJECT=acme-prod python3 tool.py", PROD, read)?.unread,
		).toEqual([]);
	});

	it.each([
		[40, "before its scripts are looked for", [ASKED]],
		[250, "before it is judged", [DELETE, ASKED]], // from a sum of its own
	])(
		"asks about a shell script too long to read as a program's: %i characters, spent %s",
		(reading, _, grave) => {
			const found = judgeWithScripts("bash deploy.sh", PROD, read, reading);

			expect(found?.grave).toEqual(grave);
		},
	);

	it.each([
		[40, "before its scripts are looked for"],
		[250, "before it is judged"],
	])(
		"says a shell script too long to read is unread: %i characters, spent %s",
		(reading) => {
			const found = judgeWithScripts("bash deploy.sh", PROD, read, reading);

			expect(found?.unread).toEqual(["deploy.sh"]);
		},
	);

	it("reads a shell script as a shell's within the reading it is given", () => {
		expect(judgeWithScripts("bash deploy.sh", PROD, read, 1000)?.grave).toEqual(
			[DELETE],
		);
	});
});

describe("a command that runs another program's script", () => {
	it.each([
		["python3 tool.py", said("python3", "gcloud", "tool.py")],
		["./tool.py", said("path", "gcloud", "./tool.py")],
		["python3 lines.py", said("python3", "gcloud", "lines.py")],
		["node keys.js", said("node", "gcloud", "keys.js")],
		["bun run keys.js", said("bun", "gcloud", "keys.js")],
		["ruby sweep.rb", said("ruby", "gsutil", "sweep.rb")],
		["./run-flags", said("path", "kubectl", "./run-flags")],
	])(
		"is asked about where the file writes a grave call on production: `%s`",
		(command, change) => {
			expect(grave(`PROJECT=acme-prod ${command}`)).toEqual([change]);
		},
	);

	it("is recorded, not asked about, where the calls it writes only read", () => {
		const found = judgeWithScripts("python3 read.py", PROD, read);

		expect(found?.grave).toEqual([]);
		expect(found?.writes).toEqual([said("python3", "gcloud", "read.py")]);
	});

	it("is recorded, not asked about, where the call it writes changes and isn't grave", () => {
		const found = judgeWithScripts("python3 change.py", PROD, read);

		expect(found?.grave).toEqual([]);
		expect(found?.writes).toEqual([said("python3", "gcloud", "change.py")]);
	});

	it("is recorded, not asked about, for a word of its language that deletes", () => {
		const found = judgeWithScripts("node tidy.js", PROD, read);

		expect(found?.grave).toEqual([]);
		expect(found?.writes).toEqual([said("node", "gcloud", "tidy.js")]);
	});

	it("is recorded, not asked about, where it keeps the grave word apart", () => {
		const found = judgeWithScripts("python3 apart.py", PROD, read);

		expect(found?.grave).toEqual([]);
		expect(found?.writes).toHaveLength(1);
	});

	it("finds nothing where the file names production and no cloud program", () => {
		expect(judgeWithScripts("python3 notes.py", PROD, read)).toBeNull();
	});

	it("finds nothing where the file names a cloud program and no production", () => {
		expect(judgeWithScripts("./run", PROD, read)).toBeNull();
		expect(judgeWithScripts("python3 bare.py", PROD, read)).toBeNull();
	});

	it("is judged by where kubectl points, for a file that names it", () => {
		const found = judgeWithScripts(
			"./run",
			{ ...PROD, ambient: { kubeContext: "gke_acme-prod_us-east1_main" } },
			read,
		);

		expect(found?.pointed).toEqual(["acme-prod"]);
		expect(found?.grave).toHaveLength(1);
	});

	it("is judged by where gcloud points, for a file that names it", () => {
		const found = judgeWithScripts(
			"python3 bare.py",
			{ ...PROD, ambient: { gcloudProject: "acme-prod" } },
			read,
		);

		expect(found?.pointed).toEqual(["acme-prod"]);
		expect(found?.grave).toHaveLength(1);
	});

	it.each([
		["gcloud's, for kubectl", "./run", { gcloudProject: "acme-prod" }],
		[
			"kubectl's, for gcloud",
			"python3 bare.py",
			{ kubeContext: "gke_acme-prod_us-east1_main" },
		],
	])(
		"isn't pointed by another program's setting: %s",
		(_which, command, ambient) => {
			expect(judgeWithScripts(command, { ...PROD, ambient }, read)).toBeNull();
		},
	);

	it("holds a project the command names for the file", () => {
		expect(grave("PROJECT=acme-prod ./run")).toHaveLength(1);
	});

	it("holds a project a shell script beside it names for the file", () => {
		expect(grave("source names.sh && python3 bare.py")).toHaveLength(1);
	});

	it("is asked about where it names cloud programs more often than are read", () => {
		const within = judgeWithScripts("python3 many.py", PROD, () => reads(200));
		const past = judgeWithScripts("python3 many.py", PROD, () => reads(201));

		expect(within?.grave).toEqual([]);
		expect(past?.grave).toEqual([said("python3", "gcloud", "many.py")]);
	});

	it.each([
		["python3 staging.py", { gcloudProject: "acme-prod" }],
		["python3 buckets.py", { gcloudProject: "acme-prod" }],
		["node staging.js", { kubeContext: "gke_acme-prod_us-east1_main" }],
	])(
		"isn't pointed where every call it writes says where it goes: `%s`",
		(command, ambient) => {
			expect(judgeWithScripts(command, { ...PROD, ambient }, read)).toBeNull();
		},
	);

	it.each([
		[
			"python3 mixed.py",
			{ gcloudProject: "acme-prod" },
			"one call doesn't say where it goes",
		],
		[
			"node swapped.js",
			{ kubeContext: "gke_acme-prod_us-east1_main" },
			"the flag is another program's",
		],
	])("is pointed by `%s`, %o, where %s", (command, ambient, _why) => {
		const found = judgeWithScripts(command, { ...PROD, ambient }, read);

		expect(found?.pointed).toEqual(["acme-prod"]);
	});

	it("is pointed where it names a program more often than is read", () => {
		const pointed = (times: number) =>
			judgeWithScripts(
				"python3 many.py",
				{ ...PROD, ambient: { gcloudProject: "acme-prod" } },
				() =>
					"run(['gcloud','projects','list','--project','acme-staging'])\n".repeat(
						times,
					),
			)?.pointed;

		expect(pointed(200)).toBeUndefined();
		expect(pointed(201)).toEqual(["acme-prod"]);
	});

	it("is read as a shell's where nix-shell is told a shell reads it", () => {
		expect(grave("./nix-run")).toEqual([DELETE]);
	});

	it("is read as a program's where nix-shell is told another reads it", () => {
		expect(grave("./nix-py")).toEqual([said("path", "gcloud", "./nix-py")]);
	});

	it("is read as a shell's where its first line names none", () => {
		expect(grave("./plain")).toEqual([DELETE]);
	});

	it("is found beside what a shell script in the same command does", () => {
		const found = judgeWithScripts(
			"bash deploy.sh && python3 read.py",
			PROD,
			read,
		);

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.writes).toHaveLength(2);
	});
});
