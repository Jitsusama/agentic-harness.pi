/**
 * A listing whose git couldn't read a tree the index names
 * (lib/internal/sandbox/index-gitlinks.ts): it reads as an index that
 * couldn't be listed, never as one that names less. The listing's git
 * is told to fetch nothing, and where it opens a closed folder whose
 * tree the objects lack it says so, lists the rest and ends well,
 * while the git that runs next fetches that tree and reads every
 * name in it.
 * Real git, since what is told is what git lists.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	CLOSES,
	gitlinksNow,
	listed,
	listedThere,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let repo: string;

beforeEach(async () => {
	repo = await freshRepo("index-tree-unread");
	for (const folder of ["open", "closed"]) {
		mkdirSync(join(repo, folder));
		writeFileSync(join(repo, folder, "deep.txt"), `in ${folder}\n`);
	}
	await git(repo, "add", "open", "closed");
	await git(repo, "commit", "-q", "-m", "two folders");
	await git(repo, "sparse-checkout", "set", "--cone", "--sparse-index", "open");
});

afterEach(() => disposeRepo(repo));

const naming = () => ["-C", repo];
const gitDir = () => join(repo, ".git");

/** Takes the closed folder's tree out of the repository's objects. */
async function treeGone(): Promise<void> {
	const closed = await git(repo, "rev-parse", "HEAD:closed");
	rmSync(join(gitDir(), "objects", closed.slice(0, 2), closed.slice(2)));
}

/** Has the repository's settings say no index is sparse, so git opens each closed folder. */
const opened = () => git(repo, "config", "--worktree", "index.sparse", "false");

describe("a listing whose git opens a closed folder", () => {
	it("couldn't be read where that folder's tree is one the objects lack", async () => {
		await treeGone();
		await opened();

		expect(listed(naming(), gitDir()), "the look's own").toBeUndefined();
		expect(listedThere(naming(), gitDir()), "of a file given").toBeUndefined();
		expect(await gitlinksNow(naming()), "made ahead").toBeUndefined();
	});

	it("names no repository where the tree is there and holds none", async () => {
		await opened();

		expect(listed(naming(), gitDir()), "the look's own").toEqual([]);
		expect(listedThere(naming(), gitDir()), "of a file given").toEqual([]);
		expect(await gitlinksNow(naming()), "made ahead").toEqual([]);
	});

	// Git warns of a setting it no longer reads, and lists the index whole.
	it("names no repository where its git only warns", async () => {
		await opened();
		await git(repo, "config", "core.fsyncObjectFiles", "true");
		const said = spawnSync("git", ["-C", repo, "ls-files"], {
			encoding: "utf8",
		});

		expect(listed(naming(), gitDir())).toEqual([]);
		expect(said.stderr, "the case rests on a git that warns").toMatch(
			/^warning: /mu,
		);
	});
});

describe("a listing whose git leaves a closed folder closed", () => {
	it("names the folder, though its tree is one the objects lack", async () => {
		await treeGone();

		expect(listed(naming(), gitDir())).toEqual([CLOSES, "closed/"]);
	});
});
