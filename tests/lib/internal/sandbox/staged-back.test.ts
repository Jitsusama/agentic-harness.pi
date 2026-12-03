/**
 * A git of pi's that stages a repository a sandboxed command made in
 * the working folder has it taken out of the index again, and is
 * answered as refused. Real git throughout: what is judged is what the
 * index names once pi's git has ended.
 */
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Exec, spawnExec } from "../../../../lib/core/exec/index.ts";
import {
	GIT_REFUSED,
	type GitRules,
	gitRun,
	guardedExec,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let home: string;
let trees: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;
/** A worktree of it where the work tool cuts them. */
let cut: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "staged-back-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("staged-back");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	cut = join(trees, "t");
	await git(repo, "worktree", "add", "-q", "-b", "side", cut);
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

/** pi's git, held to the guard, as the work tool runs it in `cut`. */
const pis = (...words: string[]) =>
	guardedExec(spawnExec(), fenced)("git", ["-C", cut, ...words]);

/** Puts a repository with a commit at `path` in the tree, as a command can. */
function made(path: string): void {
	mkdirSync(join(cut, path), { recursive: true });
	cpSync(template, join(cut, path), { recursive: true });
}

/** What the tree's index names, each with its mode. */
const staged = () => git(cut, "ls-files", "--stage");

/** The mode an index gives a folder it names as a submodule. */
const SUBMODULE = /^160000 /m;

describe("a repository a sandboxed command made where pi's git stages", () => {
	// ISXEG8's run on optimus, 3 December: `work` record staged one a
	// strict session had put in its tree, and a `git status` typed there
	// afterwards ran the filter planted in it.
	it("is taken out of the index again, and the add answered as refused", async () => {
		made("inner");
		writeFileSync(join(cut, "plain.txt"), "plain\n");

		const ran = await pis("add", "--all");
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`${cut} holds a repository of its own at inner, which this add staged as a submodule`,
		);
		expect(ran.stderr).toContain("pi took each out of the index again");
		expect(index, "the index names no submodule").not.toMatch(SUBMODULE);
		expect(index, "what else was staged stands").toContain("plain.txt");
		expect(
			gitRun(cut, ["status"], fenced()),
			"the next git of pi's",
		).toHaveProperty("args");
	});

	it("is taken out wherever it stands, each of them", async () => {
		made("inner");
		made("new/deep/inner");

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at inner, new/deep/inner, which this add");
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// Lab 26 on git 2.56.1; council 000015 on #2686 (F23): put where the
	// index names a file, no listing of what stands untracked shows it,
	// and each of these stages it all the same.
	it.each([[["add", "-u"]], [["add", "--", "x"]], [["add", "--all"]]])(
		"is taken out where it replaced a file the index names: %j",
		async (words) => {
			writeFileSync(join(cut, "x"), "a file\n");
			await git(cut, "add", "x");
			await git(cut, "commit", "-q", "-m", "x");
			rmSync(join(cut, "x"));
			made("x");

			const ran = await pis(...words);

			expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
			expect(ran.stderr).toContain("at x, which this add staged");
			expect(await staged()).not.toMatch(SUBMODULE);
		},
	);

	it("is taken out behind a commit that stages, which is said to name it", async () => {
		writeFileSync(join(cut, "x"), "a file\n");
		await git(cut, "add", "x");
		await git(cut, "commit", "-q", "-m", "x");
		rmSync(join(cut, "x"));
		made("x");

		const ran = await pis("commit", "-q", "-a", "-m", "staged as it went");
		const committed = await git(cut, "ls-tree", "HEAD", "x");

		expect(committed, "git's own commit, which the case rests on").toMatch(
			SUBMODULE,
		);
		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at x, which this commit staged");
		expect(ran.stderr).toContain("The commit was made and names each");
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// Council 000020 on #2693 (F66): the name is a sandboxed command's
	// to choose, and a refusal is read by a model.
	it("isn't named where its name is more than a plain path", async () => {
		made("run `this`; now");

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"at a folder whose name isn't plain enough to say here, which this add",
		);
		expect(ran.stderr).not.toContain("`this`");
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// A link made in the tree's git folder as the add ran had the look
	// behind it refused, and the add answered as done.
	it("has the add answered as refused where the index couldn't be read behind it", async () => {
		made("inner");
		const link = join(repo, ".git", "worktrees", "t", "planted");
		const real = spawnExec();
		const planting: Exec = async (command, args) => {
			const ran = await real(command, args);
			if (!existsSync(link)) symlinkSync(home, link);
			return ran;
		};

		const ran = await guardedExec(planting, fenced)("git", [
			"-C",
			cut,
			"add",
			"--all",
		]);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`This add ran, but what it staged couldn't be looked at once it ended. ${link} is a link`,
		);
	});

	it("stays where the index named it before pi's git, which the guard refuses", async () => {
		made("inner");
		await git(cut, "add", "inner");

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("in a folder its index names as a submodule");
		expect(await staged(), "the person's own to take out").toMatch(SUBMODULE);
	});
});

describe("a git of pi's that stages no such repository", () => {
	it("ends as git ended it", async () => {
		writeFileSync(join(cut, "plain.txt"), "plain\n");

		const added = await pis("add", "--all");
		const committed = await pis("commit", "-q", "-m", "plain");

		expect(added.code, added.stderr).toBe(0);
		expect(committed.code, committed.stderr).toBe(0);
		expect(await staged()).toContain("plain.txt");
	});

	it("ends as git ended it where the repository made holds no commit, which git stages nothing of", async () => {
		mkdirSync(join(cut, "hollow"));
		await git(join(cut, "hollow"), "init", "-q");

		const ran = await pis("add", "--all");

		expect(ran.code, "git's own refusal").not.toBe(GIT_REFUSED);
		expect(await staged()).not.toMatch(SUBMODULE);
	});
});
