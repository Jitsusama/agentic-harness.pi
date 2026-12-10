/**
 * What a carry leaves on this machine and names in nothing that goes
 * (lib/internal/carry/stays-unsaid.ts): what git ignores in a tree,
 * listed through real git, and the words a session is told of it.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { isAutomatedText } from "../../../../lib/internal/automated.ts";
import {
	type IgnoredThere,
	ignoredIn,
	looseIn,
	saidOfWhatStays,
	tellWhatStays,
	whatStaysUnsaid,
} from "../../../../lib/internal/carry/stays-unsaid.ts";
import { GIT_REFUSED } from "../../../../lib/internal/sandbox/tree-git.ts";
import { openMemoryStore } from "../../../../lib/memory/store.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** What a tree's `.gitignore` holds in these cases. */
const IGNORES = ".env\nnode_modules/\n*.log\n";

/** A tree whose commit ignores a credentials file, a packages folder and logs. */
async function treeIgnoring(at?: string): Promise<string> {
	const tree = await cloneAt(
		await bareOrigin(made),
		at ?? join(folder(made, "home"), "app"),
	);
	await commit(tree, ".gitignore", IGNORES);
	return tree;
}

/** Writes `text` at `path` under `tree`, making its folders. */
function written(tree: string, path: string, text = "x\n"): void {
	mkdirSync(join(tree, path, ".."), { recursive: true });
	writeFileSync(join(tree, path), text);
}

describe("what git ignores in a tree a carry takes", () => {
	// git lists a folder holding nothing but what it ignores, then that
	// folder's own names again (run on git 2.56.1, 9 December): the
	// folder is the one name said.
	it("names each file, and a folder holding only what git ignores as one name", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");
		written(tree, "node_modules/one/index.js");
		written(tree, "node_modules/two/index.js");
		written(tree, "src/deep/run.log");
		written(tree, "docs/built/index.log");
		await commit(tree, "docs/guide.md", "tracked\n");
		// Never added and not ignored: it goes with the carry, so it isn't named.
		written(tree, "draft.txt");

		expect(await ignoredIn(exec, tree)).toEqual({
			tree,
			names: [".env", "docs/built/", "node_modules/", "src/"],
			more: 0,
		});
	});

	it("says nothing of a tree holding none", async () => {
		const tree = await treeIgnoring();
		written(tree, "draft.txt");

		expect(await ignoredIn(exec, tree)).toBeUndefined();
	});

	it("names the first eight and counts the rest", async () => {
		const tree = await treeIgnoring();
		for (let at = 0; at < 11; at++) written(tree, `run-${at}.log`);

		const listed = await ignoredIn(exec, tree);

		expect(listed).toMatchObject({ tree, more: 3 });
		expect((listed as IgnoredThere).names).toHaveLength(8);
		expect((listed as IgnoredThere).names[0]).toBe("run-0.log");
	});

	// A tree's own settings can name another folder as its work tree,
	// and a git not told otherwise lists that folder's names (run on git
	// 2.56.1, 9 December). A carry refuses such a tree; what is said
	// before it must name nothing of the other folder either.
	it("lists the tree itself where its settings name another folder as its work tree", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "MINE=1\n");
		const other = folder(made, "other");
		written(other, ".gitignore", "*.key\n");
		written(other, "theirs.key");
		await git(tree, "config", "core.worktree", other);

		expect(await ignoredIn(exec, tree)).toEqual({
			tree,
			names: [".env"],
			more: 0,
		});
	});

	it("lists a tree on a cloud room through the room's own git", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const tree = await cloneAt(origin, join(room.trees, "app", "src"));
		await commit(tree, ".gitignore", IGNORES);
		written(tree, ".env", "TOKEN=1\n");

		expect(
			await whatStaysUnsaid({
				exec,
				trees: [tree],
				room,
				to: "penelope",
				here: "a-room",
				folder: tree,
				loose: async () => 0,
			}),
		).toContain(`- ${tree}: 1 path git ignores: .env\n`);
	});

	// The listing goes through the room's own git as the carry's does:
	// a tree whose settings name a program that can't be put aside is
	// not listed, and the carry that follows says why it stays.
	it("lists no tree on a cloud room whose settings name a program", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const tree = await cloneAt(origin, join(room.trees, "app", "src"));
		await commit(tree, ".gitignore", IGNORES);
		written(tree, ".env", "TOKEN=1\n");
		await git(tree, "config", "filter.theirs.clean", "cat");
		const leaving = {
			exec,
			trees: [tree],
			to: "penelope",
			here: "a-room",
			folder: tree,
			loose: async () => 0,
		};

		expect(await whatStaysUnsaid({ ...leaving, room })).toBeUndefined();
		expect(await whatStaysUnsaid(leaving), "off a room").toContain(
			`- ${tree}: 1 path git ignores: .env\n`,
		);
	});

	it("says why where git couldn't list them", async () => {
		const failing: Exec = () =>
			Promise.resolve({ code: 128, stdout: "", stderr: "fatal: no index\n" });

		expect(await ignoredIn(failing, "/home/joel/app")).toEqual({
			tree: "/home/joel/app",
			unread: "fatal: no index",
		});
	});

	// On a room a git isn't run in a tree whose settings can't be put
	// aside, and the carry that follows is refused in those words.
	it("says nothing where a room's git wasn't run, which the carry itself says", async () => {
		const refused: Exec = () =>
			Promise.resolve({
				code: GIT_REFUSED,
				stdout: "",
				stderr: "its settings name a filter",
			});

		expect(await ignoredIn(refused, "/home/joel/app")).toBeUndefined();
	});
});

describe("what a carry about to go leaves here unsaid", () => {
	/** A carry of `trees` from a session working in the first of them. */
	const leaving = (trees: readonly string[], facts: () => Promise<number>) => ({
		exec,
		trees,
		to: "penelope",
		here: "odysseus",
		folder: trees[0] ?? "/",
		loose: facts,
	});

	it("reads each tree on a branch, and the facts in the session's folder", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");
		const bare = await treeIgnoring(join(folder(made, "home"), "bare"));

		expect(await whatStaysUnsaid(leaving([tree, bare], async () => 2))).toBe(
			[
				"A carry to penelope takes what git tracks or would add in each tree, and the quest's facts. These stay on odysseus, named in nothing that goes:",
				`- ${tree}: 1 path git ignores: .env`,
				`- 2 facts remembered in ${tree} while no quest was loaded`,
				"Make again on penelope whatever of these is needed, or have it copied from odysseus while that machine stands.",
			].join("\n"),
		);
	});

	it("reads every tree it takes, in the order it takes them", async () => {
		const first = await treeIgnoring();
		written(first, ".env", "TOKEN=1\n");
		const second = await treeIgnoring(join(folder(made, "home"), "lib"));
		written(second, "run.log");

		expect(
			await whatStaysUnsaid(leaving([first, second], async () => 0)),
		).toContain(
			`- ${first}: 1 path git ignores: .env\n- ${second}: 1 path git ignores: run.log\n`,
		);
	});

	// A tree on no branch stays here whole, and the carry itself says so.
	it("reads no tree that is on no branch", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");
		await git(tree, "checkout", "-q", "--detach");

		expect(
			await whatStaysUnsaid(leaving([tree], async () => 0)),
		).toBeUndefined();
	});

	it("says why where the facts couldn't be counted, and still names what is ignored", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");

		const said = await whatStaysUnsaid(
			leaving([tree], async () => {
				throw new Error("the store is locked");
			}),
		);

		expect(said).toContain(`- ${tree}: 1 path git ignores: .env\n`);
		expect(said).toContain("couldn't be counted: the store is locked\n");
	});

	it("tells the session through its note, marked as no person's words", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");
		const told: string[] = [];

		await tellWhatStays(
			leaving([tree], async () => 0),
			(text) => void told.push(text),
		);

		expect(told).toHaveLength(1);
		expect(told[0]).toContain(`- ${tree}: 1 path git ignores: .env\n`);
		expect(isAutomatedText(told[0] ?? ""), "marked as automated").toBe(true);
	});

	it("reads nothing where it is given no way to say it", async () => {
		const asked: string[] = [];
		const counting: Exec = (command, args) => {
			asked.push(command);
			return exec(command, args);
		};

		await tellWhatStays(
			{ ...leaving([await treeIgnoring()], async () => 2), exec: counting },
			undefined,
		);

		expect(asked).toEqual([]);
	});

	it("lets the carry go on where its note throws", async () => {
		const tree = await treeIgnoring();
		written(tree, ".env", "TOKEN=1\n");

		await expect(
			tellWhatStays(
				leaving([tree], async () => 0),
				() => {
					throw new Error("the conversation is closed");
				},
			),
		).resolves.toBeUndefined();
	});
});

describe("the facts remembered in a folder under no quest", () => {
	it("counts those that are active there, and none of a quest's or another folder's", async () => {
		const store = await openMemoryStore(":memory:");
		const here = { kind: "project", path: "/home/joel/app" } as const;
		try {
			await store.retain({ scope: here, text: "the port is 4000" });
			await store.retain({ scope: here, text: "tests need a database" });
			const retired = await store.retain({ scope: here, text: "no longer so" });
			await store.invalidate(retired.id);
			await store.retain({
				scope: { kind: "quest", id: "QEST-20261209-STAYS0" },
				text: "the quest's own",
			});
			await store.retain({
				scope: { kind: "project", path: "/home/joel/lib" },
				text: "another folder's",
			});

			expect(await looseIn(store, "/home/joel/app")).toBe(2);
			expect(await looseIn(store, "/home/joel/none")).toBe(0);
		} finally {
			await store.close();
		}
	});
});

describe("what a session is told its carry leaves here", () => {
	it("names each tree's ignored paths and the facts under no quest, and what to do about them", () => {
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [
					{ tree: "/home/joel/app", names: [".env", "node_modules/"], more: 0 },
					{ tree: "/home/joel/lib", names: ["a.log", "b.log"], more: 3 },
					{ tree: "/home/joel/odd", unread: "fatal: no index" },
				],
				loose: { folder: "/home/joel/app", facts: 2 },
			}),
		).toBe(
			[
				"A carry to penelope takes what git tracks or would add in each tree, and the quest's facts. These stay on odysseus, named in nothing that goes:",
				"- /home/joel/app: 2 paths git ignores: .env, node_modules/",
				"- /home/joel/lib: 5 paths git ignores: a.log, b.log and 3 more",
				"- /home/joel/odd: git couldn't list what it ignores there: fatal: no index",
				"- 2 facts remembered in /home/joel/app while no quest was loaded",
				"Make again on penelope whatever of these is needed, or have it copied from odysseus while that machine stands.",
			].join("\n"),
		);
	});

	it("says one of each as one", () => {
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [{ tree: "/home/joel/app", names: [".env"], more: 0 }],
				loose: { folder: "/home/joel/app", facts: 1 },
			}),
		).toContain(
			"- /home/joel/app: 1 path git ignores: .env\n- 1 fact remembered in /home/joel/app while no quest was loaded\n",
		);
	});

	it("says nothing where no tree holds an ignored path and no fact stays", () => {
		expect(
			saidOfWhatStays({ to: "penelope", here: "odysseus", ignored: [] }),
		).toBeUndefined();
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [],
				loose: { folder: "/home/joel/app", facts: 0 },
			}),
		).toBeUndefined();
	});

	it("says why where the facts couldn't be counted", () => {
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [],
				loose: { folder: "/home/joel/app", unread: "the store is locked" },
			}),
		).toContain(
			"- the facts remembered in /home/joel/app while no quest was loaded couldn't be counted: the store is locked\n",
		);
	});

	// git's own words can run to several lines, and each tree has one.
	it("says git's reason for an unlisted tree on the tree's one line", () => {
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [
					{
						tree: "/home/joel/odd",
						unread: "fatal: no index\nhint: - /etc: 1 path git ignores: x",
					},
				],
			}),
		).toContain(
			"- /home/joel/odd: git couldn't list what it ignores there: fatal: no index hint: - /etc: 1 path git ignores: x\n",
		);
	});

	// A file may be named with a line break, and the conversation is
	// read by the line: a name starts no line of its own.
	it("writes a break in a name as its code", () => {
		expect(
			saidOfWhatStays({
				to: "penelope",
				here: "odysseus",
				ignored: [
					{
						tree: "/home/joel/app",
						names: ["a\n- /etc: 1 path git ignores: passwd.log"],
						more: 0,
					},
				],
			}),
		).toContain(
			"- /home/joel/app: 1 path git ignores: a\\x0a- /etc: 1 path git ignores: passwd.log\n",
		);
	});
});
