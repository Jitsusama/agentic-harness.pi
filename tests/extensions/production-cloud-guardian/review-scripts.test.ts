import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { changeName } from "../../../extensions/production-cloud-guardian/record.ts";
import {
	createProductionCloudGuardian,
	explain,
	refusalLine,
} from "../../../extensions/production-cloud-guardian/review.ts";
import {
	MOST_SCRIPT_BYTES,
	scriptReader,
} from "../../../extensions/production-cloud-guardian/scripts.ts";
import type { ProductionFindings } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { clear } from "../../../lib/internal/guardian/registry.ts";

// A made-up production project, as the person's settings would name one.
const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";

const folder = mkdtempSync(join(tmpdir(), "pi-cloud-scripts-"));
mkdirSync(join(folder, "ops"));
writeFileSync(join(folder, "deploy.sh"), `#!/bin/bash\n${DELETE}\n`);
writeFileSync(join(folder, "ops", "deploy.sh"), `${DELETE}\n`);
writeFileSync(join(folder, "ops", "only-there.sh"), `${DELETE}\n`);
writeFileSync(
	join(folder, "update.sh"),
	"gcloud run deploy web --project acme-prod\n",
);
writeFileSync(join(folder, "list.sh"), "gcloud projects list\n");
writeFileSync(
	join(folder, "huge.sh"),
	`${DELETE}\n${"# padding\n".repeat(MOST_SCRIPT_BYTES / 10)}`,
);
writeFileSync(join(folder, "compiled"), `\u007fELF\u0002\u0001 ${DELETE}\n`);
writeFileSync(join(folder, "odd name.sh"), `${DELETE}\n`);
writeFileSync(
	join(folder, "tool.py"),
	"import subprocess\nsubprocess.run(['gcloud', 'run', 'deploy', 'web', '--project', 'acme-prod'])\n",
);
for (let at = 0; at < 17; at += 1)
	writeFileSync(join(folder, `s${at}.sh`), "true\n");
const SEVENTEEN = Array.from({ length: 17 }, (_, at) => `bash s${at}.sh`);

const recorded: ProductionFindings[] = [];
const guardian = createProductionCloudGuardian(
	() => ({ projects: [{ id: "acme-prod", number: "111122223333" }] }),
	(findings) => recorded.push(findings),
);

type Ctx = Parameters<typeof guardian.review>[1];
const here = { hasUI: false, cwd: folder } as unknown as Ctx;

afterEach(() => {
	recorded.length = 0;
	setGuardReportSink(undefined);
	resetAway();
	clear();
});

afterAll(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("a command that runs a script file", () => {
	it("is detected for the file alone, since detect is told no folder", () => {
		expect(guardian.detect("bash deploy.sh"), "a script run").toBe(true);
		expect(guardian.detect("ls -la"), "no script, no cloud call").toBe(false);
		expect(guardian.detect("cd ops"), "a folder, no script").toBe(false);
	});

	it("is detected for a run only the readings since find", () => {
		// Main's reader ran nothing a default holds.
		const command = ": ${OUT:=$(bash deploy.sh)}";

		expect(guardian.detect(command), "a run in a default").toBe(true);
	});

	it("is detected for a run only the gate's first reading finds", () => {
		// Main asked: it took this heredoc to end at `E`, and ran the rest.
		const command = 'cat <<E"O"F\necho one\nE\nbash deploy.sh\nEOF';

		expect(guardian.detect(command), "a run past main's `E`").toBe(true);
		expect(guardian.parse(command, here)?.grave).toEqual([DELETE]);
	});

	it("records a change a run only the gate's first reading finds makes", () => {
		// Main recorded it, the file read as it stands.
		const command = 'cat <<E"O"F\necho one\nE\nbash update.sh\nEOF';

		expect(guardian.parse(command, here)?.writes).toEqual([
			"gcloud run deploy web --project acme-prod",
		]);
	});

	it("isn't detected where no production project is listed", () => {
		const none = createProductionCloudGuardian(() => ({ projects: [] }));

		expect(none.detect("bash deploy.sh"), "with nothing listed").toBe(false);
	});

	it.each([
		"bash deploy.sh",
		"./deploy.sh",
		"ops/deploy.sh",
		`bash ${join(folder, "deploy.sh")}`,
		"cd ops && bash only-there.sh",
		"bash -euo pipefail deploy.sh",
		"if true; then ./deploy.sh; fi",
	])(
		"is refused with no screen for the delete in the file: `%s`",
		async (command) => {
			declareGuards(GUARDS.productionCloud);
			const parsed = guardian.parse(command, here);
			if (!parsed) throw new Error("nothing found");

			expect(parsed.grave).toEqual([DELETE]);
			expect(await guardian.review(parsed, here)).toMatchObject({
				block: true,
				reason: expect.stringMatching(
					/^Not run: this, or a script file it runs \(\S+\.sh\), deletes/,
				),
			});
		},
	);

	it("is recorded and runs where the file changes production without a grave call", async () => {
		declareGuards(GUARDS.productionCloud);
		const parsed = guardian.parse("bash update.sh", here);
		if (!parsed) throw new Error("nothing found");

		expect(await guardian.review(parsed, here)).toBeUndefined();
		expect(recorded.map((one) => one.writes)).toEqual([
			["gcloud run deploy web --project acme-prod"],
		]);
	});

	it("shows the person which files were read with the command", () => {
		const parsed = guardian.parse("bash deploy.sh", here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).toContain(
			"Read with it, the script files it runs:\n\n```\ndeploy.sh\n```",
		);
	});

	it("says nothing of script files where the command runs none", () => {
		const parsed = guardian.parse(DELETE, here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).not.toContain("script files");
		expect(explain(parsed)).not.toContain("Not read");
		expect(refusalLine(parsed)).toContain("Not run: this deletes");
	});

	it("shows the person which files were left unread past the limit", () => {
		const parsed = guardian.parse(`${DELETE}; ${SEVENTEEN.join("; ")}`, here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).toContain(
			"Not read, past a limit on how many files, how deep or how much is read:\n\n```\ns16.sh\n```",
		);
	});

	it("runs, saying which files went unread, where nothing read reaches production", async () => {
		declareGuards(GUARDS.productionCloud);
		const reports: { kind: string; title?: string; body?: string }[] = [];
		setGuardReportSink((report) => reports.push(report));
		const parsed = guardian.parse(SEVENTEEN.join("; "), here);
		if (!parsed) throw new Error("nothing said of the file unread");

		expect(await guardian.review(parsed, here)).toBeUndefined();
		expect(recorded, "no change is recorded, none being found").toEqual([]);
		expect(reports).toMatchObject([
			{
				kind: "shown",
				title: "Script Files Not Read for Production Cloud Changes",
				body: expect.stringContaining(
					"Not read, past a limit on how many files, how deep or how much is read:\n\n```\ns16.sh\n```",
				),
			},
		]);
		expect(reports[0]?.body).toContain(
			"so a change they make in production runs unjudged and unrecorded",
		);
		expect(reports[0]?.body).not.toContain("Reaches production");
	});

	it("says nothing at all where every file was read and none reaches production", () => {
		expect(guardian.parse(SEVENTEEN.slice(0, 16).join("; "), here)).toBeNull();
	});

	it("says nothing of files left unread where every file was read", () => {
		const parsed = guardian.parse("bash deploy.sh", here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).not.toContain("Not read");
	});

	it.each([
		["a space", "odd name.sh"],
		["a line's end", "odd\nname.sh"],
		["a bracket", "odd).sh"],
		["more than two hundred characters", "x".repeat(201)],
	])("names no script file whose path holds %s", (_what, path) => {
		const findings = {
			command: "bash it",
			projects: ["acme-prod"],
			pointed: [],
			writes: [DELETE],
			grave: [DELETE],
			scripts: [path],
			unread: [],
		};

		expect(refusalLine(findings)).toContain(
			"Not run: this, or a script file it runs (a file with no plain name), deletes",
		);
	});

	it("is refused for a file whose path isn't plain, and doesn't say the path", async () => {
		const parsed = guardian.parse("bash 'odd name.sh'", here);
		if (!parsed) throw new Error("nothing found");

		const result = await guardian.review(parsed, here);

		expect(result).toMatchObject({ block: true });
		expect(JSON.stringify(result)).not.toContain("odd name");
	});

	// The round on #2759: with four files read, the refusal named the
	// first three, and the one that held the delete went unsaid.
	it("names the files the change was found in before the files only read", () => {
		const findings = {
			command: "bash a.sh; bash b.sh; bash c.sh; bash d.sh",
			projects: ["acme-prod"],
			pointed: [],
			writes: [DELETE],
			grave: [DELETE],
			scripts: ["a.sh", "b.sh", "c.sh", "d.sh"],
			unread: [],
			graveIn: ["d.sh"],
		};

		expect(refusalLine(findings)).toContain(
			"Not run: this, or a script file it runs (d.sh), deletes",
		);
		expect(refusalLine({ ...findings, graveIn: [] })).toContain(
			"a script file it runs (a.sh, b.sh, c.sh and others), deletes",
		);
	});

	it("shows the person twenty calls and counts the rest", () => {
		const calls = Array.from({ length: 25 }, (_, at) => `${DELETE} vm-${at}`);
		const findings = {
			command: "bash many.sh",
			projects: ["acme-prod"],
			pointed: [],
			writes: calls,
			grave: calls,
		};
		const shown = explain(findings);

		expect(shown).toContain("vm-19\n");
		expect(shown).not.toContain("vm-20");
		expect(shown).toContain("And 5 more, not shown.");
		expect(explain({ ...findings, grave: calls.slice(0, 20) })).not.toContain(
			"not shown",
		);
	});

	it("refuses, and asks nobody, a command with more grave calls than a person is shown", async () => {
		declareGuards(GUARDS.productionCloud);
		const calls = Array.from({ length: 21 }, (_, at) => `${DELETE} vm-${at}`);
		const findings = {
			command: "bash many.sh",
			projects: ["acme-prod"],
			pointed: [],
			writes: calls,
			grave: calls,
		};
		const asking = { ...here, hasUI: true } as unknown as Ctx;
		const told = "It holds 21 such calls, more than the 20 a person is shown";
		const reports: { kind: string; body?: string }[] = [];
		setGuardReportSink((report) => reports.push(report));

		const refused = await guardian.review(findings, asking);
		expect(refused).toMatchObject({
			block: true,
			reason: expect.stringContaining(told),
		});
		expect(JSON.stringify(refused), "what not asking gives").toContain(
			"so that their Enter never approves a call they weren't shown",
		);
		expect(JSON.stringify(refused), "no hand-back").not.toContain(
			"leave it to the person to run",
		);
		expect(reports).toMatchObject([
			{
				kind: "unanswered",
				body: expect.stringMatching(
					/^Not asked: [\s\S]*And 1 more, not shown\./,
				),
			},
		]);
		expect(
			await guardian.review({ ...findings, grave: calls.slice(1) }, here),
		).toMatchObject({ reason: expect.not.stringContaining("It holds") });
	});

	it("names no more than three script files in a refusal", () => {
		const parsed = guardian.parse(`${DELETE}; ${SEVENTEEN.join("; ")}`, here);
		if (!parsed) throw new Error("nothing found");

		expect(refusalLine(parsed)).toContain(
			"Not run: this, or a script file it runs (s0.sh, s1.sh, s2.sh and others), deletes",
		);
	});

	it("records a program's script by what ran it and what it names, and no path", async () => {
		declareGuards(GUARDS.productionCloud);
		const parsed = guardian.parse("python3 tool.py", here);
		if (!parsed) throw new Error("nothing found");

		expect(await guardian.review(parsed, here)).toBeUndefined();
		expect(recorded.flatMap((one) => one.writes).map(changeName)).toEqual([
			"script by python3 naming gcloud",
		]);
	});

	it.each([
		["bash list.sh", "the file reaches no production project"],
		["bash gone.sh", "there is no such file"],
		["bash ops", "the path is a folder"],
		["bash huge.sh", "the file is larger than a script is read at"],
		["./compiled", "the file is a compiled program"],
		[
			'cd "$WHERE" && bash only-there.sh',
			"a folder in a variable isn't followed",
		],
	])("finds nothing in `%s`, where %s", (command) => {
		expect(guardian.parse(command, here)).toBeNull();
	});

	it("is judged by its own words alone where parse is told no folder", () => {
		expect(guardian.parse("bash deploy.sh")).toBeNull();
	});
});

describe("the reader of script files", () => {
	it("reads a file at the size limit and none past it", () => {
		const at = join(folder, "at.sh");
		writeFileSync(at, "x".repeat(MOST_SCRIPT_BYTES));
		const past = join(folder, "past.sh");
		writeFileSync(past, "x".repeat(MOST_SCRIPT_BYTES + 1));

		expect(scriptReader(folder)("at.sh")).toHaveLength(MOST_SCRIPT_BYTES);
		expect(scriptReader(folder)("past.sh")).toBeUndefined();
	});

	it("reads nothing that isn't a file, though it could be opened", () => {
		expect(scriptReader(folder)("/dev/null")).toBeUndefined();
	});

	it("finds a relative path from the folder it was given", () => {
		expect(scriptReader(join(folder, "ops"))("../list.sh")).toBe(
			"gcloud projects list\n",
		);
	});

	it.each(["~/list.sh", "$HOME/list.sh", "${HOME}/list.sh"])(
		"finds `%s` in the home folder, as a shell would",
		(path) => {
			const home = process.env.HOME;
			process.env.HOME = folder;
			try {
				expect(scriptReader("/")(path)).toBe("gcloud projects list\n");
			} finally {
				process.env.HOME = home;
			}
		},
	);

	it.each(["$PWD/list.sh", "${PWD}/list.sh"])(
		"finds `%s` in the folder it was given",
		(path) => {
			expect(scriptReader(folder)(path)).toBe("gcloud projects list\n");
		},
	);

	it("reads no variable but those, and none further in", () => {
		expect(scriptReader(folder)("$OTHER/list.sh")).toBeUndefined();
		expect(scriptReader(folder)("ops/$PWD/list.sh")).toBeUndefined();
		expect(scriptReader(folder)("~other/list.sh")).toBeUndefined();
	});

	it("reads a file through a link to it, and no folder through one", () => {
		symlinkSync(join(folder, "list.sh"), join(folder, "linked.sh"));
		symlinkSync(join(folder, "ops"), join(folder, "linked-ops"));

		expect(scriptReader(folder)("linked.sh")).toBe("gcloud projects list\n");
		expect(scriptReader(folder)("linked-ops")).toBeUndefined();
	});

	it("takes a file for a compiled program by how it opens", () => {
		writeFileSync(join(folder, "elf"), `\u007fELF\u0000\u0000\n${DELETE}\n`);
		writeFileSync(join(folder, "elf-one-line"), `\u007fELF\u0000 ${DELETE}`);
		writeFileSync(join(folder, "elf-later"), `#\u007fELF\n${DELETE}\n`);

		expect(scriptReader(folder)("elf")).toBeUndefined();
		expect(scriptReader(folder)("elf-one-line")).toBeUndefined();
		expect(scriptReader(folder)("elf-later")).toBe(`#\u007fELF\n${DELETE}\n`);
	});

	it("is refused for the delete after a NUL in its first line, which sh runs", () => {
		writeFileSync(join(folder, "first.sh"), `\u0000${DELETE}\n`);
		const parsed = guardian.parse("sh first.sh", here);

		expect(parsed?.grave).toEqual([DELETE]);
	});

	it("drops a NUL anywhere else, as a shell does, and reads the rest", () => {
		writeFileSync(
			join(folder, "nul.sh"),
			"#!/bin/sh\ngcloud\u0000 projects list\n",
		);
		writeFileSync(
			join(folder, "far.sh"),
			`# ${"x".repeat(80)}\u0000\ngcloud projects list\n`,
		);
		writeFileSync(join(folder, "near.sh"), "# \u0000\ngcloud projects list\n");

		expect(scriptReader(folder)("nul.sh")).toBe(
			"#!/bin/sh\ngcloud projects list\n",
		);
		expect(scriptReader(folder)("far.sh")).toBe(
			`# ${"x".repeat(80)}\ngcloud projects list\n`,
		);
		expect(scriptReader(folder)("near.sh")).toBe("# \ngcloud projects list\n");
	});

	it("is refused for the delete after a NUL past the first line", async () => {
		writeFileSync(join(folder, "hidden.sh"), `echo hi\n\u0000${DELETE}\n`);
		const parsed = guardian.parse("bash hidden.sh", here);

		expect(parsed?.grave).toEqual([DELETE]);
	});

	it.skipIf(process.platform !== "linux")(
		"doesn't wait on a pipe put where a file was named",
		() => {
			execFileSync("mkfifo", [join(folder, "pipe.sh")]);

			expect(scriptReader(folder)("pipe.sh")).toBeUndefined();
		},
	);

	it.skipIf(process.platform !== "linux")(
		"reads a file that says it holds nothing and does",
		() => {
			expect(scriptReader(folder)("/proc/self/status")).toContain("Name:");
		},
	);
});
