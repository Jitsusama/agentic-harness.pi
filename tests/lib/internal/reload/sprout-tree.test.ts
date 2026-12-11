/**
 * Whether the tree a sprout's seat runs in is the one a start made
 * again would take, over real folders.
 */

import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	CUT_TAKES_MOVED_ENV,
	inSproutsTree,
	treeMoved,
} from "../../../../lib/internal/reload/sprout-tree.ts";
import { freshName } from "../../../../lib/mesh/sprout.ts";

const NAME = "sprout-1796760210339-73680d05";
const WORD = { [CUT_TAKES_MOVED_ENV]: "1" };
const UNREAD = `its tree was cut as ${NAME}, and what it stands on can't be read, so whether a start made again would take it can't be told`;
const NO_BRANCH_OF_IT = `its tree was cut as ${NAME} and holds no branch of that name, which a start made again would not take, and would begin outside it`;
const made: string[] = [];

afterEach(async () => {
	for (const dir of made.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

/**
 * A folder `zone` deep in a tree under `top`, whose HEAD reads `head`;
 * no tree at all where `head` is left out.
 */
function treeAt(top: string, head?: string, zone = "system/zone"): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "sprout-tree-")));
	made.push(root);
	const src = join(root, top, "src");
	mkdirSync(join(src, zone), { recursive: true });
	if (head !== undefined) {
		mkdirSync(join(src, ".git"));
		writeFileSync(join(src, ".git", "HEAD"), head);
	}
	return join(src, zone);
}

describe("the tree a sprout's seat runs in", () => {
	it("is taken where it stands on its sprout's branch", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	it("is not where it stands on another branch, which is named", () => {
		const folder = treeAt(`w-${NAME}`, "ref: refs/heads/joel/a-work-branch\n");

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on joel/a-work-branch, which a start made again would not take, and would begin outside it`,
		);
	});

	it("is not where it stands on no branch, as a change checked out does", () => {
		const folder = treeAt(`w-${NAME}`, `${"e4".repeat(20)}\n`);

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on no branch, which a start made again would not take, and would begin outside it`,
		);
	});

	it("is told by a folder named for the sprout alone, too", () => {
		const folder = treeAt(NAME, "ref: refs/heads/main\n");

		expect(treeMoved(folder, {})).toContain("stands on main");
	});

	it("is read through a tree whose own folder is kept elsewhere", () => {
		const folder = treeAt(`w-${NAME}`);
		const src = join(folder, "..", "..");
		const kept = join(src, "..", "kept");
		mkdirSync(kept);
		writeFileSync(join(kept, "HEAD"), "ref: refs/heads/other\n");
		writeFileSync(join(src, ".git"), `gitdir: ${kept}\n`);

		expect(treeMoved(folder, {})).toContain("stands on other");
	});

	it("is judged by the tree nearest its sprout's folder, not one within it", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);
		// A clone of something else, made inside the tree.
		mkdirSync(join(folder, ".git"));
		writeFileSync(join(folder, ".git", "HEAD"), "ref: refs/heads/main\n");

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	it("is not where what it stands on can't be read", () => {
		const folder = treeAt(`w-${NAME}`);
		mkdirSync(join(folder, "..", "..", ".git"));

		expect(treeMoved(folder, {})).toBe(UNREAD);
	});

	it("is not where what should say its tree can't be looked at", () => {
		const folder = treeAt(`w-${NAME}`);
		// A link to itself: there, and nothing can be read of it.
		symlinkSync(".git", join(folder, "..", "..", ".git"));

		expect(treeMoved(folder, {})).toBe(UNREAD);
	});

	it.each(["", "not where a tree is kept\n"])(
		"is not where what should say where its tree is kept says %j",
		(says) => {
			const folder = treeAt(`w-${NAME}`);
			writeFileSync(join(folder, "..", "..", ".git"), says);

			expect(treeMoved(folder, {})).toBe(UNREAD);
		},
	);

	it("is not where more than a branch's name follows what it stands on", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME} and more\n`);

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on no branch, which a start made again would not take, and would begin outside it`,
		);
	});

	it("is not where its branches are kept as a table, which names none", () => {
		const folder = treeAt(`w-${NAME}`, "ref: refs/heads/.invalid\n");

		expect(treeMoved(folder, {})).toBe(UNREAD);
	});

	it("is not where what it stands on is longer than any branch's name", () => {
		const folder = treeAt(
			`w-${NAME}`,
			`ref: refs/heads/other\n${"#".repeat(5000)}`,
		);

		expect(treeMoved(folder, {})).toBe(UNREAD);
	});

	// A read that waited here would hold this run for good rather than
	// fail it: the run's own time limit is what would say so.
	it("is not where a pipe lies in place of what it stands on, and waits on nothing", () => {
		const folder = treeAt(`w-${NAME}`);
		mkdirSync(join(folder, "..", "..", ".git"));
		execFileSync("mkfifo", [join(folder, "..", "..", ".git", "HEAD")]);

		expect(treeMoved(folder, {})).toBe(UNREAD);
	});

	it("says a long branch's name only so far", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${"b".repeat(300)}\n`);

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on ${"b".repeat(80)}..., which a start made again would not take, and would begin outside it`,
		);
	});

	it("is judged where the tree is the sprout's folder itself", () => {
		const root = realpathSync(mkdtempSync(join(tmpdir(), "sprout-tree-")));
		made.push(root);
		const tree = join(root, NAME);
		mkdirSync(join(tree, ".git"), { recursive: true });
		writeFileSync(join(tree, ".git", "HEAD"), "ref: refs/heads/main\n");

		expect(treeMoved(tree, {})).toContain("stands on main");
	});

	it("is judged from the tree's own top, too", () => {
		const folder = treeAt(`w-${NAME}`, "ref: refs/heads/main\n");

		expect(treeMoved(join(folder, "..", ".."), {})).toContain("stands on main");
	});

	it("is read through a tree kept elsewhere by a path from its top", () => {
		const folder = treeAt(`w-${NAME}`);
		const src = join(folder, "..", "..");
		mkdirSync(join(src, "..", "kept"));
		writeFileSync(join(src, "..", "kept", "HEAD"), "ref: refs/heads/other\n");
		writeFileSync(join(src, ".git"), "gitdir: ../kept\n");

		expect(treeMoved(folder, {})).toContain("stands on other");
	});

	it("is told for a name a start is given where it brings none", () => {
		const folder = treeAt(`w-${freshName()}`, "ref: refs/heads/main\n");

		expect(treeMoved(folder, {})).toContain("stands on main");
	});

	it("is nothing to look at where no tree stands beneath its sprout's folder", () => {
		expect(treeMoved(treeAt(`w-${NAME}`), {})).toBeUndefined();
	});

	it("is nothing to look at where no sprout's name leads to the folder", () => {
		const folder = treeAt("w-a-quests-own-tree", "ref: refs/heads/a-branch\n");

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	describe("on a room whose cut takes a tree that moved", () => {
		it("is taken on another branch while its sprout's branch stands", () => {
			const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");
			const heads = join(folder, "..", "..", ".git", "refs", "heads");
			mkdirSync(heads, { recursive: true });
			writeFileSync(join(heads, NAME), `${"e4".repeat(20)}\n`);

			expect(treeMoved(folder, WORD)).toBeUndefined();
		});

		it("is taken where its sprout's branch is kept packed", () => {
			const folder = treeAt(`w-${NAME}`, `${"e4".repeat(20)}\n`);
			writeFileSync(
				join(folder, "..", "..", ".git", "packed-refs"),
				`# pack-refs with: peeled fully-peeled sorted\n${"e4".repeat(20)} refs/heads/${NAME}\n`,
			);

			expect(treeMoved(folder, WORD)).toBeUndefined();
		});

		it("is taken where its branches are kept beside another tree's", () => {
			const folder = treeAt(`w-${NAME}`);
			const src = join(folder, "..", "..");
			const kept = join(src, "..", "main", ".git", "worktrees", "it");
			mkdirSync(kept, { recursive: true });
			writeFileSync(join(kept, "HEAD"), "ref: refs/heads/other\n");
			writeFileSync(join(kept, "commondir"), "../..\n");
			writeFileSync(join(src, ".git"), `gitdir: ${kept}\n`);
			const heads = join(src, "..", "main", ".git", "refs", "heads");
			mkdirSync(heads, { recursive: true });
			writeFileSync(join(heads, NAME), `${"e4".repeat(20)}\n`);

			expect(treeMoved(folder, WORD)).toBeUndefined();
		});

		it("is taken where its branch is kept packed beside another tree's", () => {
			const folder = treeAt(`w-${NAME}`);
			const src = join(folder, "..", "..");
			const kept = join(src, "..", "main", ".git", "worktrees", "it");
			mkdirSync(kept, { recursive: true });
			writeFileSync(join(kept, "HEAD"), "ref: refs/heads/other\n");
			writeFileSync(join(kept, "commondir"), "../..\n");
			writeFileSync(join(src, ".git"), `gitdir: ${kept}\n`);
			// Its own folder's packed branches are not where it keeps them.
			writeFileSync(join(kept, "packed-refs"), "");
			writeFileSync(
				join(src, "..", "main", ".git", "packed-refs"),
				`${"e4".repeat(20)} refs/heads/${NAME}\n`,
			);

			expect(treeMoved(folder, WORD)).toBeUndefined();
		});

		it.each(["", "not a commit\n", "ref: refs/heads/other\n"])(
			"is not where the file of its sprout's branch holds %j",
			(holds) => {
				const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");
				const heads = join(folder, "..", "..", ".git", "refs", "heads");
				mkdirSync(heads, { recursive: true });
				writeFileSync(join(heads, NAME), holds);

				expect(treeMoved(folder, WORD)).toBe(UNREAD);
			},
		);

		it("is not where what says its branches are kept elsewhere can't be read", () => {
			const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");
			mkdirSync(join(folder, "..", "..", ".git", "commondir"));

			expect(treeMoved(folder, WORD)).toBe(UNREAD);
		});

		it("is not where its packed branches are no file", () => {
			const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");
			mkdirSync(join(folder, "..", "..", ".git", "packed-refs"));

			expect(treeMoved(folder, WORD)).toBe(UNREAD);
		});

		// Every tree above is written by hand; this one git makes.
		it("reads a tree as git itself keeps one, loose and packed", () => {
			const folder = treeAt(`w-${NAME}`);
			const src = join(folder, "..", "..");
			const git = (...words: string[]) =>
				execFileSync(
					"git",
					[
						"-c",
						"user.name=Joel",
						"-c",
						"user.email=joel@example.com",
						"-c",
						"commit.gpgsign=false",
						"-c",
						"init.defaultBranch=main",
						...words,
					],
					{ cwd: src, stdio: "ignore" },
				);
			git("init");
			git("checkout", "-b", NAME);
			git("commit", "--allow-empty", "-m", "a start");
			expect(treeMoved(folder, {}), "on its branch").toBeUndefined();

			git("checkout", "-b", "a-work-branch");
			expect(treeMoved(folder, {}), "moved").toContain(
				"stands on a-work-branch",
			);
			expect(treeMoved(folder, WORD), "its branch loose").toBeUndefined();

			git("pack-refs", "--all");
			expect(treeMoved(folder, WORD), "its branch packed").toBeUndefined();

			git("branch", "-D", NAME);
			expect(treeMoved(folder, WORD), "its branch gone").toBe(NO_BRANCH_OF_IT);

			git("checkout", "--detach");
			expect(treeMoved(folder, {}), "on no branch").toContain(
				"stands on no branch",
			);
		});

		it("is taken on its sprout's branch, whatever its branches say", () => {
			const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);

			expect(treeMoved(folder, WORD)).toBeUndefined();
		});

		it("is not where it holds no branch of its sprout's name", () => {
			const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");

			expect(treeMoved(folder, WORD)).toBe(NO_BRANCH_OF_IT);
		});

		it("is not where a folder of its sprout's name holds longer branches", () => {
			const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}/a-part\n`);
			const heads = join(folder, "..", "..", ".git", "refs", "heads", NAME);
			mkdirSync(heads, { recursive: true });
			writeFileSync(join(heads, "a-part"), `${"e4".repeat(20)}\n`);

			expect(treeMoved(folder, WORD)).toBe(NO_BRANCH_OF_IT);
		});

		it("is not where a branch of a longer name alone is kept packed", () => {
			const folder = treeAt(`w-${NAME}`, `${"e4".repeat(20)}\n`);
			writeFileSync(
				join(folder, "..", "..", ".git", "packed-refs"),
				`${"e4".repeat(20)} refs/heads/joel/${NAME}\n${"e4".repeat(20)} refs/heads/${NAME}-2\n`,
			);

			expect(treeMoved(folder, WORD)).toBe(NO_BRANCH_OF_IT);
		});

		it("is not where whether it holds that branch can't be looked at", () => {
			const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");
			const refs = join(folder, "..", "..", ".git", "refs");
			mkdirSync(refs);
			symlinkSync("heads", join(refs, "heads"));

			expect(treeMoved(folder, WORD)).toBe(UNREAD);
		});

		it("is not where what it stands on can't be read", () => {
			const folder = treeAt(`w-${NAME}`);
			mkdirSync(join(folder, "..", "..", ".git"));

			expect(treeMoved(folder, WORD)).toBe(UNREAD);
		});
	});

	it.each([undefined, "a/part/of/a/path"])(
		"is nothing to look at for %j, which names no whole folder",
		(folder) => {
			expect(treeMoved(folder, {})).toBeUndefined();
		},
	);
});

describe("a folder in a tree cut under a sprout's name", () => {
	it("is one a zone deep in that tree", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);

		expect(inSproutsTree(folder), "a zone in its sprout's tree").toBe(true);
	});

	it("is the tree's own top", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);

		expect(
			inSproutsTree(join(folder, "..", "..")),
			"the folder the tree is rooted at",
		).toBe(true);
	});

	it("is none where no tree stands beneath its sprout's folder", () => {
		expect(inSproutsTree(treeAt(`w-${NAME}`)), "no tree was cut").toBe(false);
	});

	it("is none where the only tree lies further in than the folder", () => {
		const folder = treeAt(`w-${NAME}`);
		mkdirSync(join(folder, "cloned", ".git"), { recursive: true });

		expect(inSproutsTree(folder), "a clone beneath it is no tree of its").toBe(
			false,
		);
	});

	it("is none where no sprout's name leads to it", () => {
		const folder = treeAt("a-tree", "ref: refs/heads/main\n");

		expect(inSproutsTree(folder), "a tree under another name").toBe(false);
	});

	// Our council, 11 December: a `.git` that names no place it is kept
	// was read as the tree its room cut.
	it("is none where what says a tree stands there can't be followed", () => {
		const folder = treeAt(`w-${NAME}`);
		writeFileSync(join(folder, "..", "..", ".git"), "not a tree\n");

		expect(inSproutsTree(folder), "a file that names no tree").toBe(false);
	});

	it.each([
		["nothing", undefined],
		["a path that isn't whole", "w/src"],
	])("is none where its folder is %s", (_what, folder) => {
		expect(inSproutsTree(folder), "nothing to walk").toBe(false);
	});
});
