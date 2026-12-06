/**
 * The worktrees a fenced command writes: a lane started in a zone below
 * its tree's top still has its tree's own git folder bound back, since
 * a repository kept read-only beside it would otherwise refuse its
 * commits.
 */
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	sessionWorktrees,
	worktreeAbove,
} from "../../../../lib/internal/sandbox/sandbox-trees.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	REAL_GIT_MS,
} from "../../../support/git-fixture.ts";
import { offARoom } from "../../../support/room-disk.ts";

let repo: string;
let tree: string;

beforeEach(async () => {
	// Off a room: a case here names no work folder, and on a room the
	// machine's own would be made by the run, where every lane shares it.
	offARoom();
	repo = realpathSync(await freshRepo("trees"));
	tree = join(repo, "..", `${repo.split("/").pop()}-lane`);
	await git(repo, "worktree", "add", "-q", "-b", "lane", tree);
	mkdirSync(join(tree, "areas/zone"), { recursive: true });
}, REAL_GIT_MS);

afterEach(() => {
	vi.restoreAllMocks();
	disposeRepo(tree);
	disposeRepo(repo);
});

describe("a fenced command's worktrees", () => {
	it(
		"hold the tree a zone lies in, with its own git folder",
		() => {
			const own = join(repo, ".git/worktrees", tree.split("/").pop() ?? "");
			const zone = join(tree, "areas/zone");
			expect(worktreeAbove(zone)).toEqual({ tree, gitFolder: own });
			const worktrees = sessionWorktrees(zone, undefined, join(repo, "none"));
			expect(worktrees.ownGitFolder, "the zone is no tree").toBeUndefined();
			expect(worktrees.heldWorktrees, "its tree held").toEqual([
				{ tree, gitFolder: own },
			]);
		},
		REAL_GIT_MS,
	);

	it(
		"hold nothing above a working clone, nor for a tree's own top",
		() => {
			mkdirSync(join(repo, "sub"), { recursive: true });
			expect(worktreeAbove(join(repo, "sub")), "a clone").toBeUndefined();
			expect(worktreeAbove(tree), "the top").toBeUndefined();
		},
		REAL_GIT_MS,
	);

	it(
		"hold nothing for a .git file that names no worktree",
		() => {
			const plain = join(tree, "areas/plain");
			mkdirSync(join(plain, "in"), { recursive: true });
			writeFileSync(join(plain, ".git"), "not a git file\n");
			expect(worktreeAbove(join(plain, "in"))).toBeUndefined();
		},
		REAL_GIT_MS,
	);

	it(
		"hold nothing for a .git planted to name another tree's own folder, above the zone or in it",
		() => {
			const others = join(repo, ".git/worktrees", tree.split("/").pop() ?? "");
			const planted = join(tree, "areas/planted");
			mkdirSync(join(planted, "in"), { recursive: true });
			writeFileSync(join(planted, ".git"), `gitdir: ${others}\n`);
			expect(worktreeAbove(join(planted, "in")), "above").toBeUndefined();
			const worktrees = sessionWorktrees(
				planted,
				undefined,
				join(repo, "none"),
			);
			expect(worktrees.ownGitFolder, "in the working folder").toBeUndefined();
		},
		REAL_GIT_MS,
	);
});
