/**
 * What a steered session's carry says in its own conversation, before
 * that is carried, of what it leaves here and names nowhere: the files
 * git ignores in the trees it takes, and the facts remembered in its
 * folder under no quest. Through real git.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	doneFileOf,
	handoverOf,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { git } from "../../support/git-fixture.ts";
import { holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261209-STAYS0";
const IDS = ["s-env", "s-bare", "s-loose", "s-thrown", "s-detached"];

const made: string[] = [];
afterEach(() => {
	vi.restoreAllMocks();
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	removeAll(made);
});

/** The done file a carry of `id` writes here. */
const doneOf = (id: string) =>
	doneFileOf(handoverOf(questWorkspacesRoot(), QUEST, thisMachine()), id);

/** A tree's commit that has git ignore a credentials file and a packages folder. */
async function ignoring(tree: string): Promise<void> {
	await commit(tree, ".gitignore", ".env\nnode_modules/\n");
}

describe("what a carry says in its conversation of what stays unsaid", () => {
	it("names the files git ignores in a tree it takes, before its done file is written", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-env", home);
		await ignoring(tree);
		writeFileSync(join(tree, ".env"), "TOKEN=1\n");
		mkdirSync(join(tree, "node_modules", "one"), { recursive: true });
		writeFileSync(join(tree, "node_modules", "one", "index.js"), "1\n");
		const noted: { text: string; done: boolean }[] = [];

		const done = await carryThisSession(
			session("s-env", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				note: (text) => {
					noted.push({ text, done: existsSync(doneOf("s-env")) });
				},
			},
		);

		expect(done, "the carry went").toBe(doneOf("s-env"));
		expect(noted).toEqual([
			{
				text: [
					`[Automated message, no human input: a carry takes none of these.] A carry to penelope takes what git tracks or would add in each tree, and the quest's facts. These stay on ${thisMachine()}, named in nothing that goes:`,
					`- ${tree}: 2 paths git ignores: .env, node_modules/`,
					`Make again on penelope whatever of these is needed, or have it copied from ${thisMachine()} while that machine stands.`,
				].join("\n"),
				done: false,
			},
		]);
	});

	it("says nothing where no tree holds an ignored file and no fact stays", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-bare", home);
		await ignoring(tree);
		const noted: string[] = [];

		await carryThisSession(session("s-bare", tree, file), "penelope", {
			home,
			notes: async () => [],
			loose: async () => 0,
			note: (text) => {
				noted.push(text);
			},
		});

		expect(noted).toEqual([]);
	});

	// A fact kept while no quest was loaded is scoped to the folder, and
	// a carry takes a quest's facts alone.
	it("counts the facts remembered in the session's folder under no quest", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-loose", home);
		const noted: string[] = [];
		const asked: string[] = [];

		await carryThisSession(session("s-loose", tree, file), "penelope", {
			home,
			notes: async () => [],
			loose: async (where) => {
				asked.push(where);
				return 3;
			},
			note: (text) => {
				noted.push(text);
			},
		});

		expect(asked, "asked of the session's own folder").toEqual([tree]);
		expect(noted).toHaveLength(1);
		expect(noted[0]).toContain(
			`named in nothing that goes:\n- 3 facts remembered in ${tree} while no quest was loaded\nMake again`,
		);
	});

	// A carry never stops for what it says: its work is what matters.
	it("carries all the same where the note can't be written", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-thrown", home);
		await ignoring(tree);
		writeFileSync(join(tree, ".env"), "TOKEN=1\n");

		const done = await carryThisSession(
			session("s-thrown", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => {
					throw new Error("the store is locked");
				},
				note: () => {
					throw new Error("the conversation is gone");
				},
			},
		);

		expect(existsSync(done), "its done file is written").toBe(true);
	});

	// A tree on no branch stays here whole and is said so by the carry
	// itself, on the screen and in the journal: its files aren't named.
	it("names nothing in a tree the carry leaves here whole", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-detached", home);
		const left = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "left"),
		);
		await ignoring(left);
		writeFileSync(join(left, ".env"), "TOKEN=1\n");
		await git(left, "checkout", "-q", "--detach");
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "left-s-detached", shareable: false },
			path: left,
			providerId: "git",
			sessions: ["s-detached"],
		});
		vi.spyOn(process.stderr, "write").mockImplementation(() => true);
		const noted: string[] = [];

		await carryThisSession(session("s-detached", tree, file), "penelope", {
			home,
			notes: async () => [],
			loose: async () => 0,
			note: (text) => {
				noted.push(text);
			},
		});

		expect(noted).toEqual([]);
	});
});
