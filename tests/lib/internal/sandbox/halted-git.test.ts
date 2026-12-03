/**
 * pi's git outside the sandbox carries a halted rebase on only from
 * what git itself keeps for steps that run nothing, where the git
 * folder is a sandboxed command's to write. Real git throughout: what
 * is judged is whether a planted program starts.
 */
import { spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../../../lib/internal/priority/halted-git.sh";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import { createGitRebaser } from "../../../../lib/core/work/rebase.ts";
import {
	type GitRules,
	type GitRun,
	gitRun,
	guardedExec,
	heldGit,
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
/** A worktree of it where the work tool cuts them, halted in a rebase. */
let cut: string;
/** That worktree's own git folder, which its session writes. */
let own: string;

/** Halts a rebase in `folder` on its first of two picks. */
async function halt(folder: string): Promise<void> {
	writeFileSync(join(folder, "f"), "side\n");
	await git(folder, "add", "f");
	await git(folder, "commit", "-q", "-m", "side");
	const side = await git(folder, "rev-parse", "HEAD");
	await git(folder, "checkout", "-q", "--detach", "HEAD~1");
	writeFileSync(join(folder, "f"), "main\n");
	await git(folder, "add", "f");
	await git(folder, "commit", "-q", "-m", "main");
	writeFileSync(join(folder, "g"), "two\n");
	await git(folder, "add", "g");
	await git(folder, "commit", "-q", "-m", "two");
	await git(folder, "rebase", side).catch(() => undefined);
}

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "halted-git-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("halted-git");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	cut = join(trees, "t");
	await git(repo, "worktree", "add", "-q", "--detach", cut);
	own = join(repo, ".git", "worktrees", "t");
	await halt(cut);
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

/** Whether the planted program ran. */
const ran = () => existsSync(join(home, "ran"));

/** The conflict settled, as a session settles one before it resumes. */
async function settled(folder = cut): Promise<void> {
	writeFileSync(join(folder, "f"), "settled\n");
	await git(folder, "add", "f");
}

/** Runs git in `folder` as pi would, with `args` as the guard answered them. */
function runs(folder: string, args: readonly string[]): number | null {
	return spawnSync(
		"git",
		["-c", "core.editor=true", "-c", "sequence.editor=true", ...args],
		{
			cwd: folder,
			env: {
				...withoutGitSettings(process.env),
				GIT_CONFIG_GLOBAL: "/dev/null",
				GIT_CONFIG_NOSYSTEM: "1",
			},
		},
	).status;
}

/** What the guard says of a git it won't run on the rebase kept in the tree. */
const refused = (why: string) => ({
	top: cut,
	curable: true,
	refused: expect.stringContaining(why),
});

describe("a halted rebase kept where a sandboxed command writes", () => {
	it("is carried on where its steps are the ones git wrote", async () => {
		await settled();
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		expect(run, "the guard's answer").toHaveProperty("args");
		expect(runs(cut, "args" in run ? run.args : []), "git's exit").toBe(0);
		expect(existsSync(join(own, "rebase-merge")), "still halted").toBe(false);
	});

	// Lab 23 on git 2.56.1; council 000014 on #2683 (F47, F61): git ran
	// each of these outside the sandbox on `--continue` and on `--skip`.
	it("isn't carried on past a step that runs a program", async () => {
		const program = join(home, "planted.sh");
		writeFileSync(program, `#!/bin/sh\ntouch '${join(home, "ran")}'\n`);
		chmodSync(program, 0o755);
		appendFileSync(
			join(own, "rebase-merge", "git-rebase-todo"),
			`exec ${program}\n`,
		);
		await settled();

		const answers = [
			["rebase", "--continue"],
			["rebase", "--skip"],
			["rebase", "--cont"],
		].map((words) => gitRun(cut, words, fenced()));
		const plain = runs(cut, ["rebase", "--continue"]);

		for (const answer of answers) {
			expect(answer).toEqual(refused("line 2 of its steps isn't a pick"));
		}
		expect(plain, "git's exit, told nothing").toBe(0);
		expect(ran(), "a git told nothing, which the case rests on").toBe(true);
	});

	it("is resumed by the work tool only so, which says why not in the guard's words", async () => {
		const rebaser = createGitRebaser({
			exec: guardedExec(spawnExec(), fenced),
		});
		const program = join(home, "planted.sh");
		writeFileSync(program, `#!/bin/sh\ntouch '${join(home, "ran")}'\n`);
		chmodSync(program, 0o755);
		const steps = join(own, "rebase-merge", "git-rebase-todo");
		const written = readFileSync(steps);
		appendFileSync(steps, `exec ${program}\n`);
		await settled();

		const held = await rebaser.resume(cut);
		writeFileSync(steps, written);
		const carried = await rebaser.resume(cut);

		expect(held).toEqual({
			kind: "refused",
			reason: expect.stringContaining("line 2 of its steps isn't a pick"),
		});
		expect(ran(), "the planted program ran").toBe(false);
		expect(carried, "with the steps as git wrote them").toMatchObject({
			kind: "replayed",
		});
	});

	it.each([
		["a step cut short to x", "x true\n"],
		["a step set in from the margin", "  \texec true\n"],
		["a step git knows no word for", "run true\n"],
		["a step that has git start an editor", `reword ${"0".repeat(40)}\n`],
		// 85PKB2 [992fe7ee]: it moved a branch above the tree.
		["a step that moves another branch", "update-ref refs/heads/keep\n"],
	])("isn't carried on past %s", (_what, line) => {
		appendFileSync(join(own, "rebase-merge", "git-rebase-todo"), line);

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toEqual(
			refused("line 2 of its steps isn't a pick"),
		);
	});

	it("isn't carried on by a strategy named for it, which git runs as a program", async () => {
		mkdirSync(join(cut, "git-merge-x"));
		writeFileSync(
			join(cut, "evil"),
			`#!/bin/sh\ntouch '${join(home, "ran")}'\nexit 1\n`,
		);
		chmodSync(join(cut, "evil"), 0o755);
		writeFileSync(join(own, "rebase-merge", "strategy"), "x/../evil");
		await settled();

		const answer = gitRun(cut, ["rebase", "--continue"], fenced());
		runs(cut, ["rebase", "--continue"]);

		expect(answer).toEqual(refused("names a merge strategy (`strategy`)"));
		expect(ran(), "a git told nothing, which the case rests on").toBe(true);
	});

	it.each([
		["strategy_opts", "--ours", "names a merge strategy (`strategy_opts`)"],
		["autostash", "0".repeat(40), "keeps a stash to bring back"],
		["gpg_sign_opt", "-S/tmp/a-key\n", "a key of its own to sign with"],
		// Council 000016 on #2688, F1: git takes the whole line.
		[
			"gpg_sign_opt",
			`-S${" ".repeat(5000)}a-key\n`,
			"a key of its own to sign with",
		],
		["update-refs", "refs/heads/keep\n", "moves branches other than"],
	])("isn't carried on where it keeps %s", (name, text, why) => {
		writeFileSync(join(own, "rebase-merge", name), text);

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toEqual(
			refused(why),
		);
	});

	it("is carried on where it signs with the person's own key", () => {
		writeFileSync(join(own, "rebase-merge", "gpg_sign_opt"), "-S\n");

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toHaveProperty(
			"args",
		);
	});

	it("isn't carried on where it is kept as a series of patches", () => {
		mkdirSync(join(own, "rebase-apply"));

		for (const word of ["--continue", "--skip", "--edit-todo"]) {
			expect(gitRun(cut, ["rebase", word], fenced()), word).toEqual(
				refused("a series of patches"),
			);
		}
	});

	it("isn't carried on where its steps are more than pi reads whole", () => {
		appendFileSync(
			join(own, "rebase-merge", "git-rebase-todo"),
			`${"# a line no rebase of pi's keeps\n".repeat(40_000)}exec true\n`,
		);

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toEqual(
			refused("aren't one plain file pi could read whole"),
		);
	});

	// The commonest halt of pi's own: on the last pick, no step left.
	it("is carried on where no step is left, or only lines git passes over", async () => {
		const steps = join(own, "rebase-merge", "git-rebase-todo");
		writeFileSync(steps, "");
		const empty = gitRun(cut, ["rebase", "--continue"], fenced());
		writeFileSync(steps, "\n# a comment\n  \t\nnoop\n");
		await settled();
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		expect(empty, "no step left").toHaveProperty("args");
		expect(run, "lines git passes over").toHaveProperty("args");
		expect(runs(cut, "args" in run ? run.args : []), "git's exit").toBe(0);
	});

	it("isn't carried on where its steps are no plain file", () => {
		const steps = join(own, "rebase-merge", "git-rebase-todo");
		rmSync(steps);
		mkdirSync(steps);

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toEqual(
			refused("aren't one plain file"),
		);
	});

	it("is given up whatever its steps say, unless it keeps a stash to bring back", () => {
		appendFileSync(join(own, "rebase-merge", "git-rebase-todo"), "exec true\n");
		const plain = gitRun(cut, ["rebase", "--abort"], fenced());
		writeFileSync(join(own, "rebase-merge", "autostash"), "0".repeat(40));
		const stashed = gitRun(cut, ["rebase", "--abort"], fenced());

		expect(plain, "steps that would run a program").toHaveProperty("args");
		expect(stashed, "a stash kept").toEqual(
			refused("keeps a stash to bring back"),
		);
	});

	it("isn't given up where a series of patches keeps the stash", () => {
		mkdirSync(join(own, "rebase-apply"));
		writeFileSync(join(own, "rebase-apply", "autostash"), "0".repeat(40));

		expect(gitRun(cut, ["rebase", "--abort"], fenced())).toEqual(
			refused("keeps a stash to bring back"),
		);
	});

	it("leaves a rebase that starts, and every other git, to run", () => {
		appendFileSync(join(own, "rebase-merge", "git-rebase-todo"), "exec true\n");

		for (const words of [
			["rebase", "main"],
			["status"],
			["commit", "-m", "m"],
		]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toHaveProperty(
				"args",
			);
		}
	});
});

describe("a series of picks, reverts or patches kept where a sandboxed command writes", () => {
	it("isn't carried on at all, since it keeps a strategy git runs as a program", () => {
		for (const words of [
			["cherry-pick", "--continue"],
			["cherry-pick", "--skip"],
			["revert", "--continue"],
			["am", "--resolved"],
			["am", "-r"],
			["am", "--skip"],
		]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toEqual(
				refused(`a halted ${words[0]} carries on from`),
			);
		}
	});

	it("is started, and given up, as asked", () => {
		for (const words of [
			["cherry-pick", "HEAD"],
			["cherry-pick", "--abort"],
			["revert", "HEAD"],
		]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toHaveProperty(
				"args",
			);
		}
	});
});

describe("a halted rebase kept in a room's repository, which every lane there writes", () => {
	it("isn't carried on past a step that runs a program", async () => {
		const room = join(home, "room");
		mkdirSync(join(room, "world.git", "objects"), { recursive: true });
		const world = join(room, "home", "world", "git");
		mkdirSync(world, { recursive: true });
		cpSync(template, world, { recursive: true });
		await halt(world);
		const onARoom = { ...fenced(), room };
		const before = gitRun(world, ["rebase", "--continue"], onARoom);
		appendFileSync(
			join(world, ".git", "rebase-merge", "git-rebase-todo"),
			"exec true\n",
		);

		expect(before, "with the steps as git wrote them").toHaveProperty("args");
		// 85PKB2's gate on #2691: a room's git is held to its settings and
		// to the rebase both, and each look is made again as its turn comes.
		expect(
			heldGit(() => onARoom)("git", ["-C", world, "rebase", "--abort"]),
			"through the look every git of pi's passes",
		).toMatchObject({
			settled: { git: join(world, ".git") },
			halted: { git: join(world, ".git"), print: "-" },
			// Council 000019 on #2693 (F16): and to its records holding no link.
			linkless: expect.arrayContaining([join(world, ".git", "logs")]),
		});
		expect(gitRun(world, ["rebase", "--continue"], onARoom)).toEqual({
			top: world,
			curable: true,
			refused: expect.stringContaining("line 2 of its steps isn't a pick"),
		});
	});
});

/** The script a queued git held to what a rebase kept runs behind. */
const HALTED = readFileSync(
	join(import.meta.dirname, "../../../../lib/internal/priority/halted-git.sh"),
	"utf8",
);

/**
 * How `HALTED` ends for a git held as `run` was, once its turn comes;
 * `command` runs in git's place where only the look is asked about.
 */
function later(
	run: GitRun,
	command?: readonly string[],
): { status: number | null; said: string } {
	if (!("args" in run) || run.halted === undefined) {
		return { status: null, said: "held to nothing" };
	}
	const { git: folder, print } = run.halted;
	const ended = spawnSync(
		"bash",
		[
			"-c",
			HALTED,
			"pi-halted-git",
			folder,
			print,
			...(command ?? ["git", "-c", "core.editor=true", ...run.args]),
		],
		{
			cwd: cut,
			encoding: "utf8",
			timeout: 20_000,
			env: {
				...withoutGitSettings(process.env),
				GIT_CONFIG_GLOBAL: "/dev/null",
				GIT_CONFIG_NOSYSTEM: "1",
			},
		},
	);
	return { status: ended.status, said: ended.stderr };
}

// Council 000016 on #2688 (F19, F26): a World rebase waits its turn in
// the machine's queue, minutes to hours after the guard's look.
describe("a git that waits its turn to carry a halted rebase on", () => {
	it("runs where what the rebase keeps is as it was read", async () => {
		await settled();
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		const ended = later(run);

		expect(ended.status, ended.said).toBe(0);
		expect(existsSync(join(own, "rebase-merge")), "still halted").toBe(false);
	});

	it("is held to what was read by the look every git of pi's passes", () => {
		const hold = heldGit(fenced)("git", ["-C", cut, "rebase", "--continue"]);

		expect(hold).toMatchObject({
			halted: { git: own, print: expect.stringMatching(/^[0-9a-f]{64}$/) },
		});
	});

	it("won't run once a step was written while it waited", async () => {
		const program = join(home, "planted.sh");
		writeFileSync(program, `#!/bin/sh\ntouch '${join(home, "ran")}'\n`);
		chmodSync(program, 0o755);
		await settled();
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		appendFileSync(
			join(own, "rebase-merge", "git-rebase-todo"),
			`exec ${program}\n`,
		);
		const ended = later(run);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain("its steps have changed");
		expect(ran(), "the planted program ran").toBe(false);
	});

	it.each([
		["strategy", "x/../evil", "it keeps rebase-merge/strategy"],
		["strategy_opts", "--ours", "it keeps rebase-merge/strategy_opts"],
		["update-refs", "refs/heads/keep\n", "it keeps rebase-merge/update-refs"],
		["autostash", "0".repeat(40), "it keeps a stash to bring back"],
		["gpg_sign_opt", "-S/tmp/a-key\n", "a key of its own to sign with"],
		// Council 000018 on #2691 (F1, F6, F13, F20): spaces went unread.
		["gpg_sign_opt", "-S      a-key\n", "a key of its own to sign with"],
		["gpg_sign_opt", "-S \n", "a key of its own to sign with"],
	])("won't run once %s was written while it waited", (name, text, why) => {
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		writeFileSync(join(own, "rebase-merge", name), text);
		const ended = later(run);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain(why);
	});

	// Council 000018 on #2691 (F2, F7, F15, F21): the look itself is run,
	// with a program that signs nothing in git's place.
	it.each(["-S\n", "-S"])(
		"passes its look where the rebase signs with the person's own key: %j",
		(text) => {
			writeFileSync(join(own, "rebase-merge", "gpg_sign_opt"), text);
			const run = gitRun(cut, ["rebase", "--continue"], fenced());

			const ended = later(run, ["true"]);

			expect(ended.status, ended.said).toBe(0);
		},
	);

	// 85PKB2's gate on #2691: the steps swapped for a link to their like.
	it("won't run once its steps were swapped for a link while it waited", () => {
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		const steps = join(own, "rebase-merge", "git-rebase-todo");
		cpSync(steps, join(home, "steps"));
		rmSync(steps);
		symlinkSync(join(home, "steps"), steps);
		const ended = later(run, ["true"]);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain("its steps are no plain file");
	});

	it("won't run once a rebase was put there while it waited", async () => {
		const aside = join(home, "aside");
		cpSync(join(own, "rebase-merge"), aside, { recursive: true });
		await git(cut, "rebase", "--abort");
		const run = gitRun(cut, ["rebase", "--continue"], fenced());

		cpSync(aside, join(own, "rebase-merge"), { recursive: true });
		const ended = later(run);

		expect("args" in run && run.halted, "held to no rebase").toEqual({
			git: own,
			print: "none",
		});
		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain("a rebase is part-way through there now");
	});

	it("won't give one up once a stash was written while it waited", () => {
		const run = gitRun(cut, ["rebase", "--abort"], fenced());

		writeFileSync(join(own, "rebase-merge", "autostash"), "0".repeat(40));
		const ended = later(run);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain("it keeps a stash to bring back");
	});

	it("is held to nothing where it neither carries a rebase on nor ends one", () => {
		for (const words of [
			["status"],
			["rebase", "main"],
			["commit", "-m", "m"],
		]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).not.toHaveProperty(
				"halted",
			);
		}
	});
});

// Council 000018 on #2691 (F4, F12, F17, F22): the work tool rebases a
// stack's branch where another branch points into what is rebased.
describe("a rebase started where the person's settings move a stack's other branches", () => {
	it("halts as one pi carries on when pi starts it, and as one it won't when git's own does", async () => {
		const stack = join(trees, "s");
		await git(repo, "worktree", "add", "-q", "-b", "low", stack);
		await git(repo, "config", "rebase.updateRefs", "true");
		const base = await git(stack, "rev-parse", "HEAD");
		const commit = async (file: string, text: string) => {
			writeFileSync(join(stack, file), `${text}\n`);
			await git(stack, "add", file);
			await git(stack, "commit", "-q", "-m", text);
		};
		await commit("f", "low");
		await git(stack, "checkout", "-q", "-b", "high");
		await commit("g", "high");
		await git(stack, "checkout", "-q", "-b", "onto", base);
		await commit("f", "onto");
		await git(stack, "checkout", "-q", "high");
		const kept = join(repo, ".git", "worktrees", "s", "rebase-merge");

		const start = gitRun(stack, ["rebase", "onto"], fenced());
		const pis = runs(stack, "args" in start ? start.args : ["refused"]);
		const moves = existsSync(join(kept, "update-refs"));
		const carried = gitRun(stack, ["rebase", "--continue"], fenced());
		const gaveUp = runs(stack, ["rebase", "--abort"]);
		const plain = runs(stack, ["rebase", "onto"]);
		const gits = gitRun(stack, ["rebase", "--continue"], fenced());

		expect(pis, "pi's rebase halted").toBe(1);
		expect(gaveUp, "pi's rebase given up").toBe(0);
		expect(plain, "git's own rebase halted").toBe(1);
		expect(moves, "pi's keeps other branches to move").toBe(false);
		expect(carried, "pi's own").toHaveProperty("args");
		expect(
			existsSync(join(kept, "update-refs")),
			"git's own keeps them, which the case rests on",
		).toBe(true);
		expect(gits, "git's own").toEqual({
			top: stack,
			curable: true,
			refused: expect.stringContaining("isn't a pick"),
		});
	});

	it("is left to those settings where the fence lets no command write", async () => {
		await git(cut, "rebase", "--abort");
		await git(repo, "config", "rebase.updateRefs", "true");

		const run = gitRun(repo, ["rebase", "main"], fenced());

		expect(run, "the guard's answer").toHaveProperty("args");
		expect("args" in run ? run.args : []).not.toContain(
			"rebase.updateRefs=false",
		);
	});
});

describe("a halted rebase kept where the fence lets no command write", () => {
	it("is carried on as it stands", async () => {
		await git(cut, "rebase", "--abort");
		await halt(repo);
		appendFileSync(
			join(repo, ".git", "rebase-merge", "git-rebase-todo"),
			"exec true\n",
		);

		const run = gitRun(repo, ["rebase", "--continue"], fenced());

		expect(run).toHaveProperty("args");
		expect(run, "and held to nothing while it waits").not.toHaveProperty(
			"halted",
		);
	});
});
