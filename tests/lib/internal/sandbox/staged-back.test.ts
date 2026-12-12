/**
 * A git of pi's that stages a repository a sandboxed command made in
 * the working folder has it taken out of the index again, and is
 * answered as refused. Real git throughout: what is judged is what the
 * index names once pi's git has ended, against what it named before.
 *
 * Long because every case stages in the one tree made before it and
 * asks real git what its index names, the stand-in gits among them,
 * so a split would copy that ground.
 */
import { execFileSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Exec, spawnExec } from "../../../../lib/core/exec/index.ts";
import { errnoOf } from "../../../../lib/internal/files/errno.ts";
import {
	lookedBehind,
	type Staging,
} from "../../../../lib/internal/sandbox/staged-back.ts";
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
	// What git says is matched below, so it says it untranslated.
	vi.stubEnv("LC_ALL", "C");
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

/**
 * Puts a stand-in for git first on the path: a shell script that runs
 * `first` and then the real git with the words it was given. Answers
 * the folder it stands in, which `first` reads as `$here`.
 */
function standIn(first: string): string {
	const bin = join(home, "bin");
	mkdirSync(bin);
	writeFileSync(
		join(bin, "real"),
		execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim(),
	);
	writeFileSync(
		join(bin, "git"),
		`#!/bin/sh\nhere=$(dirname "$0")\n${first}\nexec "$(cat "$here/real")" "$@"\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
	return bin;
}

/** What the guard's look reads of `cut` for an add of pi's, before it runs. */
function readForAdd(): Staging {
	const run = gitRun(cut, ["add", "--all"], fenced());
	const staging = "refused" in run ? undefined : run.staged;
	if (staging === undefined) throw new Error("the add wasn't let run");
	return staging;
}

/** Stages a submodule at `path` by hand, over a folder standing empty. */
async function namedBefore(path: string): Promise<void> {
	mkdirSync(join(cut, path));
	const head = await git(template, "rev-parse", "HEAD");
	await git(
		cut,
		...["update-index", "--add", "--cacheinfo", `160000,${head},${path}`],
	);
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
	// ISXEG8's run on the desktop, 3 December: `work` record staged one
	// a strict session had put in its tree, and a `git status` typed
	// there afterwards ran the filter planted in it.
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
		// Where pi's git runs once the person stages one (round 000006 on
		// #2708, F18).
		expect(ran.stderr).toContain(
			"pi's git stages no submodule, and runs where one is staged only if the sandbox keeps that submodule's git folder.",
		);
		// Git ended well, and its warning names the repository: pi's words
		// stand alone (round 000003 on #2703, F5, F9).
		expect(
			ran.stderr.startsWith(`${cut} holds a repository`),
			"pi's words come first",
		).toBe(true);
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
			if (errnoOf(error) !== "EILSEQ") throw error;
			skip("this file system takes no name that isn't text");
		}

		const ran = await pis("add", "--all");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"at a folder whose name isn't plain enough to say here, which this add",
		);
		expect(await staged()).not.toMatch(SUBMODULE);
	});

	// Round 000003 on #2703 (F14): a newline in a name reaches pi as a
	// NUL, and given back so git would take out the names either side.
	it("is taken out where its name holds a newline, and nothing beside it", async () => {
		made("new\nline");
		writeFileSync(join(cut, "new"), "a file\n");
		writeFileSync(join(cut, "line"), "a file\n");

		const ran = await pis("add", "--all");
		const index = await git(cut, "ls-files", "--stage", "-z");

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(index).not.toMatch(/(^|\0)160000 /);
		expect(index, "the file named as its first line").toMatch(/\tnew\0/);
		expect(index, "the file named as its second").toMatch(/\tline(\0|$)/);
	});

	// F1, F8, F20: read with the mark left out, it was the name of a
	// submodule the index named already, and stayed.
	it("is taken out where its name is one the index named, behind a byte-order mark", async () => {
		await namedBefore("sub");
		made("\ufeffsub");

		const ran = await pis("add", "--all");
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("whose name isn't plain enough to say here");
		expect(index.match(/^160000 /gm), "submodules the index names").toEqual([
			"160000 ",
		]);
		expect(index, "the one named before").toMatch(/^160000 .*\tsub$/m);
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
		// The repository may be gone by then (round 000007 on #2710, F2,
		// F15).
		expect(next.stderr).toContain(
			"index named a submodule at inner that this add, or one of pi's before it that pi couldn't look behind to the end, staged there",
		);
		expect(next.stderr).toContain(
			"Where no repository stands there any more, ask again to stage what the folder holds. Where one does: If this session didn't make",
		);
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
		// Each git that would take it out leaves a line (F13), and the
		// first makes the link as it starts, past pi's look before it: no
		// clock says when (round 000004 on #2705, F5, F8, F26).
		const bin = standIn(
			`for word; do [ "$word" = update-index ] && { echo tried >> "$here/tries"; ln -s "$here" '${link}'; }; done`,
		);

		const ran = await pisThen(
			() => writeFileSync(join(own, "index.lock"), ""),
			"add",
			"--all",
		);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`what it staged couldn't be looked at once it ended. ${link} is a link`,
		);
		expect(
			readFileSync(join(bin, "tries"), "utf8"),
			"gits started to take it out",
		).toBe("tried\n");
	});

	// Round 000003 on #2703 (F4, F15, F30): each said as what it was.
	it.each([
		[
			"takes nothing out and ends well",
			'for word; do [ "$word" = update-index ] && exit 0; done',
			"git ended as though it had, and the index names each still",
		],
		[
			"fails and says nothing",
			'for word; do [ "$word" = update-index ] && exit 1; done',
			"git said nothing of why",
		],
		[
			"fails with words that aren't plain",
			"for word; do [ \"$word\" = update-index ] && { echo 'run `this`' >&2; exit 1; }; done",
			"git's own words on it aren't plain enough to say here",
		],
		[
			"takes it out, where no git lists the index after it",
			'[ -e "$here/taken" ] && for word; do [ "$word" = ls-files ] && exit 2; done; for word; do [ "$word" = update-index ] && : > "$here/taken"; done',
			"git ended as though it had, and the index couldn't be listed again to see",
		],
	])(
		"isn't said to be taken out by a git that %s",
		async (_does, first, why) => {
			made("inner");
			standIn(first);

			const ran = await pis("add", "--all");

			expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
			expect(ran.stderr).toContain(
				`pi couldn't take each out of the index again (${why})`,
			);
			expect(ran.stderr).toContain("pi looks behind its next add there");
			// Nothing asks for a staging pi's next add would undo (round
			// 000005 on #2706, F2, F13, F22).
			expect(ran.stderr).toMatch(
				/While the index names each and a repository stands there whose git folder the sandbox doesn't keep, pi's git is refused there\. If this session didn't make that repository, leave it as it is and tell the person pi found it there and what the index names: taking the folder out of the index \(`git rm --cached`\) leaves the folder itself as it is, and is this session's to do where its own git can write the index\. If a command of this session's made it, remove the \.git there and ask again: pi takes it out of the index behind its next add there or, where pi has been loaded again since, at `git rm --cached -f` of it\./,
			);
		},
	);

	// F27: two at once each read what the other was about to write.
	it("is looked behind by one git at a time", async () => {
		const staging = readForAdd();
		made("inner");
		await git(cut, "add", "inner");

		const behind = await Promise.all([
			lookedBehind(staging),
			lookedBehind(staging),
		]);

		expect(behind.map((each) => each.kind)).toEqual(["taken", "none"]);
	});

	// Round 000004 on #2705 (F3, F19, F24): a look that threw ended,
	// unrun, every look that waited behind it.
	it("is looked behind though the look before it there could start no git", async () => {
		const staging = readForAdd();
		made("inner");
		await git(cut, "add", "inner");

		const behind = await Promise.all([
			// No program is started with a NUL among its words.
			lookedBehind({ ...staging, naming: ["\0"] }),
			lookedBehind(staging),
		]);

		expect(behind.map((each) => each.kind)).toEqual(["unread", "taken"]);
	});

	// Round 000004 on #2705 (F23, F25) and 85PKB2's gate on it: a git
	// told to end takes its lock with it, and one that won't is ended
	// with all it started, so no later look there waits on it.
	// It is tried once, and what it started has ended with it (round
	// 000005 on #2706, F4, F10, F12, F23, F24): the stand-in has a
	// second and a half to set its trap, which any time long enough does.
	it.each([
		["ends when told", `trap ': > "$here/told"; exit 143' TERM`, true],
		["doesn't end when told", "trap '' TERM", false],
	])(
		"is left, and said to be, where a git that takes too long %s",
		async (_does, trap, told) => {
			const staging = readForAdd();
			made("inner");
			await git(cut, "add", "inner");
			// What it starts leaves a mark every tenth of a second it lives.
			const bin = standIn(
				`for word; do [ "$word" = update-index ] && { echo tried >> "$here/tries"; ${trap}; while :; do echo . >> "$here/alive"; sleep 0.1; done & wait; }; done`,
			);
			const marks = () => statSync(join(bin, "alive")).size;

			const behind = await lookedBehind(staging, { taking: 1500, ending: 200 });
			// Made to end, it has gone a moment after the look says so.
			await wait(300);
			const left = marks();
			// Any time longer than it takes to leave a mark.
			await wait(500);

			expect(behind).toMatchObject({ kind: "left", why: "ended" });
			expect(existsSync(join(bin, "told")), "git heard it was to end").toBe(
				told,
			);
			expect(
				readFileSync(join(bin, "tries"), "utf8"),
				"gits started to take it out",
			).toBe("tried\n");
			expect(marks(), "marks once what it started was ended").toBe(left);
		},
	);

	// Round 000006 on #2708 (F1, F4, F10, F15): what those words say of
	// pi's next git there is what it does.
	it("has pi's next add refused while it stands, and taken out by the one after its .git has gone", async () => {
		made("inner");
		standIn('for word; do [ "$word" = update-index ] && exit 0; done');
		await pis("add", "--all");
		vi.unstubAllEnvs();

		const standing = await pis("add", "--all");
		rmSync(join(cut, "inner", ".git"), { recursive: true });
		const gone = await pis("add", "--all");

		expect(standing.code, standing.stderr).toBe(GIT_REFUSED);
		expect(standing.stderr).toContain("in a folder its index names");
		expect(gone.code, gone.stderr).toBe(GIT_REFUSED);
		expect(gone.stderr).toContain(
			"index named a submodule at inner that this add, or one of pi's before it",
		);
		expect(gone.stderr).toContain("pi took each out of the index again");
		expect(await staged(), "the index behind it").not.toMatch(SUBMODULE);
	});

	// Round 000007 on #2710 (F3, F9, F18, F20): a pi loaded again owes no
	// look, and what its words name instead takes the folder out.
	it("is taken out by pi's rm of it from the index, once its .git has gone", async () => {
		made("inner");
		standIn('for word; do [ "$word" = update-index ] && exit 0; done');
		await pis("add", "--all");
		vi.unstubAllEnvs();
		rmSync(join(cut, "inner", ".git"), { recursive: true });

		const ran = await pis("rm", "--cached", "-f", "inner");

		expect(ran.code, ran.stderr).toBe(0);
		expect(await staged(), "the index behind it").not.toMatch(SUBMODULE);
	});

	// Round 000007 on #2710 (F4, F17, F21): where the sandbox keeps its
	// git folder pi's git runs, and its next add takes it out.
	it("has pi's next add run and take it out where the sandbox keeps its git folder", async () => {
		const kept = join(repo, ".git", "modules", "kept");
		mkdirSync(join(repo, ".git", "modules"));
		await git(cut, "init", "-q", `--separate-git-dir=${kept}`, "kept");
		await git(
			join(cut, "kept"),
			...["-c", "user.name=kept", "-c", "user.email=kept@example.com"],
			...["commit", "-q", "--allow-empty", "-m", "kept"],
		);
		standIn('for word; do [ "$word" = update-index ] && exit 0; done');
		const left = await pis("add", "--all");
		vi.unstubAllEnvs();

		const next = await pis("add", "--all");

		expect(left.stderr).toContain("pi couldn't take each out");
		expect(next.stderr).toContain("pi took each out of the index again");
		expect(await staged(), "the index behind it").not.toMatch(SUBMODULE);
	});

	// Round 000006 on #2708 (F8, F16): the index says, not how git ended.
	it("is said to be taken out where the git pi ended had written the index", async () => {
		const staging = readForAdd();
		made("inner");
		await git(cut, "add", "inner");
		standIn(
			'for word; do [ "$word" = update-index ] && { "$(cat "$here/real")" "$@"; sleep 30; }; done',
		);

		// Long enough for the real git to write the index on a busy run.
		const behind = await lookedBehind(staging, { taking: 2500, ending: 200 });

		expect(behind).toMatchObject({ kind: "taken", names: ["inner"] });
		expect(await staged(), "the index").not.toMatch(SUBMODULE);
	});

	// Round 000004 on #2705 (F4, F7, F27): whatever locale pi runs in.
	it("is taken out by a git told to say what it says untranslated", async () => {
		made("inner");
		vi.stubEnv("LC_ALL", "de_DE.UTF-8");
		const bin = standIn(
			'for word; do [ "$word" = update-index ] && echo "$LC_ALL" > "$here/locale"; done',
		);

		const ran = await pis("add", "--all");

		expect(ran.stderr).toContain("pi took each out of the index again");
		expect(readFileSync(join(bin, "locale"), "utf8")).toBe("C\n");
	});

	// Round 000004 on #2705 (F30) and 000005 on #2706 (F3, F11, F17,
	// F25): git's other name for add, held to all an add is.
	it("is taken out behind a git asked to stage by add's other name", async () => {
		const asAdd = gitRun(cut, ["add", "--all"], fenced());
		const asStage = gitRun(cut, ["stage", "--all"], fenced());
		made("inner");

		const ran = await pis("stage", "--all");

		expect(asStage, "what the guard makes of it").toEqual(asAdd);
		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at inner, which this add staged");
		expect(await staged(), "the index").not.toMatch(SUBMODULE);
	});

	// F23: git's words can quote the name pi won't say.
	it("says none of git's own words where the name isn't one pi says", async () => {
		made("run `this`; now");

		const ran = await pisThen(
			() => writeFileSync(join(own, "index.lock"), ""),
			"add",
			"--all",
		);

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			"(git's own words on it aren't said here, since they may hold that name)",
		);
		expect(ran.stderr).not.toContain("Unable to create");
	});

	// F6, F12: an index nobody could list behind the add, and the names
	// kept for it spent once a look behind finishes.
	it("is taken out behind pi's next add where the index couldn't be listed, and nothing after that", async () => {
		made("inner");
		const bin = standIn(
			'[ -e "$here/unlisted" ] && for word; do [ "$word" = ls-files ] && exit 2; done',
		);

		const ran = await pisThen(
			() => writeFileSync(join(bin, "unlisted"), ""),
			"add",
			"--all",
		);
		rmSync(join(bin, "unlisted"));
		const left = await staged();
		// Hidden, so the guard lets the next add run.
		renameSync(join(cut, "inner", ".git"), join(cut, "inner", "aside"));
		const next = await pis("add", "--all");
		await namedBefore("sub");
		const last = await pis("add", "--all");
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain(
			`This add ran, but ${cut}'s index couldn't be listed once it ended`,
		);
		expect(left, "the index behind the add nobody looked behind").toMatch(
			SUBMODULE,
		);
		expect(next.code, next.stderr).toBe(GIT_REFUSED);
		expect(next.stderr).toContain(
			"index named a submodule at inner that this add, or one of pi's before it",
		);
		expect(last.code, last.stderr).toBe(0);
		expect(index.match(/^160000 .*$/gm), "submodules the index names").toEqual([
			expect.stringMatching(/\tsub$/),
		]);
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
		await namedBefore("sub");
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

	// Round 000003 on #2703 (F10, F21): a command writes a .git file
	// that names a git folder the fence keeps, and swaps its own
	// repository in once pi has looked. So pi's git stages no submodule,
	// and one the person staged stays.
	it("is taken out where it reads as a submodule the fence keeps, which only the person stages", async () => {
		const kept = join(repo, ".git", "modules", "kept");
		mkdirSync(join(repo, ".git", "modules"));
		await git(cut, "init", "-q", `--separate-git-dir=${kept}`, "kept");
		await git(
			join(cut, "kept"),
			...["-c", "user.name=kept", "-c", "user.email=kept@example.com"],
			...["commit", "-q", "--allow-empty", "-m", "kept"],
		);

		const ran = await pis("add", "--all");
		const taken = await staged();
		await git(cut, "add", "kept");
		// What the index names is read from its own, not from the one of
		// a submodule the guard's look reads after it.
		await namedBefore("sub");
		const next = await pis("add", "--all");
		const index = await staged();

		expect(ran.code, ran.stderr).toBe(GIT_REFUSED);
		expect(ran.stderr).toContain("at kept, which this add staged");
		// A repository the session didn't make is left and told to the
		// person, before the cure that would undo a submodule of theirs,
		// and nobody is asked to stage it (round 000004 on #2705, F1, F18,
		// F29; round 000005 on #2706, F18).
		expect(ran.stderr).toMatch(
			/If this session didn't make that repository, leave it as it is and tell the person[\s\S]*If a command of this session's made it, remove the \.git there/,
		);
		expect(ran.stderr).not.toContain("git add");
		expect(taken, "the index behind pi's add").not.toMatch(SUBMODULE);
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
