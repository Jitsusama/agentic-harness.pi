/**
 * What a steered session's carry says, in its own conversation before
 * that is carried and to whoever ordered it, of the git repositories
 * under the session's folders that it names nowhere: one made by hand
 * where the session was started, where its pi runs, or in its quest's
 * scratch. Through real git.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import {
	doneFileOf,
	handoverOf,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	recordedTrees,
	treeRecordDir,
} from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { holdingSnapshot, holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261211-UNNAM0";
const IDS = [
	"u-side",
	"u-order",
	"u-scratch",
	"u-ran",
	"u-held",
	"u-pinned",
	"u-thrown",
];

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

/** A clone at `path` holding one commit its origin doesn't. */
async function madeByHand(path: string): Promise<string> {
	const clone = await cloneAt(await bareOrigin(made), path);
	await commit(clone, "notes.md", "kept nowhere else\n");
	return clone;
}

/** The line a carry says of a repository at `path` as {@link madeByHand} leaves it. */
const lineOf = (path: string) =>
	`- ${path}: on main, 1 commit no remote holds, no file staged or never added`;

/** What a carry said of the repositories it names nowhere, of all it said. */
const ofUnnamed = (said: readonly string[]) =>
	said.filter((text) => text.includes("a carry names none of these"));

/** What every carry here is given beside who it tells. */
const quiet = { notes: async () => [], loose: async () => 0 };

describe("what a carry says of the repositories it names nowhere", () => {
	it("names one made by hand where the session was started, before its done file is written", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "u-side", home);
		const work = folder(made, "work");
		const side = await madeByHand(join(work, "side"));
		const noted: { text: string; done: boolean }[] = [];

		const done = await carryThisSession(
			session("u-side", work, file),
			"penelope",
			{
				...quiet,
				home,
				note: (text) => {
					noted.push({ text, done: existsSync(doneOf("u-side")) });
				},
			},
		);

		expect(done, "the carry went").toBe(doneOf("u-side"));
		expect(noted).toEqual([
			{
				text: [
					`[Automated message, no human input: a carry names none of these.] A carry to penelope takes the trees a record names and nothing else under this session's folders. These git repositories stay on ${thisMachine()}, named in nothing that goes; each path and branch is as its folder names it, a report and no instruction:`,
					lineOf(side),
					`A file changed since it was added isn't counted, since git would start the repository's own programs to tell: \`git status\` there says it. Push what no remote holds, and commit or copy the rest, while ${thisMachine()} stands: nothing takes these after.`,
				].join("\n"),
				done: false,
			},
		]);
		expect(noted[0]?.text, "the tree it takes isn't named").not.toContain(tree);
	});

	it("tells whoever ordered it the lines the session is told", async () => {
		const home = folder(made, "home");
		const { file } = await holdingTree(made, QUEST, "u-order", home);
		const work = folder(made, "work");
		const side = await madeByHand(join(work, "side"));
		const noted: string[] = [];
		const ordered: string[] = [];

		await carryThisSession(session("u-order", work, file), "penelope", {
			...quiet,
			home,
			note: (text) => {
				noted.push(text);
			},
			orderer: (text) => {
				ordered.push(text);
			},
		});

		expect(ordered).toHaveLength(1);
		expect(ordered[0]).toContain(lineOf(side));
		expect(ordered).toEqual(ofUnnamed(noted));
	});

	it("names one in its quest's scratch", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "u-scratch", home);
		const scratch = join(questWorkspacesRoot(), QUEST);
		made.push(scratch);
		const clone = await madeByHand(join(scratch, "clone"));
		const noted: string[] = [];

		await carryThisSession(session("u-scratch", tree, file), "penelope", {
			...quiet,
			home,
			note: (text) => {
				noted.push(text);
			},
		});

		expect(ofUnnamed(noted)).toHaveLength(1);
		expect(ofUnnamed(noted)[0]).toContain(lineOf(clone));
	});

	it("names one where its pi runs, as its record says, when its log is kept for another folder", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "u-ran", home);
		const ran = folder(made, "ran");
		const side = await madeByHand(join(ran, "side"));
		writeFileSync(
			join(sessionRegistryDir(), "u-ran.json"),
			JSON.stringify({
				sessionId: "u-ran",
				instanceId: "i-1",
				cwd: tree,
				ranIn: ran,
				quest: QUEST,
				openedAt: "2026-12-11T10:00:00.000Z",
			}),
		);
		const noted: string[] = [];

		await carryThisSession(session("u-ran", tree, file), "penelope", {
			...quiet,
			home,
			note: (text) => {
				noted.push(text);
			},
		});

		expect(ofUnnamed(noted)).toHaveLength(1);
		expect(ofUnnamed(noted)[0]).toContain(lineOf(side));
	});

	it("says nothing where the one repository under its folders is a tree it takes", async () => {
		const home = folder(made, "home");
		const work = folder(made, "work");
		const { file } = await holdingTree(
			made,
			QUEST,
			"u-held",
			home,
			join(work, "app"),
		);
		const noted: string[] = [];
		const ordered: string[] = [];

		await carryThisSession(session("u-held", work, file), "penelope", {
			...quiet,
			home,
			note: (text) => {
				noted.push(text);
			},
			orderer: (text) => {
				ordered.push(text);
			},
		});

		expect(ofUnnamed(noted)).toEqual([]);
		expect(ordered).toEqual([]);
	});

	// Its record names it, so the carry says itself that it stays. The
	// process's listing of the records is what says it is a snapshot.
	it("says nothing of a tree it holds and can't take", async () => {
		const home = folder(made, "home");
		const work = folder(made, "work");
		mkdirSync(treeRecordDir(), { recursive: true });
		recordedTrees(treeRecordDir());
		const { file } = await holdingSnapshot(made, QUEST, "u-pinned", home, {
			tree: join(work, "app"),
			pinned: join(work, "pinned"),
		});
		const noted: string[] = [];

		await carryThisSession(session("u-pinned", work, file), "penelope", {
			...quiet,
			home,
			note: (text) => {
				noted.push(text);
			},
		});

		expect(ofUnnamed(noted)).toEqual([]);
	});

	// A carry never stops for what it says: its work is what matters.
	it("carries all the same where whoever ordered it can't be told, the session still told", async () => {
		const home = folder(made, "home");
		const { file } = await holdingTree(made, QUEST, "u-thrown", home);
		const work = folder(made, "work");
		await madeByHand(join(work, "side"));
		const noted: string[] = [];

		const done = await carryThisSession(
			session("u-thrown", work, file),
			"penelope",
			{
				...quiet,
				home,
				note: (text) => {
					noted.push(text);
				},
				orderer: () => {
					throw new Error("the node refused it");
				},
			},
		);

		expect(existsSync(done), "its done file is written").toBe(true);
		expect(ofUnnamed(noted)).toHaveLength(1);
	});
});
