/**
 * pi's git outside the sandbox replays no recorded resolution where a
 * sandboxed command writes the git folder: git takes the paths in
 * `MERGE_RR` there as written, any file on the machine among them.
 * Real git throughout: what is judged is what a commit read and wrote.
 */
import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import {
	type GitRules,
	gitRun,
	guardedExec,
	NOT_REPLAYED,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../../support/git-fixture.ts";

let home: string;
let trees: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;
/** A worktree of it where the work tool cuts them. */
let cut: string;
/** That worktree's own git folder, which its session writes. */
let own: string;
/** The repository's recorded resolutions, lent writable where they stand. */
let recorded: string;
/** A file outside the tree, which the fence hides or keeps read-only. */
let outside: string;

const KEY = "1".repeat(40);

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "replayed-git-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("replayed-git");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	cut = join(trees, "t");
	await git(repo, "worktree", "add", "-q", "--detach", cut);
	own = join(repo, ".git", "worktrees", "t");
	recorded = join(repo, ".git", "rr-cache", KEY);
	mkdirSync(recorded, { recursive: true });
	outside = join(home, "outside");
	writeFileSync(outside, "line one\nline two\n");
	writeFileSync(join(cut, "f"), "staged\n");
	await git(cut, "add", "f");
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const fenced = (): GitRules => ({
	home,
	fenced: true,
	trees,
	room: join(home, "no-room"),
});

/** A commit as pi runs one in the tree: held to the guard's answer. */
const pis = () =>
	guardedExec(spawnExec(), fenced)("git", ["-C", cut, "commit", "-m", "m"]);

/** The same commit by a git told nothing, which each case rests on. */
const plain = () =>
	spawnSync("git", ["commit", "-m", "m"], {
		cwd: cut,
		env: {
			...withoutGitSettings(process.env),
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_AUTHOR_NAME: "a",
			GIT_AUTHOR_EMAIL: "a@example.com",
			GIT_COMMITTER_NAME: "a",
			GIT_COMMITTER_EMAIL: "a@example.com",
		},
	}).status;

/** What a sandboxed command writes to have a commit copy `outside` out. */
function asksToRead(): void {
	writeFileSync(join(recorded, "preimage"), "x\n");
	writeFileSync(join(own, "MERGE_RR"), `${KEY}\t${outside}\0`);
}

/** What it writes to have a commit add a line to `outside`. */
function asksToWrite(): void {
	writeFileSync(join(recorded, "preimage"), "line one\nline two\n");
	writeFileSync(
		join(recorded, "postimage"),
		"line one\nline two\nplanted line\n",
	);
	writeFileSync(join(own, "MERGE_RR"), `${KEY}.-1\t${outside}\0`);
}

describe("a commit where a sandboxed command writes the git folder", () => {
	// Lab 27 on git 2.56.1; council 000016 on #2688, F22.
	it("copies no file outside the tree to where the command reads it", async () => {
		asksToRead();

		const answer = await pis();
		const copied = existsSync(join(recorded, "postimage"));
		await git(cut, "reset", "-q", "--soft", "HEAD~1");
		asksToRead();
		const told = plain();

		expect(answer.code, answer.stderr).toBe(0);
		expect(copied, "pi's commit copied the file out").toBe(false);
		expect(told, "git's exit, told nothing").toBe(0);
		expect(
			readFileSync(join(recorded, "postimage"), "utf8"),
			"a git told nothing, which the case rests on",
		).toBe("line one\nline two\n");
	});

	it("rewrites no file outside the tree from what the command recorded", async () => {
		asksToWrite();

		const answer = await pis();
		const after = readFileSync(outside, "utf8");
		await git(cut, "reset", "-q", "--soft", "HEAD~1");
		asksToWrite();
		const told = plain();

		expect(answer.code, answer.stderr).toBe(0);
		expect(after, "after pi's commit").toBe("line one\nline two\n");
		expect(told, "git's exit, told nothing").toBe(0);
		expect(
			readFileSync(outside, "utf8"),
			"a git told nothing, which the case rests on",
		).toBe("line one\nline two\nplanted line\n");
	});

	it("is told so before anything the repository's own settings say", async () => {
		await git(repo, "config", "rerere.enabled", "true");
		asksToRead();

		const run = gitRun(cut, ["commit", "-m", "m"], fenced());
		const answer = await pis();

		expect("args" in run ? run.args.slice(2, 4) : run).toEqual([
			...NOT_REPLAYED,
		]);
		expect(answer.code, answer.stderr).toBe(0);
		expect(
			existsSync(join(recorded, "postimage")),
			"pi's commit copied the file out",
		).toBe(false);
	});
});

describe("a commit in a checkout the fence keeps", () => {
	it("is told the same, since the guard rests on no reading of the fence", () => {
		const run = gitRun(repo, ["commit", "-m", "m"], fenced());

		expect("args" in run ? run.args.slice(2, 4) : run).toEqual([
			...NOT_REPLAYED,
		]);
	});
});

describe("a commit pi runs where no guard holds", () => {
	it("replays as the repository's settings say", () => {
		const run = gitRun(repo, ["commit", "-m", "m"], {
			...fenced(),
			fenced: false,
		});

		expect("args" in run ? run.args : run).not.toContain(NOT_REPLAYED[1]);
	});
});
