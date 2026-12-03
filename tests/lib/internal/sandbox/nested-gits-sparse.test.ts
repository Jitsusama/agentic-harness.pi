/**
 * pi's guard lists a sparse index as it stands, and refuses git where
 * a folder the index keeps closed stands in the working tree, which
 * git itself would open. Real git throughout: the trees under a closed
 * folder are taken off the disk, as they are in a World tree, so a
 * listing that opens one fails where one that doesn't goes through.
 */
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Gitlinks,
	nestedGits,
} from "../../../../lib/internal/sandbox/nested-gits.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let repo: string;

/** Takes the tree of `folder`, as the last commit holds it, off the disk. */
async function unkept(folder: string): Promise<void> {
	const tree = (await git(repo, "rev-parse", `HEAD:${folder}`)).trim();
	rmSync(join(repo, ".git", "objects", tree.slice(0, 2), tree.slice(2)));
}

beforeEach(async () => {
	repo = await freshRepo("nested-sparse");
	mkdirSync(join(repo, "open"));
	mkdirSync(join(repo, "shut", "deep"), { recursive: true });
	writeFileSync(join(repo, "open", "o.txt"), "o\n");
	writeFileSync(join(repo, "shut", "s.txt"), "s\n");
	writeFileSync(join(repo, "shut", "deep", "d.txt"), "d\n");
	await git(repo, "add", ".");
	await git(repo, "commit", "-q", "-m", "folders");
	await git(repo, "sparse-checkout", "init", "--cone", "--sparse-index");
	await git(repo, "sparse-checkout", "set", "open");
	await unkept("shut/deep");
	await unkept("shut");
});

afterEach(() => {
	disposeRepo(repo);
});

const outer = () => ({
	top: repo,
	gitDir: join(repo, ".git"),
	naming: [`--git-dir=${join(repo, ".git")}`],
});

/** A clock past the tick the fixture's index was written in. */
const later = () => Date.now() + 1_000;

/** What the guard answers where git may run and enters nothing. */
const ALONE = { entered: false, empty: [], unfilled: false, holding: [] };

describe("the reading of a sparse index's gitlinks", () => {
	it("opens no folder the index keeps closed, whose trees may not be on disk", () => {
		expect(nestedGits(outer()), "a sparse index listed as it stands").toEqual(
			ALONE,
		);
	});

	it("refuses git while a folder the index keeps closed stands in the working tree", () => {
		// Git opens that folder itself then, and would enter a repository
		// its tree names inside, which no listing that leaves it closed says.
		nestedGits(outer(), undefined, later);
		mkdirSync(join(repo, "shut"));
		const standing = nestedGits(outer(), undefined, later);
		rmSync(join(repo, "shut"), { recursive: true });
		const gone = nestedGits(outer(), undefined, later);

		expect(standing, "a closed folder that stands").toMatchObject({
			curable: true,
			refused: expect.stringContaining("keeps closed at shut,"),
		});
		expect(gone, "the folder taken away again").toEqual(ALONE);
	});

	it("counts a closed folder it can't look at as standing", () => {
		// 85PKB2's break on #2679: an lstat that fails for any reason but
		// the path's absence says nothing of what git would find there.
		const list: Gitlinks = () => ["locked/shut/"];
		mkdirSync(join(repo, "locked", "shut"), { recursive: true });
		chmodSync(join(repo, "locked"), 0o000);
		let answer: ReturnType<typeof nestedGits>;
		try {
			answer = nestedGits(outer(), list, later);
		} finally {
			chmodSync(join(repo, "locked"), 0o755);
		}

		expect(
			answer,
			"a closed folder under one that can't be read",
		).toMatchObject({
			refused: expect.stringContaining("keeps closed at locked/shut,"),
		});
	});

	it("names no closed folder whose name doesn't read plainly", () => {
		// An index a command wrote can keep any folder closed: the listing
		// is given here, as git's own never closes one holding a gitlink.
		const list: Gitlinks = () => ["odd\nname/", "shut/"];
		mkdirSync(join(repo, "odd\nname"));

		const answer = nestedGits(outer(), list, later);

		expect(
			"refused" in answer ? answer.refused : "",
			"a closed folder whose name doesn't read plainly",
		).toContain("keeps closed, so git would open it");
	});
});
