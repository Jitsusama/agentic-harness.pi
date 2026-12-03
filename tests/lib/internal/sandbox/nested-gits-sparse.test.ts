/**
 * pi's guard lists a sparse index as it stands, and the whole of it
 * only where git itself would open a folder the index keeps closed.
 * Real git throughout: the trees under a closed folder are taken off
 * the disk, as they are in a World tree, so a listing that opens one
 * fails where one that doesn't goes through.
 */
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Gitlinks,
	nestedGits,
} from "../../../../lib/internal/sandbox/nested-gits.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let home: string;
let repo: string;

/** Takes the tree of `folder`, as the last commit holds it, off the disk. */
async function unkept(folder: string): Promise<void> {
	const tree = (await git(repo, "rev-parse", `HEAD:${folder}`)).trim();
	rmSync(join(repo, ".git", "objects", tree.slice(0, 2), tree.slice(2)));
}

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "nested-sparse-home-")));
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
	rmSync(home, { recursive: true, force: true });
	disposeRepo(repo);
});

const outer = () => ({
	top: repo,
	gitDir: join(repo, ".git"),
	naming: [`--git-dir=${join(repo, ".git")}`],
});

/** A clock past the tick the fixture's index was written in. */
const later = () => Date.now() + 1_000;

describe("the reading of a sparse index's gitlinks", () => {
	it("opens no folder the index keeps closed, whose trees may not be on disk", () => {
		expect(nestedGits(outer()), "a sparse index listed as it stands").toEqual({
			entered: false,
			empty: [],
			unfilled: false,
			holding: [],
		});
	});

	it("is of the whole index once a closed folder stands in the working tree", () => {
		// Git opens that folder itself then, so what it would find there is
		// read first: here its tree is off the disk, and git can't say.
		mkdirSync(join(repo, "shut"));

		const answer = nestedGits(outer());

		expect(
			"refused" in answer ? answer.refused : "",
			"a closed folder that stands, whose tree can't be read",
		).toContain("index couldn't be read");
	});

	it("finds the repository a closed folder's own tree names, once the folder stands", () => {
		// What git writes keeps no folder closed that holds a gitlink; an
		// index a command wrote can, so the listings are given here.
		const asked: boolean[] = [];
		const list: Gitlinks = (_naming, _gitDir, whole = false) => {
			asked.push(whole);
			return whole ? ["shut/deep/inner"] : ["shut/"];
		};

		const absent = nestedGits(outer(), list, later);
		mkdirSync(join(repo, "shut", "deep", "inner", ".git"), { recursive: true });
		const standing = nestedGits(outer(), list, later);

		expect(absent, "a closed folder that doesn't stand").toEqual({
			entered: false,
			empty: [],
			unfilled: false,
			holding: [],
		});
		expect(
			"refused" in standing ? standing.refused : "",
			"a repository inside a closed folder that stands",
		).toContain("holds a repository of its own at shut/deep/inner");
		expect(asked, "the whole index, only once the folder stood").toEqual([
			false,
			true,
		]);
	});

	it("isn't taken from a whole listing that still names a closed folder", () => {
		const list: Gitlinks = () => ["shut/"];
		mkdirSync(join(repo, "shut"));

		const answer = nestedGits(outer(), list, later);

		expect(
			"refused" in answer ? answer.refused : "",
			"a whole listing that opened nothing",
		).toContain("index couldn't be read");
	});
});
