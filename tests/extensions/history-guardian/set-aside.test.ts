import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// The step the rewrite runs, so a change to it picks this file.
import "../../../extensions/history-guardian/aside.sh";
import historyGuardianExtension from "../../../extensions/history-guardian/index.ts";
import {
	destructiveHistoryGuardian,
	type HistoryFindings,
} from "../../../extensions/history-guardian/review.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { fakePi } from "../../support/fake-pi.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../support/git-fixture.ts";

const execFileAsync = promisify(execFile);

type Ctx = Parameters<typeof destructiveHistoryGuardian.review>[1];
const ctx = { hasUI: false } as unknown as Ctx;

let reports: GuardReport[] = [];
let repo = "";
beforeEach(async () => {
	reports = [];
	setGuardReportSink((r) => reports.push(r));
	// Declared as the extension declares it, so it is read as shipped.
	declareGuards(GUARDS.historyDestructive);
	repo = await freshRepo("set-aside");
});
afterEach(() => {
	disposeRepo(repo);
	restoreSessionModes({});
});

type Verdict = { block?: boolean; reason?: string } | undefined;
type ToolCall = (event: unknown, ctx: unknown) => Promise<Verdict>;

/**
 * What the extension as pi loads it makes of a bash call, headless:
 * the first refusal any of its handlers gives, and the command the
 * call is left holding.
 */
async function asLoaded(
	command: string,
): Promise<{ readonly verdict: Verdict; readonly command: string }> {
	const pi = fakePi();
	historyGuardianExtension(pi);
	const event = {
		type: "tool_call",
		toolCallId: "t1",
		toolName: "bash",
		input: { command },
	};
	const handlers = (pi.recorded.handlers.get("tool_call") ?? []) as ToolCall[];
	for (const handler of handlers) {
		const verdict = await handler(event, { hasUI: false });
		if (verdict?.block) return { verdict, command: event.input.command };
	}
	return { verdict: undefined, command: event.input.command };
}

function parsed(command: string): HistoryFindings {
	const found = destructiveHistoryGuardian.parse(command);
	if (!found) throw new Error(`nothing found in ${command}`);
	return found;
}

/** What the guard makes of `command` as it is shipped, failing where it refuses. */
async function rewritten(command: string): Promise<string> {
	const result = await destructiveHistoryGuardian.review(
		parsed(command),
		ctx,
		"redirect",
	);
	if (!result || !("rewrite" in result)) {
		throw new Error(`no rewrite of ${command}: ${JSON.stringify(result)}`);
	}
	return result.rewrite;
}

/** What the guard refuses `command` with, failing where it lets it run. */
async function refused(command: string): Promise<string> {
	const result = await destructiveHistoryGuardian.review(
		parsed(command),
		ctx,
		"redirect",
	);
	if (!result || !("block" in result)) {
		throw new Error(`no refusal of ${command}: ${JSON.stringify(result)}`);
	}
	return result.reason;
}

interface Ran {
	readonly code: number;
	readonly out: string;
}

/** Run a shell command in the repo as bash would, with none of the person's git settings. */
async function run(command: string, cwd = repo): Promise<Ran> {
	const env = {
		...withoutGitSettings(process.env),
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_CONFIG_NOSYSTEM: "1",
	};
	try {
		const { stdout, stderr } = await execFileAsync("bash", ["-c", command], {
			cwd,
			env,
		});
		return { code: 0, out: stdout + stderr };
	} catch (error) {
		const failed = error as { code?: number; stdout?: string; stderr?: string };
		return {
			code: typeof failed.code === "number" ? failed.code : 1,
			out: `${failed.stdout ?? ""}${failed.stderr ?? ""}`,
		};
	}
}

/** The refs the set-aside step has kept, each with the commit it names. */
async function kept(): Promise<string[]> {
	const listed = await git(
		repo,
		"for-each-ref",
		"--format=%(refname) %(objectname)",
		"refs/kept-aside",
	);
	return listed === "" ? [] : listed.split("\n");
}

/** The command a line of the step's output names to bring work back. */
function bringsBack(out: string): string {
	const line = out
		.split("\n")
		.find((one) => one.startsWith("To bring it back: "));
	if (!line) throw new Error(`no way back named in: ${out}`);
	return line.slice("To bring it back: ".length);
}

const read = (name: string) => readFileSync(join(repo, name), "utf8");
const write = (name: string, text: string) =>
	writeFileSync(join(repo, name), text);

describe("a destructive git command under the shipped policy", () => {
	it("ships set to keep a copy and run rather than to refuse", () => {
		expect(GUARDS.historyDestructive.defaultMode).toBe("redirect");
	});

	it("keeps uncommitted tracked work before a hard reset, which then runs", async () => {
		write("README.md", "half a day of work\n");
		write("staged.txt", "staged and never committed\n");
		await git(repo, "add", "staged.txt");

		const ran = await run(await rewritten("git reset --hard"));

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("scratch repo\n");
		expect(ran.out).toMatch(/^Set aside first: /m);
		expect(await kept()).toHaveLength(1);
		const back = await run(bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(read("README.md")).toBe("half a day of work\n");
		expect(read("staged.txt")).toBe("staged and never committed\n");
	});

	it("tells the person what it did and names where the copies are on the result", async () => {
		write("README.md", "work\n");
		const found = parsed("git reset --hard");

		await destructiveHistoryGuardian.review(found, ctx, "redirect");

		expect(reports.map((r) => r.kind)).toEqual(["fixed"]);
		expect(destructiveHistoryGuardian.said?.(found)).toMatch(
			/git for-each-ref refs\/kept-aside/,
		);
	});

	it("says nothing on the result of a push it only leased", async () => {
		const found = parsed("git push --force origin topic");

		const result = await destructiveHistoryGuardian.review(
			found,
			ctx,
			"redirect",
		);

		expect(result).toEqual({
			rewrite: "git push --force-with-lease origin topic",
		});
		expect(destructiveHistoryGuardian.said?.(found)).toBeUndefined();
	});

	it("keeps nothing where the tree is clean, and the reset still runs", async () => {
		write("second.txt", "two\n");
		await git(repo, "add", "second.txt");
		await git(repo, "commit", "-qm", "second");
		const first = await git(repo, "rev-parse", "HEAD~1");

		const ran = await run(await rewritten("git reset --hard HEAD~1"));

		expect(ran.code, ran.out).toBe(0);
		expect(await git(repo, "rev-parse", "HEAD")).toBe(first);
		expect(await kept()).toEqual([]);
		expect(ran.out).not.toMatch(/Set aside/);
	});

	it("keeps the work a checkout of every path throws away", async () => {
		write("README.md", "unsaved\n");

		const ran = await run(await rewritten("git checkout -- ."));

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("scratch repo\n");
		const back = await run(bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(read("README.md")).toBe("unsaved\n");
	});

	it("keeps the tip of each branch a forced delete removes", async () => {
		await git(repo, "checkout", "-qb", "topic/one");
		write("only-here.txt", "unmerged\n");
		await git(repo, "add", "only-here.txt");
		await git(repo, "commit", "-qm", "unmerged work");
		const tip = await git(repo, "rev-parse", "HEAD");
		await git(repo, "checkout", "-q", "main");
		await git(repo, "branch", "topic/two");
		const main = await git(repo, "rev-parse", "HEAD");

		const ran = await run(await rewritten("git branch -D topic/one topic/two"));

		expect(ran.code, ran.out).toBe(0);
		expect(await git(repo, "branch", "--list", "topic/*")).toBe("");
		expect(await kept()).toEqual([
			expect.stringMatching(
				new RegExp(`^refs/kept-aside/[^/]+/branch/topic/one ${tip}$`),
			),
			expect.stringMatching(
				new RegExp(`^refs/kept-aside/[^/]+/branch/topic/two ${main}$`),
			),
		]);
		const back = await run(bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(await git(repo, "rev-parse", "topic/one")).toBe(tip);
	});

	it("keeps the work in the folder a chain moved to, and runs the rest of the chain", async () => {
		const inner = join(repo, "inner");
		mkdirSync(inner);
		await git(inner, "init", "-q", "-b", "main");
		await git(inner, "config", "user.email", "test@example.com");
		await git(inner, "config", "user.name", "Test");
		await git(inner, "config", "commit.gpgsign", "false");
		writeFileSync(join(inner, "a.txt"), "committed\n");
		await git(inner, "add", "a.txt");
		await git(inner, "commit", "-qm", "first");
		writeFileSync(join(inner, "a.txt"), "unsaved\n");

		const ran = await run(
			await rewritten(
				"cd inner && git reset --hard > /dev/null 2>&1; echo after",
			),
		);

		expect(ran.code, ran.out).toBe(0);
		expect(ran.out).toMatch(/^Set aside first: /m);
		expect(ran.out).toMatch(/^after$/m);
		expect(readFileSync(join(inner, "a.txt"), "utf8")).toBe("committed\n");
		expect(await kept()).toEqual([]);
		expect(
			await git(
				inner,
				"for-each-ref",
				"--format=%(refname)",
				"refs/kept-aside",
			),
		).toMatch(/^refs\/kept-aside\/[^/]+\/work$/);
	});

	it("keeps the work of an index left unmerged, which no stash can hold", async () => {
		await git(repo, "checkout", "-qb", "theirs");
		write("README.md", "their line\n");
		await git(repo, "commit", "-qam", "theirs");
		await git(repo, "checkout", "-q", "main");
		write("README.md", "our line\n");
		await git(repo, "commit", "-qam", "ours");
		const merged = await run("git merge theirs");
		expect(merged.code, merged.out).not.toBe(0);
		const conflicted = read("README.md");

		const ran = await run(await rewritten("git reset --hard"));

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("our line\n");
		const back = await run(bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(read("README.md")).toBe(conflicted);
	});

	it("keeps what is staged where there is no commit yet", async () => {
		const bare = join(repo, "new");
		mkdirSync(bare);
		await git(bare, "init", "-q", "-b", "main");
		writeFileSync(join(bare, "first.txt"), "never committed\n");
		await git(bare, "add", "first.txt");

		const ran = await run(await rewritten("git reset --hard"), bare);

		expect(ran.code, ran.out).toBe(0);
		expect(existsSync(join(bare, "first.txt")), ran.out).toBe(false);
		const back = await run(bringsBack(ran.out), bare);
		expect(back.code, back.out).toBe(0);
		expect(readFileSync(join(bare, "first.txt"), "utf8")).toBe(
			"never committed\n",
		);
	});

	it("keeps nothing in a repository that holds nothing yet", async () => {
		const bare = join(repo, "new");
		mkdirSync(bare);
		await git(bare, "init", "-q", "-b", "main");

		const ran = await run(
			`${await rewritten("git reset --hard")} && git for-each-ref`,
			bare,
		);

		expect(ran.code, ran.out).toBe(0);
		expect(ran.out).not.toMatch(/kept-aside|Not run: /);
	});

	it("keeps nothing where an unmerged index holds what the last commit does", async () => {
		await git(repo, "checkout", "-qb", "theirs");
		write("README.md", "their line\n");
		await git(repo, "commit", "-qam", "theirs");
		await git(repo, "checkout", "-q", "main");
		write("README.md", "our line\n");
		await git(repo, "commit", "-qam", "ours");
		await run("git merge theirs");
		write("README.md", "our line\n");

		const ran = await run(await rewritten("git reset --hard"));

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toEqual([]);
		expect(ran.out).not.toMatch(/Set aside/);
	});

	it("keeps no tip for a name that is no branch here, and git says so itself", async () => {
		const ran = await run(await rewritten("git branch -D -r origin/gone"));

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).not.toMatch(/Set aside|Not run: /);
		expect(await kept()).toEqual([]);
	});

	it("keeps work where git knows nobody to name as its keeper", async () => {
		await git(repo, "config", "user.useConfigOnly", "true");
		await git(repo, "config", "--unset", "user.email");
		await git(repo, "config", "--unset", "user.name");
		write("README.md", "unsaved\n");

		const ran = await run(await rewritten("git reset --hard"));

		expect(ran.code, ran.out).toBe(0);
		expect(await kept()).toHaveLength(1);
		expect(read("README.md")).toBe("scratch repo\n");
	});

	it("runs nothing where the copy can't be kept", async () => {
		write("README.md", "unsaved\n");
		// A file where the kept refs' folder goes: no ref can be written.
		writeFileSync(join(repo, ".git", "refs", "kept-aside"), "in the way\n");

		const ran = await run(await rewritten("git reset --hard && echo after"));

		expect(ran.code, ran.out).not.toBe(0);
		expect(read("README.md")).toBe("unsaved\n");
		expect(ran.out).toMatch(/^Not run: /m);
		// Git's own reason, which says what to mend.
		expect(ran.out).toMatch(/cannot (?:lock|create)/);
		expect(ran.out).not.toMatch(/^after$/m);
	});

	it("deletes no branch whose tip can't be kept", async () => {
		await git(repo, "checkout", "-qb", "topic/one");
		write("only-here.txt", "unmerged\n");
		await git(repo, "add", "only-here.txt");
		await git(repo, "commit", "-qm", "unmerged work");
		const tip = await git(repo, "rev-parse", "HEAD");
		await git(repo, "checkout", "-q", "main");
		// A file where the kept refs' folder goes: no ref can be written.
		writeFileSync(join(repo, ".git", "refs", "kept-aside"), "in the way\n");

		const ran = await run(await rewritten("git branch -D topic/one"));

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(/^Not run: /m);
		expect(await git(repo, "rev-parse", "topic/one")).toBe(tip);
	});

	it("keeps the tip of the branch last checked out, named as git names it", async () => {
		await git(repo, "checkout", "-qb", "topic/one");
		write("only-here.txt", "unmerged\n");
		await git(repo, "add", "only-here.txt");
		await git(repo, "commit", "-qm", "unmerged work");
		const tip = await git(repo, "rev-parse", "HEAD");
		await git(repo, "checkout", "-q", "main");

		const ran = await run(await rewritten("git branch -D @{-1}"));

		expect(ran.code, ran.out).toBe(0);
		expect(await git(repo, "branch", "--list", "topic/one")).toBe("");
		expect(await kept()).toEqual([
			expect.stringMatching(
				new RegExp(`^refs/kept-aside/[^/]+/branch/topic/one ${tip}$`),
			),
		]);
	});

	it("keeps once the tip of a branch named twice, and leaves the rest to git", async () => {
		await git(repo, "branch", "topic/one");
		const tip = await git(repo, "rev-parse", "HEAD");

		const ran = await run(await rewritten("git branch -D topic/one topic/one"));

		// Git refuses a name given twice itself; the step must not be
		// what stops it, with a second copy it can't write.
		expect(ran.out).not.toMatch(/^Not run: /m);
		expect(await kept()).toEqual([
			expect.stringMatching(
				new RegExp(`^refs/kept-aside/[^/]+/branch/topic/one ${tip}$`),
			),
		]);
	});

	it("deletes nothing where it can't tell which branch a name like that is", async () => {
		await git(repo, "branch", "topic/one");

		const ran = await run(
			await rewritten("git branch -D topic/one @{-5} && echo after"),
		);

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(/^Not run: /m);
		expect(ran.out).not.toMatch(/^after$/m);
		expect(await git(repo, "branch", "--list", "topic/one")).not.toBe("");
	});

	it("names a way back that runs as written for a branch named in the shell's own characters", async () => {
		await git(repo, "branch", "wip;date");
		const tip = await git(repo, "rev-parse", "HEAD");

		const ran = await run(await rewritten("git branch -D 'wip;date'"));
		const back = await run(bringsBack(ran.out));

		expect(back.code, back.out).toBe(0);
		expect(await git(repo, "rev-parse", "refs/heads/wip;date")).toBe(tip);
	});

	it("runs a reset that ends in a comment, its copy kept first", async () => {
		write("README.md", "unsaved\n");

		const ran = await run(
			await rewritten("git reset --hard HEAD # back to the last commit"),
		);

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("scratch repo\n");
		expect(await kept()).toHaveLength(1);
	});

	it("brings the work back onto the commit a reset moved to", async () => {
		write("extra.txt", "one\n");
		await git(repo, "add", "extra.txt");
		await git(repo, "commit", "-qm", "a second commit");
		write("README.md", "unsaved\n");

		const ran = await run(await rewritten("git reset --hard HEAD~1"));
		const back = await run(bringsBack(ran.out));

		expect(back.code, back.out).toBe(0);
		expect(read("README.md")).toBe("unsaved\n");
	});

	it("keeps the work in a file git was told to assume unchanged, which a stash never sees", async () => {
		await git(repo, "update-index", "--assume-unchanged", "README.md");
		write("README.md", "unsaved\n");

		const ran = await run(await rewritten("git reset --hard"));

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("scratch repo\n");
		expect(await kept()).toHaveLength(1);
		const back = await run(bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(read("README.md")).toBe("unsaved\n");
	});

	it("leases a push and keeps a copy in the one chain", async () => {
		const made = await rewritten(
			"git reset --hard origin/main && git push --force origin topic",
		);

		expect(made).toMatch(
			/&& git reset --hard origin\/main && git push --force-with-lease origin topic$/,
		);
		expect(made).toMatch(/^bash '[^']+' git reset --hard origin\/main && /);
	});

	it("leaves a message that only mentions a reset as it was written", () => {
		expect(
			destructiveHistoryGuardian.parse(
				'git commit -m "undo the git reset --hard of yesterday"',
			),
		).toBeNull();
	});

	it.each([
		["after an or", "make check || git reset --hard"],
		[
			"after an or that ends its line",
			"git pull --ff-only ||\n  git reset --hard origin/main",
		],
		["beside a clean sent after it", "git reset --hard & git clean -fd"],
		["behind a command sent to the background", "sleep 1 & git reset --hard"],
		[
			"with a substituted name in quotes",
			'git branch -D "$(git branch --show-current)"',
		],
		["with a word read anew each time", "git branch -D topic-$RANDOM"],
		["fed by a pipe", "echo y | git reset --hard"],
		["under a setting of its own", "GIT_DIR=/elsewhere/.git git reset --hard"],
		["inside a substitution", "echo $(git reset --hard)"],
		["with a substituted target", "git reset --hard $(git merge-base a b)"],
		["inside a loop", "for n in 1 2; do git reset --hard; done"],
		["inside a group", "{ git reset --hard; }"],
		["behind another command", "time git reset --hard"],
		["fed a heredoc", "git reset --hard <<EOF\nwords\nEOF"],
		["with a redirect among its words", "git reset --hard > log.txt HEAD~1"],
		[
			"beside one the step can go before",
			"git reset --hard && make check || git reset --hard HEAD~1",
		],
	])(
		"refuses one %s every time, saying what the refusal gives",
		async (_shape, command) => {
			const first = await refused(command);
			const second = await refused(command);

			expect(first).toMatch(/What this gives: /);
			expect(second).toBe(first);
			expect(first).not.toMatch(/git stash/);
			expect(reports.map((r) => r.kind)).toEqual(["refused", "refused"]);
		},
	);

	it("leaves the call holding the rewritten command, as pi loads it", async () => {
		const { verdict, command } = await asLoaded("git reset --hard HEAD~1");

		expect(verdict).toBeUndefined();
		expect(command).toMatch(
			/^bash '[^']+' git reset --hard HEAD~1 && git reset --hard HEAD~1$/,
		);
	});

	it("refuses a reset in a loop as pi loads it, rather than running it unread", async () => {
		const { verdict, command } = await asLoaded(
			"for n in 1 2; do git reset --hard; done",
		);

		expect(verdict?.reason).toMatch(/What this gives: /);
		expect(command).toBe("for n in 1 2; do git reset --hard; done");
	});

	it("still refuses a forced clean every time", async () => {
		const first = await refused("git clean -fd");
		const again = await refused("git clean -fd");
		const second = await refused("git reset --hard && git clean -fd");

		expect(first).toMatch(/What this gives: /);
		expect(again).toBe(first);
		expect(second).toMatch(/git clean -fd/);
	});

	it("refuses as before once switched to block", async () => {
		setSessionMode(GUARDS.historyDestructive.name, "block");
		const result = await destructiveHistoryGuardian.review(
			parsed("git reset --hard"),
			ctx,
			"block",
		);

		expect(result).toMatchObject({ block: true });
	});
});
