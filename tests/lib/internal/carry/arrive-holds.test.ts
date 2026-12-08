/**
 * What an arrival writes in the work broker's records, through real
 * git: each tree it made or fetched, named for the session that came
 * with it, so a carry onward from here finds the trees it holds.
 */

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { holdArrived } from "../../../../lib/internal/carry/arrival-holds.ts";
import {
	type ArrivalLine,
	type Arriving,
	arrive,
} from "../../../../lib/internal/carry/arrive.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { treesHeldByNow } from "../../../../lib/internal/work-records.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	arrivals,
	fakeClock,
	QUEST,
	SESSION,
	scratchOf,
} from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import {
	carriedFrom,
	PLACE,
	roomOf,
	type TestRoom,
	TREES,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried } = arrivals(made);

/** A room's own folders, as an arrival on it is given them. */
const foldersOf = ({ trees, store, making, aside }: TestRoom) => ({
	trees,
	store,
	making,
	aside,
});

/**
 * Arrives at `home` with the work broker's records kept in `records`,
 * keeping every line said of a tree.
 */
async function arriveWith(
	home: string,
	from: string,
	records: string,
	where: Partial<Pick<Arriving, "room" | "session">> = {},
) {
	const said: ArrivalLine[] = [];
	// Spread in, since an arrival from before this took no records.
	const given = { records, ...where };
	const whole = await arrive({
		exec,
		from,
		session: SESSION,
		home,
		scratch: scratchOf(from),
		sessions: folder(made, "store"),
		clock: fakeClock(),
		say: (line) => said.push(line),
		timed: () => {},
		takeNotes: async (_quest, notes) => notes.length,
		trees: join(home, TREES),
		...given,
	});
	return { whole, trees: said.filter((line) => line.kind === "tree") };
}

/** Commits a file in the arrived tree at `tree`, as the session there would. */
async function commitHere(tree: string): Promise<string> {
	await git(tree, "config", "user.email", "test@example.com");
	await git(tree, "config", "user.name", "Test");
	await git(tree, "config", "commit.gpgsign", "false");
	return commit(tree, "here.txt", "made where it arrived\n");
}

/** Each record `records` holds, as it was written. */
function written(records: string): Record<string, unknown>[] {
	if (!existsSync(records)) return [];
	return readdirSync(records)
		.filter((name) => name.endsWith(".json"))
		.map((name) => JSON.parse(readFileSync(join(records, name), "utf8")));
}

/**
 * Carries the session on from `home`, where it ran in `cwd`, with the
 * trees the records in `records` say it holds; answers each tree its
 * done file names, by where it lies and the commit it stood at.
 */
async function carriedOn(home: string, records: string, cwd: string) {
	const into = join(folder(made, "onward"), QUEST, "handover", "arrived");
	await carryAway({
		exec,
		into,
		home,
		quest: QUEST,
		session: { id: SESSION, cwd },
		trees: await treesHeldByNow(SESSION, records),
	});
	const handover = readHandover(doneFileOf(into, SESSION));
	return {
		trees: handover?.trees.map((tree) => [tree.path, tree.head]),
		cwd: handover?.cwd,
	};
}

describe("a session that arrives with a tree", () => {
	it("names it in its done file when it is carried on, at the commit it made here", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");

		const { whole } = await arriveWith(home, from, records);
		const tree = join(home, "src", "app");
		const head = await commitHere(tree);

		expect(whole, "it arrived whole").toBe(true);
		expect((await carriedOn(home, records, tree)).trees).toEqual([
			["~/src/app", head],
		]);
	});

	it("names a tree made in a room's shared trees as it lies under the room's home", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE);
		const records = join(folder(made, "records"), "cut");

		const { whole } = await arriveWith(room.home, from, records, {
			room: foldersOf(room),
		});
		const tree = join(room.home, ...PLACE);
		const head = await commitHere(tree);

		expect(whole, "it arrived whole").toBe(true);
		expect((await carriedOn(room.home, records, tree)).trees).toEqual([
			[`~/${PLACE.join("/")}`, head],
		]);
	});

	it("names the folder its pi ran in on a room as it lies under home, though a pi reads a folder by its real path", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE);
		const records = join(folder(made, "records"), "cut");
		await arriveWith(room.home, from, records, { room: foldersOf(room) });
		const ranIn = join(realpathSync(join(room.home, ...PLACE)), "lib");
		mkdirSync(ranIn);

		const { cwd } = await carriedOn(room.home, records, ranIn);

		expect(cwd).toBe(`~/${PLACE.join("/")}/lib`);
	});

	it("names that folder so however it is written, and one outside the room's trees as it stands", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE);
		const records = join(folder(made, "records"), "cut");
		await arriveWith(room.home, from, records, { room: foldersOf(room) });
		const tree = realpathSync(join(room.home, ...PLACE));
		mkdirSync(join(tree, "lib"));
		// Another way to the tree, lying outside home as the tree does.
		const other = join(folder(made, "other"), "way");
		symlinkSync(tree, other);
		const outside = folder(made, "outside");

		const through = await carriedOn(room.home, records, join(other, "lib"));
		const beside = await carriedOn(room.home, records, outside);

		expect(through.cwd, "through another link").toBe(
			`~/${PLACE.join("/")}/lib`,
		);
		expect(beside.cwd, "outside the room's trees").toBe(outside);
	});

	it("names a folder outside every tree it holds as it stands", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");
		await arriveWith(home, from, records);
		const outside = folder(made, "outside");

		const { cwd } = await carriedOn(home, records, outside);

		expect(cwd).toBe(outside);
	});

	it("is written down as the work tool writes a tree a session took up, under no process's name", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");

		await arriveWith(home, from, records);

		// No owners: a record all of whose processes ended reads as spent,
		// and the process arriving ends before the session's pi starts.
		expect(written(records)).toEqual([
			{
				identity: {
					key: expect.stringMatching(/^carried-src-app-[0-9a-f]{8}$/),
					shareable: false,
				},
				path: join(home, "src", "app"),
				providerId: "carried",
				sessions: [SESSION],
				usedAt: expect.any(Number),
			},
		]);
	});

	it("files a tree among the work tool's under its folder's name, as git's worktree where it is one", async () => {
		const origin = await bareOrigin(made);
		const { from } = await carriedFrom(made, origin, [TREES, "app-topic"]);
		const cloning = folder(made, "arriving");
		const cutting = folder(made, "arriving");
		await cloneAt(origin, join(cutting, "src", "origin"));
		const cloned = join(folder(made, "records"), "cut");
		const cut = join(folder(made, "records"), "cut");

		await arriveWith(cloning, from, cloned);
		await arriveWith(cutting, from, cut);

		expect(written(cloned)).toEqual([
			expect.objectContaining({
				identity: { key: "app-topic", shareable: false },
				path: join(cloning, TREES, "app-topic"),
				providerId: "carried",
			}),
		]);
		expect(written(cut)).toEqual([
			expect.objectContaining({
				identity: { key: "app-topic", shareable: false },
				path: join(cutting, TREES, "app-topic"),
				providerId: "git-worktree",
			}),
		]);
	});

	it("files a worktree lying outside the work tool's trees as the carry's, since it may be the person's own", async () => {
		const { origin, from } = await carried();
		const home = folder(made, "arriving");
		const checkout = await cloneAt(origin, join(home, "src", "origin"));
		const tree = join(home, "src", "app");
		await git(checkout, "worktree", "add", "-q", "--detach", tree);
		const records = join(folder(made, "records"), "cut");

		const { trees } = await arriveWith(home, from, records);

		expect(trees).toEqual([expect.objectContaining({ did: "fetched" })]);
		expect(written(records)).toEqual([
			expect.objectContaining({ path: tree, providerId: "carried" }),
		]);
	});

	it("files a tree among the work tool's as the carry's where git won't say what it is", async () => {
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");
		const tree = join(home, TREES, "app-topic");

		const unheld = await holdArrived(
			{
				// Git fails, having said two folders that differ all the same.
				exec: async () => ({ code: 128, stdout: "/a\n/b\n", stderr: "" }),
				records,
				trees: join(home, TREES),
				home,
				session: SESSION,
			},
			tree,
		);

		expect(unheld, "it was written").toBeUndefined();
		expect(written(records)).toEqual([
			expect.objectContaining({ path: tree, providerId: "carried" }),
		]);
	});

	it("joins the record a tree already has here, keeping who cut it and who else holds it", async () => {
		const { origin, from } = await carried();
		const home = folder(made, "arriving");
		const tree = await cloneAt(origin, join(home, "src", "app"));
		const records = join(folder(made, "records"), "cut");
		const owner = { pid: 1, startedAt: 1 };
		createTreeMemory(records).remember({
			identity: { key: "worktree-app-main", shareable: false },
			path: tree,
			providerId: "git-worktree",
			owners: [owner],
			sessions: ["s-other"],
		});
		// Another tree's record, filed first, which the arrival leaves alone.
		const beside = {
			identity: { key: "a-tree-beside", shareable: false },
			path: home,
			providerId: "git-worktree",
			sessions: ["s-beside"],
		};
		createTreeMemory(records).remember(beside);

		const { trees } = await arriveWith(home, from, records);

		expect(trees).toEqual([expect.objectContaining({ did: "fetched" })]);
		expect(written(records)).toEqual([
			beside,
			{
				identity: { key: "worktree-app-main", shareable: false },
				path: tree,
				providerId: "git-worktree",
				owners: [owner],
				sessions: ["s-other", SESSION],
				usedAt: expect.any(Number),
			},
		]);
	});

	it("writes one record however often it arrives", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");

		await arriveWith(home, from, records);
		await arriveWith(home, from, records);

		expect(written(records).map((record) => record.sessions)).toEqual([
			[SESSION],
		]);
	});

	// The session placed is the one the done file names, so its record
	// names that one too, whatever name the file was asked for under.
	it("names the session its done file names, where the file lies under another's name", async () => {
		const { from } = await carried();
		copyFileSync(doneFileOf(from, SESSION), doneFileOf(from, "s-asked"));
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");

		await arriveWith(home, from, records, { session: "s-asked" });

		expect(written(records)).toEqual([
			expect.objectContaining({ sessions: [SESSION] }),
		]);
	});

	it("writes none for a tree it refused", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		mkdirSync(join(home, "src", "app"), { recursive: true });
		writeFileSync(join(home, "src", "app", "theirs.txt"), "not a tree\n");
		const records = join(folder(made, "records"), "cut");

		const { trees } = await arriveWith(home, from, records);

		expect(trees).toEqual([expect.objectContaining({ did: "refused" })]);
		expect(written(records)).toEqual([]);
	});

	it("writes none for trees carried under the quest's own id, which no session held", async () => {
		const origin = await bareOrigin(made);
		const leaving = folder(made, "leaving");
		const tree = await cloneAt(origin, join(leaving, "src", "app"));
		await git(tree, "checkout", "-q", "-b", "topic");
		const from = join(folder(made, "scratch"), QUEST, "handover", "desk");
		await carryAway({
			exec,
			into: from,
			home: leaving,
			quest: QUEST,
			session: { id: QUEST, cwd: "~" },
			trees: [tree],
		});
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");
		const said: ArrivalLine[] = [];

		await arrive({
			exec,
			from,
			session: QUEST,
			home,
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => said.push(line),
			timed: () => {},
			takeNotes: async (_quest, notes) => notes.length,
			trees: join(home, TREES),
			records,
		});

		expect(said).toContainEqual(expect.objectContaining({ did: "cloned" }));
		expect(written(records)).toEqual([]);
	});

	it("still arrives where the records can't be written, saying on the tree's line what that costs", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const records = join(folder(made, "records"), "cut");
		writeFileSync(records, "a file where the records' folder goes\n");

		const { whole, trees } = await arriveWith(home, from, records);

		expect(whole, "the tree still arrived").toBe(true);
		expect(trees).toEqual([
			{
				kind: "tree",
				path: join(home, "src", "app"),
				branch: "topic",
				did: "cloned",
				unheld: expect.stringMatching(
					/^The work tool's records couldn't be written to say this session holds it, so a carry onward from here leaves it behind until they can: .+/,
				),
			},
		]);
	});
});
