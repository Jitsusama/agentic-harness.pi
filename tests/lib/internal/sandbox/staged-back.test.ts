/**
 * A git of pi's that stages a repository a sandboxed command made in
 * the working folder has it taken out of the index again, and is
 * answered as refused. Real git throughout: what is judged is what the
 * index names once pi's git has ended, against what it named before.
 */
import { execFileSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
/** That worktree's own git folder, which holds its index. */
let own: string;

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
	own = join(repo, ".git", "worktrees", "t");
});

afterEach(() => {
	vi.unstubAllEnvs();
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

/**
 * pi's git in `cut`, with `then` done once the git itself has ended
 * and before pi looks behind it, as a command running beside it can.
 */
function pisThen(then: () => void, ...words: string[]) {
	const real = spawnExec();
	const exec: Exec = async (command, args) => {
		const ran = await real(command, args);
		then();
		return ran;
	};
	return guardedExec(exec, fenced)("git", ["-C", cut, ...words]);
}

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
		// Git's own words stand before pi's (round 000002 on #2701, F24).
		expect(ran.stderr).toMatch(
			/^warning: adding embedded git repository: inner\n/,
		);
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

	// Round 000002 on #2701 (F1, F9, F17): told by what stood in the
	// folder once the add ended, one whose .git a command moved aside by
	// then stayed staged, and the add was answered as done.
	it("is taken out where its .git was hidden once the add had staged it", async () => {
		made("inner");

		const ran = await pisThen(
			() => renameSync(join(cut, "inner", ".git"), join(cut, "inner", "aside")),
			"add",
			"--all",
		);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at inner, which this add staged");
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// F16: a name that isn't text was read as an index nobody could
	// read, and the repository under it stayed staged.
	it("is taken out where its name isn't text", async ({ skip }) => {
		made("inner");
		const name = Buffer.concat([
			Buffer.from(`${cut}/in`),
			Buffer.from([0xff]),
			Buffer.from("ner"),
		]);
		try {
			renameSync(join(cut, "inner"), name);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EILSEQ") throw error;
			skip("this file system takes no name that isn't text");
		}

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"at a folder whose name isn't plain enough to say here, which this add",
		);
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// F12: its name reaches git as a name, whatever it reads as.
	it("is taken out where its name reads as an option of git's", async () => {
		made("--split-index");

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at --split-index, which this add staged");
		expect(await staged()).not.toMatch(SUBMODULE);
		expect(
			existsSync(join(own, "index")) &&
				!(await git(cut, "rev-parse", "--shared-index-path")),
			"the index, left whole",
		).toBe(true);
	});

	// F13: the work tool's own gits name no folder and run in the tree.
	it("is taken out behind a git run from the tree's own folder", async () => {
		made("inner");

		const ran = await guardedExec(
			spawnExec({ cwd: cut }),
			fenced,
			cut,
		)("git", ["add", "--all"]);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`${cut} holds a repository of its own at inner`,
		);
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// A link made in the tree's git folder as the add ran: git isn't run
	// there to look behind it, and the add isn't answered as done (F14).
	it("has the add answered as refused where pi couldn't look behind it, and stands until pi's next add", async () => {
		made("inner");
		const link = join(own, "planted");

		const ran = await pisThen(() => symlinkSync(home, link), "add", "--all");
		const left = await staged();
		rmSync(link);
		// Hidden, so the guard lets the next add run.
		renameSync(join(cut, "inner", ".git"), join(cut, "inner", "aside"));
		const next = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`This add ran, but what it staged couldn't be looked at once it ended. ${link} is a link`,
		);
		expect(ran.stderr).toContain("pi looks behind its next add there");
		expect(left, "the index behind the add nobody looked behind").toMatch(
			SUBMODULE,
		);
		expect(next.code, next.stderr).toBe(GIT_REFUSED);
		expect(next.stderr).toContain("at inner, which this add staged");
		expect(await staged(), "the index behind the next add").not.toMatch(
			SUBMODULE,
		);
	});

	// F5, F11, F22: another git's lock on the index outlasts both tries.
	it("is said to stand where git couldn't take it out, in git's own words", async () => {
		made("inner");
		const lock = join(own, "index.lock");

		const ran = await pisThen(() => writeFileSync(lock, ""), "add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"pi couldn't take each out of the index again (git said: fatal: Unable to create",
		);
		expect(ran.stderr).toContain("pi looks behind its next add there");
		expect(await staged(), "the index, which names it still").toMatch(
			SUBMODULE,
		);
	});

	it("isn't taken out past a link made while pi waited to try again", async () => {
		made("inner");
		const link = join(own, "planted");

		const ran = await pisThen(
			() => {
				writeFileSync(join(own, "index.lock"), "");
				// A link made before the first try is met at that one.
				setTimeout(() => symlinkSync(home, link), 150);
			},
			"add",
			"--all",
		);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`what it staged couldn't be looked at once it ended. ${link} is a link`,
		);
	});

	it("is said to stand where git ended as though it took it out and didn't", async () => {
		made("inner");
		// A git that takes nothing out of an index and says it did.
		const real = execFileSync("sh", ["-c", "command -v git"], {
			encoding: "utf8",
		}).trim();
		const bin = join(home, "bin");
		mkdirSync(bin);
		writeFileSync(
			join(bin, "git"),
			`#!/bin/sh\nfor word; do [ "$word" = update-index ] && exit 0; done\nexec ${real} "$@"\n`,
			{ mode: 0o755 },
		);
		vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);

		const ran = await pis("add", "--all");
		vi.unstubAllEnvs();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"pi couldn't take each out of the index again (git ended as though it had, and the index names each still)",
		);
		expect(await staged()).toMatch(SUBMODULE);
	});

	it("has an add that staged none answered as refused too, where pi couldn't look behind it", async () => {
		writeFileSync(join(cut, "plain.txt"), "plain\n");
		const link = join(own, "planted");

		const ran = await pisThen(() => symlinkSync(home, link), "add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`This add ran, but what it staged couldn't be looked at once it ended. ${link} is a link`,
		);
	});

	// F24: a git that failed keeps its own code and words.
	it("keeps git's own answer before pi's where the git failed and pi couldn't look behind it", async () => {
		mkdirSync(join(cut, "hollow"));
		await git(join(cut, "hollow"), "init", "-q");
		const link = join(own, "planted");

		const ran = await pisThen(() => symlinkSync(home, link), "add", "--all");

		expect(ran.code, "git's own code").toBe(128);
		expect(ran.stderr).toMatch(
			/^error: 'hollow\/' does not have a commit checked out\n[\s\S]*\nThis add ran, but what it staged couldn't be looked at once it ended\. /,
		);
	});

	// F5, F22: a lock that goes while pi waits is tried past.
	it("is taken out at a second try, once a lock on the index has gone", async () => {
		made("inner");
		const lock = join(own, "index.lock");

		const ran = await pisThen(
			() => {
				writeFileSync(lock, "");
				// any time: the second try comes a quarter of a second on, and
				// a lock gone before the first try is taken out all the same.
				setTimeout(() => rmSync(lock, { force: true }), 150);
			},
			"add",
			"--all",
		);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("pi took each out of the index again");
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	it("stays where the index named it before pi's git, which the guard refuses", async () => {
		made("inner");
		await git(cut, "add", "inner");

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("in a folder its index names as a submodule");
		expect(await staged(), "the person's own to take out").toMatch(SUBMODULE);
	});

	// F2, F10, F18, F23: told by what stood in its folder once the add
	// ended, a submodule the index named already was taken out when a
	// command filled its empty folder as pi's git ran.
	it("stays where the index named it before pi's git, whatever fills its folder as that runs", async () => {
		mkdirSync(join(cut, "sub"));
		const head = await git(template, "rev-parse", "HEAD");
		await git(
			cut,
			"update-index",
			"--add",
			"--cacheinfo",
			`160000,${head},sub`,
		);
		writeFileSync(join(cut, "plain.txt"), "plain\n");

		const ran = await pisThen(
			() => cpSync(template, join(cut, "sub"), { recursive: true }),
			"add",
			"--all",
		);
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(0);
		expect(index, "the submodule the index named").toMatch(/^160000 .*\tsub$/m);
		expect(index, "what the add staged").toContain("plain.txt");
	});

	// F3, F25: let run unlooked, it was looked behind all the same, in
	// the repository it stood in.
	it("stays where a git that names its own git folder ran, which pi never looks behind", async () => {
		made("inner");
		await git(cut, "add", "inner");
		writeFileSync(join(cut, "plain.txt"), "plain\n");

		const ran = await pis(
			`--git-dir=${own}`,
			`--work-tree=${cut}`,
			"add",
			"plain.txt",
		);
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(0);
		expect(index, "one staged by hand").toMatch(SUBMODULE);
		expect(index, "what the add staged").toContain("plain.txt");
	});

	// No sandboxed command makes one: its git folder lies where the
	// fence keeps, as a person's own `git submodule add` leaves it.
	it("stays where it is a submodule the fence keeps, staged as pi's git ran", async () => {
		const kept = join(repo, ".git", "modules", "kept");
		mkdirSync(join(repo, ".git", "modules"));
		await git(cut, "init", "-q", `--separate-git-dir=${kept}`, "kept");
		await git(
			join(cut, "kept"),
			...["-c", "user.name=kept", "-c", "user.email=kept@example.com"],
			...["commit", "-q", "--allow-empty", "-m", "kept"],
		);

		const ran = await pis("add", "--all");
		// What the index names is read from its own, not from the one of
		// a submodule the guard's look reads after it.
		mkdirSync(join(cut, "sub"));
		const head = await git(template, "rev-parse", "HEAD");
		await git(
			cut,
			"update-index",
			"--add",
			"--cacheinfo",
			`160000,${head},sub`,
		);
		const next = await pis("add", "--all");
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(0);
		expect(next.code, next.stderr).toBe(0);
		expect(index, "the submodule").toMatch(/^160000 .*\tkept$/m);
		expect(index, "one named over an empty folder").toMatch(
			/^160000 .*\tsub$/m,
		);
	});

	it("is looked behind with the tree's git folder and working folder named", () => {
		expect(gitRun(cut, ["add", "--all"], fenced())).toMatchObject({
			staged: {
				top: cut,
				gitDir: own,
				named: [],
				// Named, so no setting of the repository's says where it is.
				takes: expect.arrayContaining([
					`--git-dir=${own}`,
					`--work-tree=${cut}`,
				]),
			},
		});
		expect(
			gitRun(repo, ["add", "--all"], fenced()),
			"a checkout the fence keeps, named to git by its git folder alone",
		).toMatchObject({
			staged: { takes: expect.arrayContaining([`--work-tree=${repo}`]) },
		});
		expect(
			gitRun(cut, ["status"], fenced()),
			"a git that stages nothing",
		).not.toHaveProperty("staged");
	});
});

describe("a repository made where the index keeps folders closed", () => {
	/** The index as it stands, a closed folder as its one line. */
	const sparse = () => git(cut, "ls-files", "--sparse", "--stage");

	beforeEach(async () => {
		for (const folder of ["open", "shut/deep"]) {
			mkdirSync(join(cut, folder), { recursive: true });
			writeFileSync(join(cut, folder, "f.txt"), `${folder}\n`);
		}
		await git(cut, "add", ".");
		await git(cut, "commit", "-q", "-m", "folders");
		await git(cut, "sparse-checkout", "init", "--cone", "--sparse-index");
		await git(cut, "sparse-checkout", "set", "open");
	});

	it("is taken out, and the index left with its folders closed", async () => {
		made("open/inner");

		const ran = await pis("add", "--all");
		const index = await sparse();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at open/inner, which this add staged");
		expect(index).not.toMatch(SUBMODULE);
		expect(index, "the folder kept closed").toMatch(/^040000 .*\tshut\/$/m);
	});

	it("isn't read into an add that staged none", async () => {
		writeFileSync(join(cut, "open", "plain.txt"), "plain\n");

		const ran = await pis("add", "--all");
		const index = await sparse();

		expect(ran.code, ran.stderr).toBe(0);
		expect(index).toContain("open/plain.txt");
		expect(index, "the folder kept closed").toMatch(/^040000 .*\tshut\/$/m);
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
		const plain = await spawnExec()("git", ["-C", cut, "add", "--all"]);

		expect(plain.code, "git's own refusal, which the case rests on").toBe(128);
		expect(ran, "pi's add").toEqual(plain);
		expect(await staged()).not.toMatch(SUBMODULE);
	});
});
