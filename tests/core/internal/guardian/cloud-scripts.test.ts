import { describe, expect, it } from "vitest";
import {
	judgeWithScripts,
	scriptsRun,
} from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { CloudJudgement } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE =
	"gcloud compute instances delete cp-1 --project acme-prod --quiet";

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
	"list.sh": "gcloud compute instances list --project acme-prod\n",
	"staging.sh": "gcloud compute instances delete cp-1 --project acme-staging\n",
	"outer.sh": "echo start\n./deploy.sh now\n",
	"loop.sh": "bash loop.sh\n",
	"tool.py": [
		"#!/usr/bin/env python3",
		"import subprocess",
		"subprocess.run(['gcloud','compute','instances','delete','x','--project','acme-prod'])",
	].join("\n"),
	"read.py":
		"import subprocess\nsubprocess.run(['gcloud','compute','instances','list','--project','acme-prod'])\n",
	"notes.py": "print('acme-prod is never deleted')\n",
	"keys.js":
		"require('child_process').execSync('gcloud iam service-accounts keys create k.json --iam-account a@acme-prod.iam.gserviceaccount.com')\n",
	"sweep.rb":
		"system('gsutil', '-m', 'rm', '-r', 'gs://acme-prod_backups/old')\n",
	run: "#!/usr/bin/env node\nrequire('child_process').execSync('kubectl delete ns x')\n",
	plain: `${DELETE}\n`,
};

const read = (path: string) => FILES[path.replace(/^\.\//, "")];

/** What the gate asks about in `command`, its scripts read. */
function grave(command: string, judgement = PROD): readonly string[] {
	return judgeWithScripts(command, judgement, read)?.grave ?? [];
}

describe("the script file a command runs", () => {
	it.each([
		["bash deploy.sh now", "shell", "deploy.sh"],
		["bash -eu -o pipefail deploy.sh", "shell", "deploy.sh"],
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
		["ruby sweep.rb", "program", "sweep.rb"],
		["echo hi && bash deploy.sh; ls", "shell", "deploy.sh"],
		["echo $(bash deploy.sh)", "shell", "deploy.sh"],
	])("is found in `%s`", (command, kind, path) => {
		expect(scriptsRun(command)).toEqual([
			expect.objectContaining({ kind, path }),
		]);
	});

	it.each([
		["bash -c 'echo hi' deploy.sh", "a shell given its script in words"],
		["bash -lc 'echo hi'", "the same, its flags run together"],
		["bash -s deploy.sh", "a shell reading its input"],
		["python3 -m tool.py", "a module, not a file"],
		["python3 -c 'print(1)' tool.py", "python given its script in words"],
		["node -e 'run()' keys.js", "node given its script in words"],
		["node -", "node reading its input"],
		["cat deploy.sh", "a file read, not run"],
		["vim ./deploy.sh", "a file opened, not run"],
		["echo bash deploy.sh", "a shell named as a word"],
		["deploy.sh", "a bare name, looked up where this can't follow"],
		["git commit -m 'bash deploy.sh'", "a quoted word"],
		["bash", "a shell alone"],
		["30 ./deploy.sh", "a number that follows no wrapper"],
		["sudo -u ./deploy.sh", "a wrapper's flag that holds the file as its word"],
	])("isn't found in `%s`: %s", (command) => {
		expect(scriptsRun(command)).toEqual([]);
	});

	it("is found once however often the command runs it", () => {
		expect(scriptsRun("bash deploy.sh; bash deploy.sh")).toHaveLength(1);
	});
});

describe("a command that runs a shell script", () => {
	it.each([
		"bash deploy.sh now",
		"sh ./deploy.sh",
		"source deploy.sh",
		"./deploy.sh",
		"sudo -E env TZ=UTC timeout 30 ./deploy.sh",
		"echo hi && bash deploy.sh; ls",
		"./plain",
	])("is asked about for the delete in the file: `%s`", (command) => {
		expect(grave(command)).toEqual([DELETE]);
	});

	it("is asked about for a delete in a script its script runs", () => {
		expect(grave("bash outer.sh")).toEqual([DELETE]);
	});

	it("names the files it read, in the order read", () => {
		expect(judgeWithScripts("bash outer.sh", PROD, read)?.scripts).toEqual([
			"outer.sh",
			"./deploy.sh",
		]);
	});

	it("keeps the command as it was given, not the files' text", () => {
		expect(judgeWithScripts("bash deploy.sh", PROD, read)?.command).toBe(
			"bash deploy.sh",
		);
	});

	it("holds a project the command names for a bare call in the file", () => {
		expect(grave("bash bare.sh cp-1")).toEqual([]);
		expect(grave("PROJECT=acme-prod bash bare.sh cp-1")).toEqual([
			"gcloud compute instances delete $1",
		]);
	});

	it("is judged by where gcloud points for a bare call in the file", () => {
		const found = judgeWithScripts(
			"bash bare.sh cp-1",
			{ ...PROD, ambient: { gcloudProject: "acme-prod" } },
			read,
		);

		expect(found?.pointed).toEqual(["acme-prod"]);
		expect(found?.grave).toEqual(["gcloud compute instances delete $1"]);
	});

	it.each([
		["bash list.sh", "the file only reads"],
		["bash staging.sh", "the file deletes outside production"],
		["cat deploy.sh", "the file is read, not run"],
		["bash missing.sh", "the file can't be fetched"],
		["bash -c 'echo hi' deploy.sh", "the file is a word to another script"],
	])("finds nothing in `%s`, where %s", (command) => {
		expect(judgeWithScripts(command, PROD, read)).toBeNull();
	});

	it("still finds what the command's own words do", () => {
		expect(grave(`bash list.sh && ${DELETE}`)).toEqual([DELETE]);
	});

	it("reads a script that runs itself once", () => {
		const fetched: string[] = [];
		const found = judgeWithScripts("bash loop.sh", PROD, (path) => {
			fetched.push(path);
			return read(path);
		});

		expect(found).toBeNull();
		expect(fetched).toEqual(["loop.sh"]);
	});

	it("reads no more than sixteen files for one command", () => {
		const fetched: string[] = [];
		const twenty = Array.from({ length: 20 }, (_, at) => `bash s${at}.sh`);
		judgeWithScripts(twenty.join("; "), PROD, (path) => {
			fetched.push(path);
			return "echo hi\n";
		});

		expect(fetched).toHaveLength(16);
	});

	it("follows scripts no deeper than four", () => {
		const fetched: string[] = [];
		const chain = (path: string) => {
			fetched.push(path);
			return `bash s${Number(/\d+/.exec(path)?.[0]) + 1}.sh\n`;
		};
		judgeWithScripts("bash s1.sh", PROD, chain);

		expect(fetched).toEqual(["s1.sh", "s2.sh", "s3.sh", "s4.sh"]);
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

describe("a command that runs another program's script", () => {
	it.each([
		["python3 tool.py", "python3 tool.py (names gcloud"],
		["./tool.py", "./tool.py (names gcloud"],
		["node keys.js", "node keys.js (names gcloud"],
		["ruby sweep.rb", "ruby sweep.rb (names gsutil"],
	])(
		"is asked about where the file names a cloud program, production and a grave word: `%s`",
		(command, said) => {
			expect(grave(command)).toEqual([expect.stringContaining(said)]);
		},
	);

	it("is recorded, not asked about, where the file holds no grave word", () => {
		const found = judgeWithScripts("python3 read.py", PROD, read);

		expect(found?.grave).toEqual([]);
		expect(found?.writes).toEqual([
			"python3 read.py (names gcloud; a program's script, whose calls can't be read)",
		]);
	});

	it("finds nothing where the file names production and no cloud program", () => {
		expect(judgeWithScripts("python3 notes.py", PROD, read)).toBeNull();
	});

	it("finds nothing where the file names a cloud program and no production", () => {
		expect(judgeWithScripts("./run", PROD, read)).toBeNull();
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

	it("isn't pointed by gcloud's project for a file that names only kubectl", () => {
		expect(
			judgeWithScripts(
				"./run",
				{ ...PROD, ambient: { gcloudProject: "acme-prod" } },
				read,
			),
		).toBeNull();
	});

	it("holds a project the command names for the file", () => {
		expect(grave("PROJECT=acme-prod ./run")).toHaveLength(1);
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
