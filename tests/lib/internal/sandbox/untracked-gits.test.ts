/**
 * pi's git outside the sandbox runs no add that would stage a
 * repository standing untracked in the working folder. Real git
 * throughout: what is read is what git itself would stage.
 */
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitRun } from "../../../../lib/internal/sandbox/tree-git.ts";
import { untracked } from "../../../../lib/internal/sandbox/untracked-gits.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let home: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "untracked-gits-home-")));
	template = await freshRepo("untracked-gits");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const fenced = () => ({ home, fenced: true, trees: join(home, "trees") });

/** Puts a repository with a commit at `path` in the working folder. */
function stands(path: string): void {
	mkdirSync(join(repo, path), { recursive: true });
	cpSync(template, join(repo, path), { recursive: true });
}

/** What the guard says of an add that would stage the repository at `path`. */
const refusedAt = (path: string) => ({
	top: repo,
	curable: true,
	refused: expect.stringContaining(
		`a repository of its own at ${path} that its index doesn't name`,
	),
});

describe("an add where a repository stands untracked", () => {
	// ISXEG8's run on optimus, 3 December: pi's record staged one a
	// strict session had put in its tree, and a `git status` typed there
	// afterwards ran the filter planted in it.
	it("isn't run, at the top or below a folder of its own", async () => {
		stands("new/deep/inner");
		const below = gitRun(repo, ["add", "--all"], fenced());
		stands("inner");
		const top = gitRun(repo, ["add", "--", "."], fenced());

		expect(below, "below an untracked folder").toEqual(
			refusedAt("new/deep/inner"),
		);
		expect(top, "at the top").toEqual(refusedAt("inner"));
	});

	it("isn't run where the repository holds no commit yet", async () => {
		mkdirSync(join(repo, "bare-of-commits"));
		await git(join(repo, "bare-of-commits"), "init", "-q");

		expect(gitRun(repo, ["add", "--all"], fenced())).toEqual(
			refusedAt("bare-of-commits"),
		);
	});

	it("runs where git is told to pass the repository over, unless the add forces it in", async () => {
		writeFileSync(join(repo, ".gitignore"), "scratch/\n");
		stands("scratch/inner");

		expect(
			gitRun(repo, ["add", "--all"], fenced()),
			"an add that leaves ignored folders be",
		).toHaveProperty("args");
		for (const words of [
			["add", "--force", "--all"],
			["add", "-f", "."],
			["add", "-Af"],
			["add", "--for", "."],
		]) {
			expect(gitRun(repo, words, fenced()), words.join(" ")).toEqual(
				refusedAt("scratch/inner"),
			);
		}
	});

	it("runs where the add stages only what the index names", () => {
		stands("inner");

		for (const words of [
			["add", "-u"],
			["add", "--update"],
			["add", "--upd", "."],
			["add", "-vu"],
		]) {
			expect(gitRun(repo, words, fenced()), words.join(" ")).toHaveProperty(
				"args",
			);
		}
	});

	it("leaves every other git to run", () => {
		stands("inner");

		for (const words of [["status"], ["commit", "-m", "m"], ["diff"]]) {
			expect(gitRun(repo, words, fenced()), words.join(" ")).toHaveProperty(
				"args",
			);
		}
	});

	it("runs where none stands", () => {
		mkdirSync(join(repo, "plain"));
		writeFileSync(join(repo, "plain", "f.txt"), "f\n");

		expect(gitRun(repo, ["add", "--all"], fenced())).toHaveProperty("args");
	});
});

describe("the reading of what stands untracked", () => {
	const outer = () => ({ top: repo, gitDir: join(repo, ".git") });

	it("names each repository, and no file or folder beside it", () => {
		stands("inner");
		stands("new/deep/inner");
		stands("odd\nname");
		mkdirSync(join(repo, "plain"));
		writeFileSync(join(repo, "plain", "f.txt"), "f\n");

		expect(untracked(outer(), [], false)).toEqual([
			"inner",
			"new/deep/inner",
			"odd\nname",
		]);
	});

	it("is nothing where git can't list the tree", () => {
		expect(
			untracked({ top: repo, gitDir: join(repo, "no-git-here") }, [], false),
		).toBeUndefined();
	});
});
