/**
 * A carry away from a cloud room starts no program a tree's own
 * settings name (lib/internal/carry/carry-away.ts): a fenced command
 * there writes those settings, and the carry's git runs outside every
 * fence. Through real git and real programs, each of which leaves a
 * mark where it ran; the same carry off a room shows the mark is one
 * the program does leave.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createGitRebaser } from "../../../../lib/core/work/index.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import { staysHere } from "../../../../lib/internal/carry/stays-here.ts";
import { git } from "../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere } from "./support/resting.ts";
import { roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * A session's tree in a room's shared trees, with a commit no remote
 * has, a change and a file never added, and a program beside the room
 * that marks where it ran and then does `does`.
 */
async function treeOnRoom(does: string) {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const tree = await cloneAt(origin, join(room.trees, "app", "src"));
	await git(tree, "checkout", "-q", "-b", "topic");
	await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	writeFileSync(join(tree, "draft.txt"), "never added\n");
	const ran = folder(made, "ran");
	const mark = join(ran, "mark");
	const program = join(ran, "program.sh");
	writeFileSync(program, `#!/bin/sh\necho ran >> '${mark}'\n${does}\n`, {
		mode: 0o755,
	});
	/** Carries the tree away, from a room or from a machine that is none. */
	const carried = async (onRoom: boolean) => {
		const away = await carryAway({
			exec,
			into: join(folder(made, "scratch"), QUEST, "handover", "room"),
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: tree },
			trees: [tree],
			...(onRoom ? { room } : {}),
		});
		return away.trees[0];
	};
	return { room, tree, program, mark, carried };
}

/** Each setting that names a program by a name the tree chooses, and what has git start it. */
const BY_NAME = [
	["a clean filter", "filter.theirs.clean", "* filter=theirs", "cat"],
	["a textconv driver", "diff.theirs.textconv", "* diff=theirs", 'cat "$1"'],
] as const;

describe("a carry away from a cloud room", () => {
	it("starts no filesystem monitor the tree's settings name, and carries the tree", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);

		const went = await carried(true);

		expect(went).toMatchObject({ kind: "carried", path: tree });
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	it.each(BY_NAME)(
		"starts no program %s of the tree's names, and leaves the tree here saying which setting",
		async (_, setting, attribute, does) => {
			const { tree, program, mark, carried } = await treeOnRoom(does);
			await git(tree, "config", setting, program);
			writeFileSync(join(tree, ".gitattributes"), `${attribute}\n`);

			const went = await carried(true);

			expect(went).toMatchObject({ kind: "refused", path: tree });
			expect(went?.kind === "refused" ? went.why : "").toContain(
				`name a program for ${setting}`,
			);
			expect(existsSync(mark), "the program ran").toBe(false);
		},
	);

	// Before a carry, a room it would go to is asked of with the trees'
	// own git, their settings as they stand: which branch a tree is on,
	// and whether a rebase is halted in it. Neither reads the tree's
	// files, so git starts none of the programs its settings name.
	it("starts no program in the looks before it, which ask only where a tree's head stands", async () => {
		const { tree, program, mark } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);
		await git(tree, "config", "core.pager", program);
		await git(tree, "config", "core.editor", program);
		await git(tree, "config", "core.hooksPath", dirname(program));

		expect(await staysHere(exec, tree), "on a branch, it goes").toBe(false);
		expect(
			await createGitRebaser({ exec }).halted(tree),
			"no rebase is halted in it",
		).toBe(false);

		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// The checkout a snapshot was cut from being gone is read from git
	// having given up there, which settings put aside mustn't hide.
	it("still leaves a snapshot whose checkout is gone where it is, as on any machine", async () => {
		const { room } = await treeOnRoom("exit 1");
		const snapshot = join(room.trees, "snapshot-local-gone");
		mkdirSync(snapshot);
		writeFileSync(
			join(snapshot, ".git"),
			`gitdir: ${join(room.trees, "gone", ".git", "worktrees", "snapshot-local-gone")}\n`,
		);

		const away = await carryAway({
			exec,
			into: join(folder(made, "scratch"), QUEST, "handover", "room"),
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: snapshot },
			trees: [snapshot],
			pinned: [snapshot],
			room,
		});

		expect(away.trees).toEqual([
			{
				kind: "skipped",
				path: snapshot,
				why: expect.stringMatching(
					/^The work tool pinned it as a snapshot and the checkout it was cut from, ".+\/gone", is gone/u,
				),
			},
		]);
	});
});

// A quest's rest goes by two doors, a resting session's trees with
// its log and the quest's own under its id: each is the room's git.
describe("what is left of a quest carried away from a cloud room", () => {
	it.each([
		["a resting session's tree", true],
		["a tree of the quest's own", false],
	] as const)(
		"starts no filesystem monitor the settings of %s name",
		async (_, resting) => {
			const { room, tree, program, mark } = await treeOnRoom("exit 1");
			await git(tree, "config", "core.fsmonitor", program);
			const said: RestLine[] = [];

			await carryRest({
				exec,
				into: join(folder(made, "scratch"), QUEST, "handover", "room"),
				home: room.home,
				here: questHere(
					resting
						? {
								resting: [{ id: SESSION, cwd: tree }],
								held: [{ path: tree, sessions: [SESSION] }],
							}
						: { trees: [tree] },
				),
				room,
				say: (line) => said.push(line),
				clock: { now: () => 0 },
				timed: () => undefined,
			});

			expect(said).toContainEqual(
				expect.objectContaining({ kind: "tree", path: tree, did: "carried" }),
			);
			expect(existsSync(mark), "the program ran").toBe(false);
		},
	);
});

// What the cases above would miss without it: that each program is
// one git does start for a carry's commands where nothing is put aside.
describe("the same carry away from a machine that is no room", () => {
	it("starts the filesystem monitor the tree's settings name", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);

		await carried(false);

		expect(existsSync(mark), "the program ran").toBe(true);
	});

	it.each(BY_NAME)(
		"starts the program %s of the tree's names",
		async (_, setting, attribute, does) => {
			const { tree, program, mark, carried } = await treeOnRoom(does);
			await git(tree, "config", setting, program);
			writeFileSync(join(tree, ".gitattributes"), `${attribute}\n`);

			await carried(false);

			expect(existsSync(mark), "the program ran").toBe(true);
		},
	);
});
