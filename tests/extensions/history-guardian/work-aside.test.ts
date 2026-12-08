import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// The step the rewrite runs, so a change to it picks this file.
import "../../../extensions/history-guardian/aside.sh";
import { destructiveHistoryGuardian } from "../../../extensions/history-guardian/review.ts";
import { restoreSessionModes } from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { rewriteIn } from "../../../lib/mesh/rewrite.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { runIn } from "./guarded.ts";

type Ctx = Parameters<typeof destructiveHistoryGuardian.review>[1];
type Mode = Parameters<typeof destructiveHistoryGuardian.review>[2];

let reports: GuardReport[] = [];
let repo = "";
beforeEach(async () => {
	reports = [];
	setGuardReportSink((report) => reports.push(report));
	// Declared as the extension declares it, so it is read as shipped.
	declareGuards(GUARDS.historyDestructive);
	repo = await freshRepo("work-aside");
	write("notes.txt", "committed\n");
	write("other.txt", "committed\n");
	await git(repo, "add", "notes.txt", "other.txt");
	await git(repo, "commit", "-qm", "notes");
});
afterEach(() => {
	disposeRepo(repo);
	restoreSessionModes({});
});

const read = (name: string) => readFileSync(join(repo, name), "utf8");
const write = (name: string, text: string) =>
	writeFileSync(join(repo, name), text);

/** A session with nobody at it, working in the repo. */
const session = () => ({ hasUI: false, cwd: repo }) as unknown as Ctx;

/**
 * The command the guard leaves a call holding in a session working in
 * the repo: the one it put in its place, or the call as written where
 * it found nothing or let it run. Fails where the guard refuses.
 */
async function leftHolding(command: string, mode: Mode = "redirect") {
	const ctx = session();
	if (!destructiveHistoryGuardian.detect(command)) return command;
	const found = destructiveHistoryGuardian.parse(command, ctx);
	if (!found) return command;
	const result = await destructiveHistoryGuardian.review(found, ctx, mode);
	if (!result) return command;
	if (!("rewrite" in result)) {
		throw new Error(`refused ${command}: ${JSON.stringify(result)}`);
	}
	return result.rewrite;
}

/** Run a call in the repo as the guard leaves it. */
const guarded = async (command: string) =>
	runIn(repo, await leftHolding(command));

/** The refs the set-aside step has kept. */
async function kept(): Promise<string[]> {
	const listed = await git(
		repo,
		"for-each-ref",
		"--format=%(refname)",
		"refs/kept-aside",
	);
	return listed === "" ? [] : listed.split("\n");
}

/** The command the step's output names to bring one file back. */
function bringsBack(out: string, file: string): string {
	const lead = "One file alone comes back with: ";
	const line = out.split("\n").find((one) => one.startsWith(lead));
	if (!line) throw new Error(`no way back for one file named in: ${out}`);
	return line.slice(lead.length).replace("FILE", file);
}

describe("a git command that throws away uncommitted work in the files it names", () => {
	it.each([
		["a restore of one file", "git restore notes.txt"],
		["a restore of every file", "git restore ."],
		["a restore from another commit", "git restore --source=HEAD notes.txt"],
		[
			"a restore of the index and the file",
			"git restore --staged --worktree notes.txt",
		],
		["a restore said in letters", "git restore -SW notes.txt"],
		["a checkout of one path", "git checkout -- notes.txt"],
		["a checkout of a file by its name alone", "git checkout notes.txt"],
		["a checkout of a pattern git reads", "git checkout -- '*.txt'"],
		["a checkout of a pattern with no dashes", "git checkout '*.txt'"],
		[
			"a checkout of a path the shell works out",
			'F=notes.txt; git checkout "$F"',
		],
		["a forced checkout", "git checkout -f"],
		["a forced switch", "git switch -f main"],
		["a switch told to discard", "git switch --discard-changes main"],
		// Which throws away what is staged, and leaves the rest.
		["a reset that merges", "git reset --merge"],
	])("keeps the work first for %s, which then runs", async (_what, command) => {
		await git(repo, "branch", "-M", "main");
		write("notes.txt", "an afternoon of work\n");
		write("other.txt", "more of it\n");
		if (command.startsWith("git reset")) await git(repo, "add", "notes.txt");

		const ran = await guarded(command);

		expect(ran.code, ran.out).toBe(0);
		expect(read("notes.txt"), "the command ran").toBe("committed\n");
		expect(ran.out).toMatch(/^Set aside first: /m);
		expect(await kept()).toHaveLength(1);
		const back = await runIn(repo, bringsBack(ran.out, "notes.txt"));
		expect(back.code, back.out).toBe(0);
		expect(read("notes.txt")).toBe("an afternoon of work\n");
	});

	it("brings one file back while another still holds work", async () => {
		write("notes.txt", "an afternoon of work\n");
		write("other.txt", "more of it\n");

		const ran = await guarded("git restore notes.txt");
		write("other.txt", "and more since\n");
		const back = await runIn(repo, bringsBack(ran.out, "notes.txt"));

		expect(back.code, back.out).toBe(0);
		expect(read("notes.txt")).toBe("an afternoon of work\n");
		expect(read("other.txt")).toBe("and more since\n");
	});

	it("tells the person what it did and names where the copies are on the result", async () => {
		const ctx = session();
		const found = destructiveHistoryGuardian.parse(
			"git restore notes.txt",
			ctx,
		);
		if (!found) throw new Error("nothing found");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(reports.map((report) => report.kind)).toEqual(["fixed"]);
		expect(destructiveHistoryGuardian.said?.(found)).toMatch(
			/git for-each-ref refs\/kept-aside/,
		);
	});

	it.each([
		["a restore of the index alone", "git restore --staged notes.txt"],
		["a checkout of a branch", "git checkout main"],
		["a new branch", "git checkout -b topic"],
		["a new branch named as a file is", "git checkout -b notes.txt"],
		["a plain switch", "git switch main"],
		["a reset that keeps the files", "git reset HEAD"],
		["a commit named back from another", "git checkout main~1"],
		["a commit named from the log of moves", "git checkout main@{1}"],
	])("puts nothing before %s", async (_what, command) => {
		await git(repo, "branch", "-M", "main");

		expect(await leftHolding(command)).toBe(command);
		expect(reports).toEqual([]);
	});

	// These ran as written before the step was made, so where it can't
	// go they run as written still: nothing here is refused.
	it.each([
		["after an or", "false || git restore notes.txt"],
		["in a loop", "for f in notes.txt; do git restore $f; done"],
		["in a substitution", "echo $(git restore notes.txt)"],
		["with a setting of its own", "GIT_DIR=.git git restore notes.txt"],
		["by git's own folder option", "git -C . restore notes.txt"],
	])(
		"lets it run as written %s, where the step can't go",
		async (_what, command) => {
			write("notes.txt", "an afternoon of work\n");

			expect(await leftHolding(command)).toBe(command);
			expect(reports).toEqual([]);
		},
	);

	it("still puts the step before the next one on the line that can take it", async () => {
		expect(
			await leftHolding(
				"false || git restore notes.txt; git restore other.txt",
			),
		).toMatch(
			/^false \|\| git restore notes\.txt; bash '[^']*aside\.sh' git restore other\.txt && git restore other\.txt$/,
		);
	});

	it("says on the result that a command the step can't go before ran with no copy", async () => {
		const ctx = session();
		const found = destructiveHistoryGuardian.parse(
			"false || git restore notes.txt; git restore other.txt",
			ctx,
		);
		if (!found) throw new Error("nothing found");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(destructiveHistoryGuardian.said?.(found)).toMatch(
			/1 command on this line that throws work away ran as written, with no copy kept/,
		);
		expect(reports.map((report) => report.body)).toEqual([
			expect.stringMatching(/1 command here .* runs with no copy kept/),
		]);
	});

	it("says on the result no word of a copy not kept where every command took the step", async () => {
		const ctx = session();
		const found = destructiveHistoryGuardian.parse(
			"git restore notes.txt; git restore other.txt",
			ctx,
		);
		if (!found) throw new Error("nothing found");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(destructiveHistoryGuardian.said?.(found)).not.toMatch(/no copy/);
		expect(reports.map((report) => report.body)).toEqual([
			expect.not.stringMatching(/no copy/),
		]);
	});

	it("puts none before a switch of branch on a line with a restore", async () => {
		await git(repo, "branch", "-M", "main");

		expect(
			await leftHolding("git restore notes.txt && git checkout main"),
		).toMatch(/ && git restore notes\.txt && git checkout main$/);
	});

	it("reads a checkout's word in the folder the session works in", async () => {
		mkdirSync(join(repo, "sub"));
		write("sub/notes.txt", "committed\n");
		await git(repo, "add", "sub/notes.txt");
		await git(repo, "commit", "-qm", "sub");
		await git(repo, "branch", "inner.txt");
		write("sub/inner.txt", "");

		expect(
			await leftHolding("cd sub && git checkout inner.txt"),
			"a word that may be a file where the line moved to",
		).toMatch(/^cd sub && bash /);
		expect(
			await leftHolding("git checkout inner.txt"),
			"a branch, where the folder is known and holds no such file",
		).toBe("git checkout inner.txt");
	});

	it("runs as written where the guard is set to block, with the step before it", async () => {
		write("notes.txt", "an afternoon of work\n");

		const ran = await runIn(
			repo,
			await leftHolding("git restore notes.txt", "block"),
		);

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toHaveLength(1);
	});

	it("leaves it alone where the guard is off", async () => {
		expect(await leftHolding("git restore notes.txt", "off")).toBe(
			"git restore notes.txt",
		);
		expect(reports).toEqual([]);
	});

	it("takes the step before each, on a line that also resets hard", async () => {
		write("notes.txt", "an afternoon of work\n");
		write("other.txt", "more of it\n");

		const ran = await guarded("git restore notes.txt && git reset --hard");

		expect(ran.code, ran.out).toBe(0);
		expect(
			await kept(),
			"one before the restore, one before the reset",
		).toHaveLength(2);
		expect(read("notes.txt")).toBe("committed\n");
	});

	// Its step copies and moves no file, so the shell reads a pattern
	// among its words the same way both times.
	it("takes the step with a pattern the shell reads among its words", async () => {
		write("notes.txt", "an afternoon of work\n");

		const ran = await guarded("git restore *.txt");

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toHaveLength(1);
		expect(read("notes.txt")).toBe("committed\n");
	});

	it("moves no untracked file for a clean git itself refuses", async () => {
		write("scratch.txt", "not yet added\n");

		const ran = await guarded("git restore notes.txt; git clean");

		expect(ran.code, ran.out).not.toBe(0);
		expect(read("scratch.txt")).toBe("not yet added\n");
	});

	it.each([
		["that only lists, forced", "git clean -n -f"],
		["that asks first, with no force", "git clean -i </dev/null"],
	])("moves no untracked file for a clean %s", async (_what, clean) => {
		write("scratch.txt", "not yet added\n");

		await guarded(`git restore notes.txt; ${clean}`);

		expect(read("scratch.txt")).toBe("not yet added\n");
	});

	it("keeps the files of a clean with no force where git's own setting lets it remove them", async () => {
		await git(repo, "config", "clean.requireForce", "false");
		write("scratch.txt", "not yet added\n");

		const ran = await guarded("git restore notes.txt; git clean");

		expect(ran.code, ran.out).toBe(0);
		expect(ran.out).toMatch(/Set aside first: 1 untracked file, moved to /);
	});

	it("leaves a clean with no force and a pattern the shell reads as written", async () => {
		expect(await leftHolding("git restore notes.txt; git clean *.o")).toMatch(
			/ && git restore notes\.txt; git clean \*\.o$/,
		);
	});

	it.each([
		["in braces", "git checkout {notes,other}.txt"],
		["from the home folder", "git checkout ~/notes.txt"],
	])(
		"takes the step for a name the shell works out %s",
		async (_what, command) => {
			expect(await leftHolding(command)).toMatch(
				/^bash '[^']*aside\.sh' git checkout /,
			);
		},
	);

	it("keeps a copy where braces name the files, and the checkout then runs", async () => {
		write("notes.txt", "an afternoon of work\n");
		write("other.txt", "and an evening\n");

		const ran = await guarded("git checkout {notes,other}.txt");

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toHaveLength(1);
		expect(read("notes.txt")).toBe("committed\n");
		expect(read("other.txt")).toBe("committed\n");
	});

	it("is refused with a forced clean beside it that takes no step", async () => {
		await expect(
			leftHolding("git restore notes.txt && git clean -f *.o"),
		).rejects.toThrow(/A pattern among a clean's words goes in quotes/);
	});

	it("reads a checkout's word where a plain cd on the line moved to", async () => {
		mkdirSync(join(repo, "sub"));
		await git(repo, "branch", "-M", "main");

		expect(
			await leftHolding("cd sub && git checkout main"),
			"a branch, where that folder holds no such file",
		).toBe("cd sub && git checkout main");
		expect(
			await leftHolding("true && cd sub && git checkout main"),
			"still known inside the run of ands after it",
		).toBe("true && cd sub && git checkout main");
		expect(reports).toEqual([]);
	});

	it.each([
		["a folder from a variable", 'cd "$PWD" && git checkout main'],
		["a folder the shell remembers", "pushd . && git checkout main"],
		["the folder before", "cd - && git checkout main"],
	])(
		"reads a checkout's word as a path after a move to %s",
		async (_what, command) => {
			await git(repo, "branch", "-M", "main");

			expect(await leftHolding(command)).toMatch(
				/ && bash '[^']*' git checkout main && git checkout main$/,
			);
		},
	);

	// Each leaves the shell where it was, or may, so the word that is a
	// file there is still read as one.
	it.each([
		["in a pipeline", "cd sub | cat; git checkout notes.txt"],
		["after an or", "false || cd sub; git checkout notes.txt"],
		[
			"after an and that may not run it",
			"false && cd sub; git checkout notes.txt",
		],
		["to a folder that is not there", "cd nosuch; git checkout notes.txt"],
		["to a folder in quotes", "cd 'sub' && git checkout notes.txt"],
		["to a folder in double quotes", 'cd "sub" && git checkout notes.txt'],
		["and back", "cd sub && cd .. && git checkout notes.txt"],
		["with a path out of it", "cd sub && git checkout ../notes.txt"],
	])(
		"takes the step for a file's name after a cd %s",
		async (_what, command) => {
			mkdirSync(join(repo, "sub"));

			expect(await leftHolding(command)).toMatch(
				/ bash '[^']*' git checkout \S*notes\.txt && git checkout \S*notes\.txt$/,
			);
		},
	);

	it("says the step on the result of a line whose force push is leased", async () => {
		const ctx = session();
		const command = "git restore notes.txt && git push --force origin main";
		const found = destructiveHistoryGuardian.parse(command, ctx);
		if (!found) throw new Error("nothing found");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(reports.map((report) => report.body)).toEqual([
			expect.stringMatching(
				/kept by the step before it, under `refs\/kept-aside\/`\.$/,
			),
		]);
		expect(destructiveHistoryGuardian.said?.(found)).toMatch(
			/git for-each-ref refs\/kept-aside/,
		);
	});

	it("says no step on the result of a force push leased alone", async () => {
		const ctx = session();
		const found = destructiveHistoryGuardian.parse(
			"git push --force origin main",
			ctx,
		);
		if (!found) throw new Error("nothing found");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(reports.map((report) => report.body)).toEqual([
			expect.stringMatching(/since the last fetch\.$/),
		]);
		expect(destructiveHistoryGuardian.said?.(found)).toBeUndefined();
	});

	it("leaves one that can't take the step as written beside a hard reset that takes it", async () => {
		expect(
			await leftHolding("GIT_DIR=.git git restore notes.txt; git reset --hard"),
		).toMatch(
			/^GIT_DIR=\.git git restore notes\.txt; bash '[^']*' git reset --hard && git reset --hard$/,
		);
	});

	it("takes the step on a line whose force push is leased", async () => {
		expect(
			await leftHolding(
				"git restore notes.txt && git push --force origin main",
			),
		).toMatch(
			/^bash '[^']*' git restore notes\.txt && git restore notes\.txt && .*--force-with-lease/,
		);
	});

	// The one way these are stopped: with no copy made, the work stays.
	it("is not run where the copy can't be kept, and says why", async () => {
		write("notes.txt", "an afternoon of work\n");
		writeFileSync(join(repo, ".git/refs/kept-aside"), "");

		const ran = await guarded("git restore notes.txt");

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(
			/^Not run: `git restore notes\.txt` throws away the uncommitted work in tracked files, and the copy the history guard keeps first couldn't be made \(.*\)\. Nothing was thrown away\./m,
		);
		expect(read("notes.txt")).toBe("an afternoon of work\n");
	});

	it.each([
		["plain", "git restore notes.txt"],
		["with its output sent elsewhere", "git restore notes.txt 2>&1"],
		["with its output in a file", "git checkout -- notes.txt > out.txt"],
		["with a comment after it", "git restore 'notes.txt' # as asked"],
	])(
		"is read by the leases as keeping the work first, %s",
		async (_what, command) => {
			const found = rewriteIn(await leftHolding(command), repo);

			expect(found?.discards, "throws work away").toBe(true);
			expect(found?.keptFirst, "with the step before it").toBe(true);
		},
	);

	it("keeps nothing where the tree is clean, and the command still runs", async () => {
		const ran = await guarded("git restore notes.txt");

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toEqual([]);
		expect(ran.out).not.toMatch(/Set aside/);
	});
});
