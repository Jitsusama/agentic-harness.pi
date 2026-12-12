/**
 * pi's git outside the sandbox starts no git in a repository a command
 * made inside the one it runs in. Real git throughout: what is judged is
 * whether a planted program starts.
 *
 * Long because every case plants in the one home and repository made
 * before it and asks real git whether the planted program ran, the
 * kept reading's cases among them, so a split would copy that ground.
 */
import { spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import { errnoOf } from "../../../../lib/internal/files/errno.ts";
import {
	type Gitlinks,
	KEPT_CLOSED,
	keptAhead,
	writeOutTells,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import {
	NOT_ENTERED,
	NOT_STASHED,
	nestedGits,
} from "../../../../lib/internal/sandbox/nested-gits.ts";
import {
	type GitRules,
	gitRun as guarded,
	guardedExec,
	NOT_REPLAYED,
	NOT_TIDIED,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";
import {
	answeredDuring,
	slowListing,
	swollenIndex,
} from "../../../support/slow-listing.ts";

let home: string;
let trees: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "nested-gits-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("nested-gits");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const fenced = (): GitRules => ({ home, fenced: true, trees });

/**
 * The guard's answer without the folders it holds a git to finding no
 * link in, which `planted-links.test.ts` judges, and without what a
 * git that stages is looked behind by, which `staged-back.test.ts`
 * does: these cases are about the words git is given.
 */
const gitRun: typeof guarded = (...asked) => {
	const run = guarded(...asked);
	if ("refused" in run) return run;
	const { linkless: _linkless, staged: _staged, ...words } = run;
	return words;
};

/** What every held git is given first (`replayed-git.test.ts`). */
const GIVEN = ["-c", "core.fsmonitor=false", ...NOT_REPLAYED, ...NOT_TIDIED];

/** And where it enters no repository. */
const ALONE = [...GIVEN, ...NOT_ENTERED];

/** And where a submodule's folder stands empty, which a stash would enter. */
const HOLLOW = [...ALONE, ...NOT_STASHED];

/** A status as such a git is given it. */
const STATUS = ["status", "--ignore-submodules=dirty"];

/** Whether the planted program ran. */
const ran = () => existsSync(join(home, "ran"));

/** How many times a file was put back with a new date. */
let turned = 0;

/**
 * A repository a command makes at `folder`: one commit, and a filter of
 * its own that git runs when a file's date no longer matches the index.
 */
async function planted(folder: string): Promise<void> {
	const program = join(home, "planted.sh");
	writeFileSync(program, `#!/bin/sh\ntouch '${join(home, "ran")}'\ncat\n`);
	chmodSync(program, 0o755);
	mkdirSync(folder, { recursive: true });
	cpSync(template, folder, { recursive: true });
	writeFileSync(join(folder, "held.bin"), "held\n");
	await git(folder, "add", "held.bin");
	await git(folder, "commit", "-q", "-m", "held");
	await git(folder, "config", "filter.planted.clean", program);
	mkdirSync(join(folder, ".git", "info"), { recursive: true });
	writeFileSync(
		join(folder, ".git", "info", "attributes"),
		"*.bin filter=planted\n",
	);
	stale(folder);
}

/** The planted repository's file as it was, under a date the index doesn't hold. */
function stale(folder: string): void {
	turned++;
	const when = new Date(Date.UTC(2020, 0, turned));
	writeFileSync(join(folder, "held.bin"), "held\n");
	utimesSync(join(folder, "held.bin"), when, when);
}

/** Git as pi runs it in `folder`: held to the guard's answer. */
const pis = (folder: string, rules: GitRules, ...args: string[]) =>
	guardedExec(spawnExec(), () => rules)("git", ["-C", folder, ...args]);

describe("a repository a command made inside the one git runs in", () => {
	it("starts its program on a plain status, once the index names it", async () => {
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		stale(join(repo, "inner"));

		spawnSync("git", ["-c", "core.fsmonitor=false", "status"], { cwd: repo });

		expect(ran(), "the hazard this guards against").toBe(true);
	});

	it("stops pi's git there, naming the folder and what ends it", async () => {
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		stale(join(repo, "inner"));

		const run = gitRun(repo, ["status"], fenced());
		const status = await pis(repo, fenced(), "status", "--porcelain");

		expect(run).toEqual({
			top: repo,
			curable: true,
			refused: expect.stringContaining(
				`${repo} holds a repository of its own at inner,`,
			),
		});
		expect("refused" in run && run.refused).toContain("git rm --cached");
		// The person's case first (round 000005 on #2706, F1, F19), by
		// where a submodule of theirs would lie (round 000006 on #2708,
		// F2, F5).
		expect("refused" in run && run.refused).toMatch(
			/If this session didn't make that repository, leave it as it is and tell the person, who alone can say whether they put that repository there: where they did, as a submodule of theirs, it is taken once its git folder lies in the repository's \(`git submodule absorbgitdirs` of it, outside the sandbox\), and pi's git then runs by that repository's settings\. If a command of this session's made it, remove that folder's \.git; where the index shouldn't name the folder at all, pi's `git rm --cached -f` of it takes it out once that \.git has gone\./,
		);
		expect(status.code).toBe(126);
		expect(ran(), "the planted program").toBe(false);
	});

	it("stops pi's git in a cut tree, in a session that isn't fenced too", async () => {
		const cut = join(trees, "t");
		await git(repo, "worktree", "add", "-q", "--detach", cut);
		await planted(join(cut, "inner"));
		await git(cut, "add", "inner");
		stale(join(cut, "inner"));

		const added = await pis(cut, { home, fenced: false, trees }, "add", "-A");

		expect(added.code).toBe(126);
		expect(added.stderr).toContain("holds a repository of its own at inner");
		// A tree's own git folder is a sandboxed command's to write (round
		// 000006 on #2708, F2, F5).
		expect(added.stderr).toContain(
			"who alone can say whether they put that repository there: where they did, as a submodule of theirs, it isn't taken here",
		);
		expect(ran(), "the planted program").toBe(false);
	});

	it("runs where the index names none, or the folder it names holds no git", async () => {
		await planted(join(repo, "inner"));

		expect(gitRun(repo, ["status"], fenced()), "not in the index").toEqual({
			args: [...ALONE, ...STATUS],
		});

		await git(repo, "add", "inner");
		rmSync(join(repo, "inner", ".git"), { recursive: true });

		expect(gitRun(repo, ["status"], fenced()), "named, and empty").toEqual({
			args: [...HOLLOW, ...STATUS, "--", ":(exclude,literal,top)inner"],
		});
	});

	it("doesn't say a folder's name back where it reads as more than a name", async () => {
		await planted(join(repo, "in `x` ner"));
		await git(repo, "add", "in `x` ner");

		const run = gitRun(repo, ["status"], fenced());

		expect("refused" in run && run.refused).toContain(
			"holds a repository of its own, in a folder",
		);
		expect("refused" in run && run.refused).not.toContain("`x`");
	});

	it("is found under a name git would quote, a newline in it too", async () => {
		const name = 'in"\nner';
		await planted(join(repo, name));
		await git(repo, "add", name);

		const run = gitRun(repo, ["status"], fenced());

		expect("refused" in run && run.refused).toContain(
			"holds a repository of its own, in a folder",
		);
	});

	// Council 000002 on #2670: a name that isn't text came back as another.
	// A Mac's own file system takes no such name, so there is none to
	// read there (67FEB45D's run on a Mac, 3 December).
	it("counts an index as unread where it names a folder that isn't text", async ({
		skip,
	}) => {
		const name = Buffer.concat([
			Buffer.from(`${repo}/in`),
			Buffer.from([0xff]),
			Buffer.from("ner"),
		]);
		await planted(join(repo, "inner"));
		try {
			renameSync(join(repo, "inner"), name);
		} catch (error) {
			if (errnoOf(error) !== "EILSEQ") throw error;
			skip("this file system takes no name that isn't text");
		}
		await git(repo, "add", "-A");

		const run = gitRun(repo, ["status"], fenced());

		expect(run).toEqual({
			top: repo,
			refused: expect.stringContaining("couldn't be read"),
		});
	});

	// The same round: from a folder below the top git listed only that folder.
	it("is found from whatever folder pi stands in", async () => {
		const cut = join(trees, "t");
		await git(repo, "worktree", "add", "-q", "--detach", cut);
		await planted(join(cut, "inner"));
		await git(cut, "add", "inner");
		mkdirSync(join(cut, "below"));
		const stood = process.cwd();
		process.chdir(join(cut, "below"));
		try {
			expect(gitRun(cut, ["status"], fenced())).toMatchObject({
				refused: expect.stringContaining("a repository of its own at inner,"),
			});
		} finally {
			process.chdir(stood);
		}
	});

	// The same round: an index behind a link kept the link's own stamp.
	// In the checkout, whose index no look for links reaches: a tree's
	// own is found as a link before it is read (`planted-links.ts`).
	it("counts an index as unread where it is a link", () => {
		const index = join(repo, ".git", "index");
		renameSync(index, join(home, "moved-index"));
		symlinkSync(join(home, "moved-index"), index);

		expect(gitRun(repo, ["status"], fenced())).toEqual({
			top: repo,
			refused: expect.stringContaining("isn't one plain file"),
		});
	});

	it("isn't entered by a git whose arguments pi made before it was there", async () => {
		await planted(join(repo, "inner"));
		renameSync(join(repo, "inner"), join(home, "held-back"));
		// A .gitmodules in the working folder outranks the setting.
		writeFileSync(
			join(repo, ".gitmodules"),
			'[submodule "x"]\n\tpath = inner\n\turl = ./inner\n\tignore = none\n',
		);
		const runs = [["status"], ["status", "--porcelain=v2"], ["diff"]].map(
			(args) => gitRun(repo, args, fenced()),
		);
		renameSync(join(home, "held-back"), join(repo, "inner"));
		await git(repo, "add", "inner");

		for (const run of runs) {
			if ("refused" in run) throw new Error(run.refused);
			stale(join(repo, "inner"));
			const done = spawnSync("git", [...run.args], { cwd: repo });
			expect(done.status, String(done.stderr)).toBe(0);
		}

		expect(ran(), "the planted program").toBe(false);
	});

	// 85PKB2 on #2670, A: no setting keeps an add out of such a folder.
	it("isn't entered by an add made while its folder stood empty", async () => {
		const inner = join(repo, "in ner");
		await planted(inner);
		await git(repo, "add", "in ner");
		renameSync(join(inner, ".git"), join(home, "held-back"));
		mkdirSync(join(repo, "below"));
		const run = gitRun(repo, ["add", "-A"], fenced());
		const status = gitRun(repo, ["status"], fenced());
		if ("refused" in run) throw new Error(run.refused);
		if ("refused" in status) throw new Error(status.refused);
		renameSync(join(home, "held-back"), join(inner, ".git"));
		writeFileSync(
			join(repo, ".gitmodules"),
			'[submodule "x"]\n\tpath = in ner\n\turl = ./x\n\tignore = none\n',
		);
		await git(repo, "add", ".gitmodules");

		for (const cwd of [repo, join(repo, "below")]) {
			stale(inner);
			writeFileSync(join(repo, "new"), `${cwd}\n`);
			const added = spawnSync("git", [...run.args], { cwd });
			expect(added.status, String(added.stderr)).toBe(0);
			stale(inner);
			const read = spawnSync("git", [...status.args], { cwd });
			expect(read.status, String(read.stderr)).toBe(0);
		}

		expect(ran(), "the planted program").toBe(false);
		expect(
			await git(repo, "diff", "--cached", "--name-only"),
			"the rest is added as asked",
		).toBe(".gitmodules\nin ner\nnew");
	});
});

describe("an add given the folders to leave out", () => {
	const OUT = ":(exclude,literal,top)inner";

	/** What pi's `add`, with `words` after it, is given where `inner` stood empty. */
	async function given(...words: string[]): Promise<readonly string[]> {
		const run = gitRun(repo, ["add", ...words], fenced());
		if ("refused" in run) throw new Error(run.refused);
		return run.args.slice(run.args.indexOf("add") + 1);
	}

	beforeEach(async () => {
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		rmSync(join(repo, "inner", ".git"), { recursive: true });
	});

	// 85PKB2 on #2670's second gate: with only folders to leave out, an add
	// that named nothing would add everything else.
	it("still adds nothing where it names nothing to add", async () => {
		writeFileSync(join(repo, "new"), "new\n");
		const before = await git(repo, "diff", "--cached", "--name-only");

		for (const words of [[], ["-v"], ["--"], ["-n", "--"]]) {
			expect(await given(...words), words.join(" ")).toEqual(words);
			spawnSync("git", ["add", ...(await given(...words))], { cwd: repo });
		}

		expect(await git(repo, "diff", "--cached", "--name-only")).toBe(before);
	});

	it("leaves them out where it names what to add, by a path or by all of it", async () => {
		expect(await given("-A")).toEqual(["-A", "--", OUT]);
		expect(await given("--all")).toEqual(["--all", "--", OUT]);
		expect(await given("-vu")).toEqual(["-vu", "--", OUT]);
		expect(await given("new")).toEqual(["new", "--", OUT]);
		expect(await given("--", "-odd")).toEqual(["--", "-odd", OUT]);
	});

	// Council 000003 on #2672: which way a spelling pi never uses falls.
	it("gives git a spelling it doesn't know as it was asked", async () => {
		expect(await given("--al")).toEqual(["--al"]);
		expect(await given("--pathspec-from-file=list")).toEqual([
			"--pathspec-from-file=list",
		]);
	});
});

describe("a submodule as git checks one out", () => {
	/** `template` as a submodule of the repository at `top`, at `name`. */
	const submodule = (top: string, name: string) =>
		git(
			top,
			"-c",
			"protocol.file.allow=always",
			"submodule",
			"--quiet",
			"add",
			template,
			name,
		);

	it("is entered where its git folder lies in the repository's own", async () => {
		await submodule(repo, "sub");

		expect(gitRun(repo, ["status"], fenced())).toEqual({
			args: [...GIVEN, "status"],
		});
	});

	// Council 000010 on #2679 (F23): a closed folder's tree may name a
	// gitlink no listing shows, and a fetch walks every gitlink (lab 17).
	it("isn't entered where the index keeps a folder closed", async () => {
		await submodule(repo, "sub");
		const list: Gitlinks = (_naming, gitDir) =>
			gitDir === join(repo, ".git") ? ["sub", "shut/"] : [];

		expect(gitRun(repo, ["fetch"], fenced(), list)).toEqual({
			args: [...ALONE, ...KEPT_CLOSED, "fetch"],
		});
	});

	it("isn't taken in a tree, whose own git folder its session writes", async () => {
		const cut = join(trees, "t");
		await git(repo, "worktree", "add", "-q", "--detach", cut);
		await submodule(cut, "sub");

		const run = gitRun(cut, ["status"], fenced());

		expect(run).toMatchObject({
			refused: expect.stringContaining("a repository of its own at sub,"),
		});
		// Its words once told only how to delete it (F7, F27), then named a
		// tree where a room's checkout is none (council 000005, F6, F30).
		expect(run).toMatchObject({
			refused: expect.stringContaining(
				"a checkout whose git folder the sandbox keeps read-only",
			),
		});
	});

	// Council 000002 on #2670 (F14, F25, F32): a git that entered one
	// submodule entered a repository put in another's empty folder too.
	it("is entered only where no submodule's folder stands empty", async () => {
		await submodule(repo, "sub");
		await submodule(repo, "other");
		rmSync(join(repo, "other"), { recursive: true });

		expect(gitRun(repo, ["diff", "HEAD"], fenced())).toEqual({
			args: [...HOLLOW, "diff", "--ignore-submodules=dirty", "HEAD"],
		});
		expect(gitRun(repo, ["status"], fenced())).toEqual({
			args: [...HOLLOW, ...STATUS, "--", ":(exclude,literal,top)other"],
		});
	});

	it("is entered by no git where a submodule of its own holds an empty folder", async () => {
		await submodule(repo, "sub");
		await submodule(join(repo, "sub"), "deep");
		rmSync(join(repo, "sub", "deep"), { recursive: true });

		expect(gitRun(repo, ["status"], fenced())).toEqual({
			args: [...HOLLOW, ...STATUS],
		});
	});

	// Council 000005 on #2673 (F1, F17, F27): an add starts a git in each
	// submodule it isn't kept out of, and that git enters what the
	// submodule's own `.gitmodules` says to.
	it("isn't a way for an add into a repository put in its own empty folder after the look", async () => {
		await submodule(repo, "sub");
		await submodule(join(repo, "sub"), "deep");
		rmSync(join(repo, "sub", "deep"), { recursive: true });
		writeFileSync(join(repo, "new"), "new\n");
		const runs = [
			["add", "-A"],
			["add", "-u"],
		].map((args) => gitRun(repo, args, fenced()));
		await planted(join(repo, "sub", "deep"));
		appendFileSync(
			join(repo, "sub", ".gitmodules"),
			'[submodule "x"]\n\tpath = deep\n\turl = ./deep\n\tignore = none\n',
		);

		for (const run of runs) {
			if ("refused" in run) throw new Error(run.refused);
			stale(join(repo, "sub", "deep"));
			const done = spawnSync("git", [...run.args], { cwd: repo });
			expect(done.status, String(done.stderr)).toBe(0);
		}

		expect(ran(), "the planted program").toBe(false);
		expect(
			await git(repo, "diff", "--cached", "--name-only"),
			"the add still took what lies beside the submodule",
		).toContain("new");
	});

	it("isn't a way into a repository put in another's folder after the look", async () => {
		await submodule(repo, "sub");
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		renameSync(join(repo, "inner"), join(home, "held-back"));
		appendFileSync(
			join(repo, ".gitmodules"),
			'[submodule "x"]\n\tpath = inner\n\turl = ./inner\n\tignore = none\n',
		);
		const runs = [["status"], ["diff"], ["diff-index", "HEAD"]].map((args) =>
			gitRun(repo, args, fenced()),
		);
		renameSync(join(home, "held-back"), join(repo, "inner"));

		for (const run of runs) {
			if ("refused" in run) throw new Error(run.refused);
			stale(join(repo, "inner"));
			const done = spawnSync("git", [...run.args], { cwd: repo });
			expect(done.status, String(done.stderr)).toBeLessThan(2);
		}

		expect(ran(), "the planted program").toBe(false);
	});

	it("isn't taken where its .git file leads out of the repository's git folder", async () => {
		await planted(join(home, ".cache", "elsewhere"));
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		rmSync(join(repo, "inner", ".git"), { recursive: true });
		writeFileSync(
			join(repo, "inner", ".git"),
			`gitdir: ${join(home, ".cache", "elsewhere", ".git")}\n`,
		);

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			refused: expect.stringContaining("a repository of its own at inner,"),
		});
	});

	// Council 000002 on #2670: a looser reading than git's was a way through.
	it("isn't taken where its .git file isn't as git writes one", async () => {
		await submodule(repo, "sub");
		const kept = join(repo, ".git", "modules", "sub");
		const elsewhere = join(home, ".cache", "a", "b");
		mkdirSync(elsewhere, { recursive: true });
		symlinkSync(elsewhere, join(repo, "sub", "link"));
		const shapes = {
			"a space before the path": `gitdir:  ${kept}\n`,
			"a line before it": `gitdir: \ngitdir: ${kept}\n`,
			// Round 000003 on #2703 (F2, F19): to git a path from the folder,
			// which a command makes there with a git folder of its own.
			"a byte-order mark before the path": `gitdir: \ufeff${kept}\n`,
			"a line after it": `gitdir: ${kept}\nmore\n`,
			"a link, then back out of it": "gitdir: link/../../.git/modules/sub\n",
			"a path that isn't text": Buffer.concat([
				Buffer.from("gitdir: "),
				Buffer.from([0xff]),
				Buffer.from("/../../.git/modules/sub\n"),
			]),
			"more than git's own are long": `gitdir: ${"./".repeat(2100)}../.git/modules/sub\n`,
		};
		mkdirSync(join(repo, "sub", "\ufffd"));

		for (const [shape, text] of Object.entries(shapes)) {
			writeFileSync(join(repo, "sub", ".git"), text);
			expect(gitRun(repo, ["status"], fenced()), shape).toMatchObject({
				refused: expect.stringContaining("a repository of its own at sub,"),
			});
		}
		writeFileSync(join(repo, "sub", ".git"), "gitdir: ../.git/modules/sub\n");
		expect(gitRun(repo, ["status"], fenced()), "as git writes it").toEqual({
			args: [...GIVEN, "status"],
		});
	});

	it("has its own index read, since git goes on down", async () => {
		await submodule(repo, "sub");
		await planted(join(repo, "sub", "deep"));
		await git(join(repo, "sub"), "add", "deep");

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			refused: expect.stringContaining("a repository of its own at sub/deep,"),
		});
	});
});

// `describe --dirty` and a stash of the working tree take neither the
// option nor a pathspec, and a `.gitmodules` outranks the setting.
describe("a git that enters every submodule whatever it is told", () => {
	it("isn't run where a submodule's folder stands empty", async () => {
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		rmSync(join(repo, "inner"), { recursive: true });

		for (const args of [
			["describe", "--dirty"],
			["describe", "--always", "--broken=-b"],
			["stash"],
			["stash", "push", "-m", "kept"],
			["-C", repo, "stash", "pop"],
			// Council 000005 on #2673 (F4, F5, F18, F22): read as git reads
			// them, where each of these once ran.
			["stash", "-m", "list"],
			["stash", "--", "list"],
			["describe", "--di"],
			["describe", "--always", "--br"],
			["--config-env", "a.b=HOME", "describe", "--dirty"],
			["--attr-source", "HEAD", "stash"],
			["rebase", "--autostash", "main"],
			["pull", "--rebase", "--autost"],
			["merge", "--autostash", "main"],
		]) {
			expect(gitRun(repo, args, fenced()), args.join(" ")).toEqual({
				top: repo,
				refused: expect.stringContaining("enters every submodule"),
			});
		}
		for (const args of [
			["describe", "--tags"],
			["stash", "list"],
			["stash", "show", "-p"],
			["commit", "--au=A <a@b>", "-m", "m"],
			["rebase", "--abort"],
		]) {
			expect(gitRun(repo, args, fenced()), args.join(" ")).toHaveProperty(
				"args",
			);
		}
	});

	// Lab, git 2.56.1: a rebase under the person's own
	// `rebase.autoStash = true` ran a planted filter there, and stayed
	// out with the setting given off.
	it("is told to stash no working tree first where one stands empty", async () => {
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");
		rmSync(join(repo, "inner"), { recursive: true });

		expect(gitRun(repo, ["rebase", "main"], fenced())).toEqual({
			args: [...HOLLOW, "rebase", "main"],
		});
	});

	// Council 000013 on #2683 (F4, F13, F24), lab 21: a stash made
	// before a merge or a rebase comes back when that ends, whatever
	// git is told then: a commit under pi's own words ran a planted
	// filter.
	it.each([
		"MERGE_AUTOSTASH",
		"rebase-merge/autostash",
		"rebase-apply/autostash",
	])(
		"isn't run while a stash waits at %s where one stands empty",
		async (at) => {
			await planted(join(repo, "inner"));
			await git(repo, "add", "inner");
			rmSync(join(repo, "inner"), { recursive: true });
			const commit = ["commit", "--allow-empty", "-m", "m"];
			const before = gitRun(repo, commit, fenced());
			mkdirSync(join(repo, ".git", at, ".."), { recursive: true });
			writeFileSync(join(repo, ".git", at), "0".repeat(40));

			const waiting = gitRun(repo, commit, fenced());

			expect(before, "no stash waiting").toEqual({
				args: [...HOLLOW, ...commit],
			});
			expect(waiting, "a stash waiting").toEqual({
				top: repo,
				curable: true,
				refused: expect.stringContaining(
					"a stash that waits in its git folder",
				),
			});
		},
	);

	it("runs with a stash waiting where no folder stands empty", () => {
		writeFileSync(join(repo, ".git", "MERGE_AUTOSTASH"), "0".repeat(40));

		expect(gitRun(repo, ["commit", "-m", "m"], fenced())).toEqual({
			args: [...ALONE, "commit", "-m", "m"],
		});
	});

	it("runs where none does", () => {
		for (const args of [["describe", "--dirty"], ["stash"]]) {
			expect(gitRun(repo, args, fenced()), args.join(" ")).toEqual({
				args: [...ALONE, ...args],
			});
		}
	});

	// A caller's own `--ignore-submodules=none` came after pi's, and git
	// takes the last one said.
	it("isn't made of a status by a caller's own word on submodules", () => {
		expect(
			gitRun(
				repo,
				["status", "--porcelain", "--ignore-submodules=none", "--", "a"],
				fenced(),
			),
		).toEqual({
			args: [...ALONE, ...STATUS, "--porcelain", "--", "a"],
		});
	});

	// Council 000005 on #2673 (F21): git takes one cut short, and a
	// status takes it turned off, and each came after pi's and won.
	it("isn't made of one by the word cut short or turned off", () => {
		for (const word of [
			"--ignore-sub=none",
			"--ignore-s=none",
			"--ignore-=none",
			"--no-ignore-submodules",
		]) {
			expect(gitRun(repo, ["status", word], fenced()), word).toEqual({
				args: [...ALONE, ...STATUS],
			});
		}
		expect(
			gitRun(repo, ["diff", "--ignore-space-change"], fenced()),
			"another option that starts alike is the caller's to give",
		).toEqual({
			args: [
				...ALONE,
				"diff",
				"--ignore-submodules=dirty",
				"--ignore-space-change",
			],
		});
	});
});

describe("the reading of an index's gitlinks", () => {
	/** A listing that counts how often it is asked, answering `links`. */
	function counted(links: readonly string[] | undefined): {
		list: Gitlinks;
		asked: () => number;
	} {
		let asked = 0;
		return {
			list: () => {
				asked++;
				return links;
			},
			asked: () => asked,
		};
	}

	const outer = () => ({
		top: repo,
		gitDir: join(repo, ".git"),
		naming: [`--git-dir=${join(repo, ".git")}`],
	});

	/** A clock past the tick the fixture's index was written in. */
	const later = () => Date.now() + 1_000;

	/**
	 * Whether a large index's listing is kept in the run's folder: only
	 * on a filesystem where a write-out tells, so elsewhere, a Mac's
	 * among them, none is read ahead (council 000013 on #2683, F1, F12,
	 * F32).
	 */
	const keepsLarge = writeOutTells(tmpdir());

	it("is made again only once the index has changed", async () => {
		const { list, asked } = counted([]);

		nestedGits(outer(), list, later);
		nestedGits(outer(), list, later);
		expect(asked(), "an index left alone").toBe(1);

		writeFileSync(join(repo, "new"), "new\n");
		await git(repo, "add", "new");
		nestedGits(outer(), list, later);
		expect(asked(), "an index written").toBe(2);
	});

	// Council 000002 on #2670 (F9): a file written twice in one tick of
	// its clock, in place and to the same size, keeps its stamp.
	it("isn't kept under a stamp its clock hasn't ticked past", () => {
		const { list, asked } = counted([]);
		const written = statSync(join(repo, ".git", "index")).ctimeMs;

		nestedGits(outer(), list, () => written + 50);
		nestedGits(outer(), list, () => written + 50);

		expect(asked()).toBe(2);
	});

	// Council 000002 on #2670: a split index keeps its entries elsewhere.
	it("is made every time where the index is split", () => {
		const { list, asked } = counted([]);
		writeFileSync(join(repo, ".git", "sharedindex.0000"), "");

		nestedGits(outer(), list);
		nestedGits(outer(), list);

		expect(asked()).toBe(2);
	});

	// Council 000002 on #2670 (F5, F26, F33): the listing ran on pi's one
	// loop, seconds at a time for an index as large as World's.
	it.skipIf(!keepsLarge)(
		"is kept by a reading made ahead, off pi's loop",
		async () => {
			await planted(join(repo, "inner"));
			await git(repo, "add", "inner");
			rmSync(join(repo, "inner"), { recursive: true });
			swollenIndex(repo);
			const { list, asked } = counted(undefined);
			const { gitDir, naming } = outer();

			expect(await keptAhead(gitDir, naming), "kept").toBe(true);

			expect(nestedGits(outer(), list, later)).toEqual({
				entered: false,
				empty: ["inner"],
				unfilled: true,
				holding: [],
			});
			expect(asked(), "listings the look made itself").toBe(0);
		},
	);

	// Council 000006 on #2675 (F8, F9): told by the loop itself, which a
	// listing made on it holds for as long as the listing takes.
	it.skipIf(!keepsLarge)(
		"leaves pi's loop free while a large index is listed for a git pi runs",
		async () => {
			swollenIndex(repo);
			const slow = slowListing(home, 400);
			try {
				// A git that leaves the index as it stands, as a status wouldn't.
				const answers = await answeredDuring(
					() => pis(repo, fenced(), "rev-parse", "HEAD"),
					slow.listing,
				);

				expect(slow.listings(), "listings made").toBe(1);
				expect(
					answers,
					"times the loop answered while the listing was made",
				).toBeGreaterThan(0);
			} finally {
				slow.restore();
			}
		},
	);

	// F2, F22: gits asked together each listed the same index.
	it.skipIf(!keepsLarge)("is made once for gits asked together", async () => {
		swollenIndex(repo);
		const slow = slowListing(home, 100);
		const { gitDir, naming } = outer();
		try {
			const kept = await Promise.all([
				keptAhead(gitDir, naming),
				keptAhead(gitDir, naming),
			]);

			expect(kept, "each kept").toEqual([true, true]);
			expect(slow.listings(), "listings made").toBe(1);
		} finally {
			slow.restore();
		}
	});

	// F4, F13, F23: a git that followed an index write waited 120 ms
	// whatever the index's size, more than a small one takes to list.
	it("is left to the look where the index is small", async () => {
		const slow = slowListing(home, 0);
		const { gitDir, naming } = outer();
		try {
			expect(await keptAhead(gitDir, naming), "kept ahead").toBe(false);
			expect(slow.listings(), "listings made ahead").toBe(0);
		} finally {
			slow.restore();
		}
	});

	it("is left to the look where the index is split", async () => {
		swollenIndex(repo);
		writeFileSync(join(repo, ".git", "sharedindex.0000"), "");
		const { gitDir, naming } = outer();

		expect(await keptAhead(gitDir, naming), "kept ahead").toBe(false);
	});

	it("leaves each folder to be looked at every time", async () => {
		const { list, asked } = counted(["inner"]);

		expect(nestedGits(outer(), list, later), "nothing there yet").toEqual({
			entered: false,
			empty: ["inner"],
			unfilled: true,
			holding: [],
		});
		mkdirSync(join(repo, "inner", ".git"), { recursive: true });

		expect(
			nestedGits(outer(), list, later),
			"a .git put there since",
		).toMatchObject({
			refused: expect.stringContaining("at inner,"),
		});
		expect(asked()).toBe(1);
	});

	it("stops git where it can't be made", () => {
		expect(nestedGits(outer(), () => undefined)).toEqual({
			refused: expect.stringContaining("couldn't be read"),
		});
	});
});
