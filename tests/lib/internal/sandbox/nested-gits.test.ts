/**
 * pi's git outside the sandbox starts no git in a repository a command
 * made inside the one it runs in. Real git throughout: what is judged is
 * whether a planted program starts.
 */
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import {
	type Gitlinks,
	NOT_ENTERED,
	nestedGits,
} from "../../../../lib/internal/sandbox/nested-gits.ts";
import {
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

/** What a held git is given first where it enters no repository. */
const ALONE = ["-c", "core.fsmonitor=false", ...NOT_ENTERED];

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
		expect(ran(), "the planted program").toBe(false);
	});

	it("runs where the index names none, or the folder it names holds no git", async () => {
		await planted(join(repo, "inner"));

		expect(gitRun(repo, ["status"], fenced()), "not in the index").toEqual({
			args: [...ALONE, "status"],
		});

		await git(repo, "add", "inner");
		rmSync(join(repo, "inner", ".git"), { recursive: true });

		expect(gitRun(repo, ["status"], fenced()), "named, and empty").toEqual({
			args: [...ALONE, "status"],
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

	it("counts an index as unread where it names a folder git quotes", async () => {
		await planted(join(repo, 'in"ner'));
		await git(repo, "add", 'in"ner');

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			refused: expect.stringContaining("couldn't be read"),
		});
	});

	it("isn't entered by a git whose arguments pi made before it was there", async () => {
		const run = gitRun(repo, ["status"], fenced());
		if ("refused" in run) throw new Error(run.refused);
		await planted(join(repo, "inner"));
		await git(repo, "add", "inner");

		for (const command of ["status", "diff"]) {
			stale(join(repo, "inner"));
			spawnSync("git", [...run.args.slice(0, -1), command], { cwd: repo });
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
		if ("refused" in run) throw new Error(run.refused);
		renameSync(join(home, "held-back"), join(inner, ".git"));

		for (const cwd of [repo, join(repo, "below")]) {
			stale(inner);
			writeFileSync(join(repo, "new"), `${cwd}\n`);
			const added = spawnSync("git", [...run.args], { cwd });
			expect(added.status, String(added.stderr)).toBe(0);
		}

		expect(ran(), "the planted program").toBe(false);
		expect(
			await git(repo, "diff", "--cached", "--name-only"),
			"the rest is added as asked",
		).toBe("in ner\nnew");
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
			args: ["-c", "core.fsmonitor=false", "status"],
		});
	});

	it("isn't taken in a tree, whose own git folder its session writes", async () => {
		const cut = join(trees, "t");
		await git(repo, "worktree", "add", "-q", "--detach", cut);
		await submodule(cut, "sub");

		expect(gitRun(cut, ["status"], fenced())).toMatchObject({
			refused: expect.stringContaining("a repository of its own at sub,"),
		});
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

	it("has its own index read, since git goes on down", async () => {
		await submodule(repo, "sub");
		await planted(join(repo, "sub", "deep"));
		await git(join(repo, "sub"), "add", "deep");

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			refused: expect.stringContaining("a repository of its own at sub/deep,"),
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

	it("is made again only once the index has changed", async () => {
		const { list, asked } = counted([]);

		nestedGits(outer(), list);
		nestedGits(outer(), list);
		expect(asked(), "an index left alone").toBe(1);

		writeFileSync(join(repo, "new"), "new\n");
		await git(repo, "add", "new");
		nestedGits(outer(), list);
		expect(asked(), "an index written").toBe(2);
	});

	it("leaves each folder to be looked at every time", async () => {
		const { list, asked } = counted(["inner"]);

		expect(nestedGits(outer(), list), "nothing there yet").toEqual({
			entered: false,
			empty: ["inner"],
		});
		mkdirSync(join(repo, "inner", ".git"), { recursive: true });

		expect(nestedGits(outer(), list), "a .git put there since").toMatchObject({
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
