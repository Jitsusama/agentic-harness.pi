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
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import { createGitRebaser } from "../../../../lib/core/work/rebase.ts";
import {
	type GitRules,
	gitRun,
	guardedExec,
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
			expect(answer).toEqual(refused("step 2 of its steps isn't a pick"));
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
			reason: expect.stringContaining("step 2 of its steps isn't a pick"),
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
	])("isn't carried on past %s", (_what, line) => {
		appendFileSync(join(own, "rebase-merge", "git-rebase-todo"), line);

		expect(gitRun(cut, ["rebase", "--continue"], fenced())).toEqual(
			refused("step 2 of its steps isn't a pick"),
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
		expect(gitRun(world, ["rebase", "--continue"], onARoom)).toEqual({
			top: world,
			curable: true,
			refused: expect.stringContaining("step 2 of its steps isn't a pick"),
		});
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

		expect(gitRun(repo, ["rebase", "--continue"], fenced())).toHaveProperty(
			"args",
		);
	});
});
