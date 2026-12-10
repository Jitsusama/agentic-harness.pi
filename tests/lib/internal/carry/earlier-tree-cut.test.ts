/**
 * A session carried back to the room whose work tool cut its tree,
 * through real git: that tree has no carry's record, only the work
 * tool's, so it is put aside for the carried one only where the
 * carried one builds on it, and stays as it stood otherwise.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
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
import { arriveOn, printOf, roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** How a refusal reads where the tree that stands there stays. */
const stays = (why: string) =>
	`The tree that stands there isn't as it was carried: it is on another branch or commit, or holds work of its own, and in a room's shared trees an arrival only makes a tree, never writes into one. Nor is it put aside for the carried one, so that no tree another may be working in is moved from under it: ${why}.`;

/** What is said of a tree no carry made that the carried one doesn't build on. */
const NOT_BUILT_ON =
	"the work tool's records don't say a carry made it, nor does it stand on the carried tree's branch at a commit the carried one builds on";

/** A commit of `file` in a tree an arrival made, which names nobody to commit as. */
async function committedIn(tree: string, file: string): Promise<string> {
	writeFileSync(join(tree, file), "made since it left\n");
	await git(tree, "add", file);
	await git(
		tree,
		"-c",
		"user.email=far@example.com",
		"-c",
		"user.name=Far",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-q",
		"-m",
		`add ${file}`,
	);
	return git(tree, "rev-parse", "HEAD");
}

/** What is done since a session left the room that cut its tree. */
interface Since {
	/** In the tree as it arrived on the far room; a commit where left out. */
	readonly far?: (tree: string) => Promise<unknown>;
	/** In the tree it left on the room that cut it; nothing where left out. */
	readonly left?: (tree: string) => Promise<unknown>;
	/** The sessions the work tool's record names; the session alone where left out. */
	readonly sessions?: string[];
}

/**
 * A tree a room's work tool cut for a session, on a branch with a
 * commit no remote has and a file never added; carried to a far room,
 * where it arrived; worked in there; and carried back: the room, its
 * records, the tree it left there, the handover that comes back and
 * the commit it comes back at.
 */
async function backToTheRoomThatCutIt(since: Since = {}) {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const tree = await cloneAt(origin, join(room.trees, "app", "src"));
	await git(tree, "checkout", "-q", "-b", "topic");
	await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "draft.txt"), "never added\n");
	const records = join(folder(made, "records"), "cut");
	await createTreeMemory(records).remember({
		identity: { key: "cut-by-the-room", shareable: false },
		path: tree,
		providerId: "git-worktree",
		sessions: since.sessions ?? [SESSION],
	});
	const away = join(folder(made, "scratch"), QUEST, "handover", "room");
	await carryAway({
		exec,
		into: away,
		home: room.home,
		quest: QUEST,
		session: { id: SESSION, cwd: tree },
		trees: [tree],
		room,
		whole: true,
	});
	const far = await roomOf(made, origin);
	await arriveOn(made, far, away, {
		records: join(folder(made, "records"), "far"),
	});
	const there = join(far.trees, "app", "src");
	await (since.far ?? ((at) => committedIn(at, "since.txt")))(there);
	const from = join(folder(made, "scratch"), QUEST, "handover", "far");
	await carryAway({
		exec,
		into: from,
		home: far.home,
		quest: QUEST,
		session: { id: SESSION, cwd: there },
		trees: [there],
		room: far,
		whole: true,
	});
	await since.left?.(tree);
	return {
		room,
		records,
		tree,
		from,
		head: await git(there, "rev-parse", "HEAD"),
		stood: printOf(tree),
	};
}

describe("a session carried back to the room whose work tool cut its tree", () => {
	it("has that tree put aside whole, and the carried one made in its place, where it comes back with a commit made since", async () => {
		const { room, records, tree, from, head, stood } =
			await backToTheRoomThatCutIt({
				far: async (there) => {
					await committedIn(there, "since.txt");
					writeFileSync(join(there, "README.md"), "changed since\n");
				},
			});

		const {
			whole,
			why,
			tree: line,
		} = await arriveOn(made, room, from, { records });

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		const [kept, ...more] = readdirSync(room.aside);
		expect(more, "what else was put aside").toEqual([]);
		expect(kept).toMatch(/^app\+src\.earlier-\d+$/);
		const aside = join(room.aside, kept ?? "");
		expect(line, "what it said of the tree").toMatchObject({
			did: "cloned",
			earlier: aside,
		});
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed since\n",
		);
		expect(readFileSync(join(tree, "draft.txt"), "utf8")).toBe("never added\n");
	});

	it("is left as it stands by the same carry arriving again", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const stood = printOf(tree);

		const { whole, tree: line } = await arriveOn(made, room, from, { records });

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "what it said of the tree").toMatchObject({ did: "fetched" });
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
	});

	// The carried tree must build on the one that stands there: only
	// then is what stands there known to be older than what comes.
	it.each<[string, Since]>([
		[
			"it comes back with only an edit made since",
			{
				far: async (there) =>
					writeFileSync(join(there, "README.md"), "changed since\n"),
			},
		],
		[
			"the tree it left was committed in since",
			{ left: (tree) => commit(tree, "here.txt", "made on the room\n") },
		],
		[
			"the tree it left stands on another branch at the same commit",
			{ left: (tree) => git(tree, "checkout", "-q", "-b", "other") },
		],
		[
			"the tree it left stands on no branch",
			{ left: (tree) => git(tree, "checkout", "-q", "--detach") },
		],
	])("stays as it stood where %s", async (_what, since) => {
		const { room, records, tree, from, stood } =
			await backToTheRoomThatCutIt(since);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(stays(NOT_BUILT_ON));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		// The folder for trees put aside may be made by the look before
		// the carried commits are here, which can't yet tell.
		expect(
			existsSync(room.aside) ? readdirSync(room.aside) : [],
			"the trees put aside",
		).toEqual([]);
	});

	it("stays as it stood where the records name another session on it too", async () => {
		const { room, records, tree, from, stood } = await backToTheRoomThatCutIt({
			sessions: [SESSION, "01b2-another"],
		});

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(
			stays(
				"the work tool's records don't say this session alone holds it, which stays until a person moves it out of the place",
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});

	it("stays as it stood where a pi on the room runs the session by now", async () => {
		const { room, records, tree, from, stood } = await backToTheRoomThatCutIt();

		const { whole, why } = await arriveOn(made, room, from, {
			records,
			runsHere: () => true,
		});

		expect(why).toBe(
			stays(
				"a pi on this machine runs this session by now, or its record here can't say that none does, so the tree may be the one it works in",
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});

	it("stays as it stood where a process works in it", async () => {
		const { room, records, tree, from, stood } = await backToTheRoomThatCutIt();

		const { whole, why } = await arriveOn(made, room, from, {
			records,
			working: () => [4242],
		});

		expect(why).toBe(stays("process 4242 works in it"));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});
});
