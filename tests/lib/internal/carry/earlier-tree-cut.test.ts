/**
 * A session carried back to the room whose work tool cut its tree,
 * through real git: that tree has no carry's record, only the work
 * tool's, so it is put aside for the carried one only where the
 * carried one builds on it, and stays as it stood otherwise. Once
 * it has come back, the tree that stands there is one an arrival
 * made, and the record says so. A record whose word names another
 * folder than the one standing says nothing of that one, which is
 * then judged as before any arrival, by what the carried tree
 * builds on, save that the carries the record lists still count.
 */

import {
	cpSync,
	existsSync,
	readdirSync,
	readFileSync,
	renameSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { notOwnEarlier } from "../../../../lib/internal/carry/earlier-tree.ts";
import { doneFileOf } from "../../../../lib/internal/carry/handover.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { CARRIED } from "../../../../lib/internal/work-records.ts";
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
import {
	arriveOn,
	carriedAgain,
	printOf,
	rewritten,
	roomOf,
	type TestRoom,
} from "./support/room.ts";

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

/** What is said of a carry that came to the tree that stands there before. */
const CAME_BEFORE =
	"this carry arrived here before, so what stands there holds what the session did since";

/** What is said of a carry whose done file says no time it was written. */
const SAYS_NO_TIME =
	"its done file doesn't say when it was written, so this carry can't be told from one that arrived here before";

/** What is said where the record names another folder than the one standing, for good. */
const NOT_THE_FOLDER =
	"the work tool's records don't say an arrival made the folder that stands there, so it may be one put there since, which stays until a person moves it out of the place";

/** The same of a tree the work tool cut, which a carry that builds on it still clears. */
const NEITHER_THE_FOLDER_NOR_BUILT_ON =
	"the work tool's records don't say an arrival made the folder that stands there, nor does it stand on the carried tree's branch at a commit the carried one builds on";

/** The key the room's work tool filed its tree under. */
const CUT = "cut-by-the-room";

/** The record of the tree the room's work tool cut, as `records` reads now. */
const cutRecord = (records: string) =>
	createTreeMemory(records)
		.recall()
		.find((tree) => tree.identity.key === CUT);

/**
 * The session carried from `room` with its `tree` there to a far room,
 * where it arrives and `far` is done in its tree, and carried back:
 * the handover that comes back, and the tree on the far room.
 */
async function awayAndBack(
	room: TestRoom,
	tree: string,
	far: (tree: string) => Promise<unknown>,
) {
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
	const other = await roomOf(made, room.origin);
	await arriveOn(made, other, away, {
		records: join(folder(made, "records"), "far"),
	});
	const there = join(other.trees, "app", "src");
	await far(there);
	const from = join(folder(made, "scratch"), QUEST, "handover", "far");
	await carryAway({
		exec,
		into: from,
		home: other.home,
		quest: QUEST,
		session: { id: SESSION, cwd: there },
		trees: [there],
		room: other,
		whole: true,
	});
	return { from, there };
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
		identity: { key: CUT, shareable: false },
		path: tree,
		providerId: "git-worktree",
		sessions: since.sessions ?? [SESSION],
	});
	const { from, there } = await awayAndBack(
		room,
		tree,
		since.far ?? ((at) => committedIn(at, "since.txt")),
	);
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

/** Has the done file of the handover at `from` say no time it was written. */
function sayNoTime(from: string): void {
	const file = doneFileOf(from, SESSION);
	const { at: _was, ...timeless } = JSON.parse(readFileSync(file, "utf8"));
	writeFileSync(file, JSON.stringify(timeless));
}

describe("a session carried back to the room whose work tool cut its tree", () => {
	// A harness from before carries were told apart by their time
	// writes a done file with none. No record here lists which carries
	// came, so on a first return that isn't asked.
	it("has that tree put aside where the done file that comes back says no time it was written", async () => {
		const { room, records, from } = await backToTheRoomThatCutIt();
		sayNoTime(from);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
	});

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

describe("the tree a session came back to on the room that cut its first", () => {
	/** When the carry at `from` says its done file was written. */
	const carryAt = (from: string): string =>
		JSON.parse(readFileSync(doneFileOf(from, SESSION), "utf8")).at;

	it("is written down as the folder an arrival made, with its carry, on the work tool's own record", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();

		await arriveOn(made, room, from, { records });

		expect(cutRecord(records), "the work tool's record").toMatchObject({
			path: tree,
			providerId: "git-worktree",
			sessions: [SESSION],
			arrived: { stood: standsAs(tree), carries: [carryAt(from)] },
		});
	});

	it("keeps a later carry that finds it as carried, so that one started again moves nothing either", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const later = "2031-01-01T00:00:00.000Z";
		const again = carriedAgain(made, from, later);

		const { tree: line } = await arriveOn(made, room, again, { records });

		expect(line, "what it said of the tree").toMatchObject({ did: "fetched" });
		expect(cutRecord(records)?.arrived, "what its record says").toEqual({
			stood: standsAs(tree),
			carries: [carryAt(from), later],
		});
	});

	it("stays as it stands where the same carry arrives again after its branch was wound back", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		await git(tree, "reset", "-q", "--soft", "HEAD~1");
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(stays(CAME_BEFORE));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
	});

	it("is put aside whole where the session comes back again with only an edit made since", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const again = await awayAndBack(room, tree, async (there) =>
			writeFileSync(join(there, "README.md"), "changed again\n"),
		);
		// As the carry away left it: git writes its index afresh as it looks.
		const stood = printOf(tree);

		const {
			whole,
			why,
			tree: line,
		} = await arriveOn(made, room, again.from, { records });

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		const aside = String(line?.kind === "tree" ? line.earlier : undefined);
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed again\n",
		);
	});

	it("is put aside where the session comes back again with a commit made since, and both carries are kept", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const again = await awayAndBack(room, tree, (there) =>
			committedIn(there, "again.txt"),
		);

		const { whole } = await arriveOn(made, room, again.from, { records });

		expect(whole, "it arrived whole").toBe(true);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
		expect(cutRecord(records)?.arrived, "what its record says").toEqual({
			stood: standsAs(tree),
			carries: [carryAt(from), carryAt(again.from)],
		});
	});

	// A return killed between its rename and its record's write, or one
	// whose write failed, leaves the record naming the folder put aside.
	it.each<[string, unknown, string[]]>([
		[
			"names a folder that stands there no longer",
			{ stood: "1:2:3", carries: ["2030-01-01T00:00:00.000Z"] },
			["2030-01-01T00:00:00.000Z"],
		],
		["names no folder", { carries: [] }, []],
		["says its folder as no text", { stood: 7 }, []],
		["says nothing of how it came", {}, []],
		["says how it came as none", null, []],
	])(
		"is put aside for a carry that builds on it where its record %s, and the record is put right, keeping the carries it listed",
		async (_what, arrived, listed) => {
			const { room, records, tree, from } = await backToTheRoomThatCutIt();
			await arriveOn(made, room, from, { records });
			rewritten(records, (record) => ({ ...record, arrived }));
			const again = await awayAndBack(room, tree, (there) =>
				committedIn(there, "again.txt"),
			);

			const { whole, why } = await arriveOn(made, room, again.from, {
				records,
			});

			expect(why, "why it was refused").toBeUndefined();
			expect(whole, "it arrived whole").toBe(true);
			expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
			expect(cutRecord(records)?.arrived, "what its record says").toEqual({
				stood: standsAs(tree),
				carries: [...listed, carryAt(again.from)],
			});
		},
	);

	// Only the record's word of its folder is read past: the carries it
	// lists came to this place, whichever folder stood there, and one
	// of them started again is never a return with work since.
	it.each<[string, (carry: string) => object]>([
		["names another folder", (carry) => ({ stood: "1:2:3", carries: [carry] })],
		["names no folder", (carry) => ({ carries: [carry] })],
	])(
		"stays as it stands where its record %s and lists the carry that arrives again after its branch was wound back",
		async (_what, arrived) => {
			const { room, records, tree, from } = await backToTheRoomThatCutIt();
			await arriveOn(made, room, from, { records });
			rewritten(records, (record) => ({
				...record,
				arrived: arrived(carryAt(from)),
			}));
			await git(tree, "reset", "-q", "--soft", "HEAD~1");
			const stood = printOf(tree);

			const { whole, why } = await arriveOn(made, room, from, { records });

			expect(why).toBe(stays(CAME_BEFORE));
			expect(whole, "it arrived whole").toBe(false);
			expect(printOf(tree), "everything in the tree").toBe(stood);
			expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
		},
	);

	it("stays as it stands where its record names another folder and the carry that comes says no time it was written", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		rewritten(records, (record) => ({
			...record,
			arrived: { stood: "1:2:3", carries: [] },
		}));
		const again = await awayAndBack(room, tree, (there) =>
			committedIn(there, "again.txt"),
		);
		sayNoTime(again.from);
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, again.from, { records });

		expect(why).toBe(stays(SAYS_NO_TIME));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
	});

	// The cost that stays. A return whose record's write was lost is on
	// no list, so started again it is known only by git, which says the
	// tree wound back is one the carried tree builds on.
	it("is put aside whole where its record names another folder and doesn't list the carry that arrives again after its branch was wound back", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		rewritten(records, (record) => ({
			...record,
			arrived: { stood: "1:2:3", carries: [] },
		}));
		await git(tree, "reset", "-q", "--soft", "HEAD~1");
		const stood = printOf(tree);

		const {
			whole,
			why,
			tree: line,
		} = await arriveOn(made, room, from, { records });

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		const aside = String(line?.kind === "tree" ? line.earlier : undefined);
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
	});

	// Nothing tells a stale word from an honest one whose folder was
	// made again since: both name a folder that stands there no longer.
	// So a copy put at the place is judged by git too, and kept whole.
	it("is put aside whole where the folder its record names was made again at the place since, and the carried tree builds on it", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const again = await awayAndBack(room, tree, (there) =>
			committedIn(there, "again.txt"),
		);
		const elsewhere = join(folder(made, "elsewhere"), "src");
		renameSync(tree, elsewhere);
		cpSync(elsewhere, tree, { recursive: true });
		const stood = printOf(tree);

		const {
			whole,
			why,
			tree: line,
		} = await arriveOn(made, room, again.from, { records });

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		const aside = String(line?.kind === "tree" ? line.earlier : undefined);
		expect(printOf(aside), "everything in the copy put aside").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
	});

	it("stays as it stands where its record names another folder and the session comes back with only an edit made since", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		rewritten(records, (record) => ({
			...record,
			arrived: { stood: "1:2:3", carries: [] },
		}));
		const again = await awayAndBack(room, tree, async (there) =>
			writeFileSync(join(there, "README.md"), "changed again\n"),
		);
		// As the carry away left it: git writes its index afresh as it looks.
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, again.from, { records });

		expect(why).toBe(stays(NEITHER_THE_FOLDER_NOR_BUILT_ON));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(1);
	});

	// Nothing says a word is stale where the place can't be looked at,
	// so there it is asked as it stands, whatever the carried tree
	// builds on.
	it.each<[string, object]>([
		["names a folder", { stood: "1:2:3", carries: [] }],
		["names no folder", { carries: [] }],
	])(
		"isn't the session's own where no folder can be looked at there and its record %s",
		async (_what, arrived) => {
			const records = join(folder(made, "records"), "unseen");
			const gone = join(folder(made, "gone"), "src");
			writeFileSync(gone, "a file, where the tree stood\n");
			await createTreeMemory(records).remember({
				identity: { key: CUT, shareable: false },
				path: gone,
				providerId: "git-worktree",
				sessions: [SESSION],
			});
			rewritten(records, (record) => ({ ...record, arrived }));

			expect(
				notOwnEarlier(
					{ records, session: SESSION, carry: "2030-01-01T00:00:00.000Z" },
					gone,
					gone,
					() => false,
					() => [],
					undefined,
					true,
				),
			).toBe(NOT_THE_FOLDER);
		},
	);

	// A carry's own record is the only word there is of a tree no work
	// tool cut, so one that names another folder is never read past.
	it("stays as it stands where a carry's own record names the place too, and another folder", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		await createTreeMemory(records).remember({
			identity: { key: "filed-by-a-carry", shareable: false },
			path: tree,
			providerId: CARRIED,
			sessions: [SESSION],
		});
		rewritten(records, (record) => ({
			...record,
			arrived: { stood: "1:2:3", carries: [] },
		}));
		const again = await awayAndBack(room, tree, (there) =>
			committedIn(there, "again.txt"),
		);
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, again.from, { records });

		expect(why).toBe(stays(NOT_THE_FOLDER));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});

	// Two records can name one place, and a carry is on record where
	// either lists it, whichever is read first.
	it.each([
		["the work tool's own", (provider: unknown) => provider !== CARRIED],
		["a carry's own", (provider: unknown) => provider === CARRIED],
	])(
		"stays as it stands where two records name the place and only %s lists the carry that arrives again",
		async (_which, lists) => {
			const { room, records, tree, from } = await backToTheRoomThatCutIt();
			await arriveOn(made, room, from, { records });
			await createTreeMemory(records).remember({
				identity: { key: "filed-by-a-carry", shareable: false },
				path: tree,
				providerId: CARRIED,
				sessions: [SESSION],
			});
			const folder = standsAs(tree);
			rewritten(records, (record) => ({
				...record,
				arrived: {
					stood: folder,
					carries: lists(record.providerId) ? [carryAt(from)] : [],
				},
			}));
			await git(tree, "reset", "-q", "--soft", "HEAD~1");
			const stood = printOf(tree);

			const { whole, why } = await arriveOn(made, room, from, { records });

			expect(why).toBe(stays(CAME_BEFORE));
			expect(whole, "it arrived whole").toBe(false);
			expect(printOf(tree), "everything in the tree").toBe(stood);
		},
	);

	// A record keeps the carries that came to its tree, never the ones
	// that left it: one this room wrote long ago, arriving again, is a
	// carry the record has not heard of.
	it("is put aside whole, its commit kept, for a carry not on record that brings less than it holds", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const ahead = await committedIn(tree, "here.txt");
		const stood = printOf(tree);
		const unheard = carriedAgain(made, from, "2031-01-01T00:00:00.000Z");

		const { whole, tree: line } = await arriveOn(made, room, unheard, {
			records,
		});

		expect(whole, "it arrived whole").toBe(true);
		const aside = String(line?.kind === "tree" ? line.earlier : undefined);
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(await git(aside, "rev-parse", "HEAD")).toBe(ahead);
		expect(await git(tree, "rev-parse", "HEAD")).not.toBe(ahead);
	});

	it("stays as it stands where the carry it first came back by arrives again", async () => {
		const { room, records, tree, from } = await backToTheRoomThatCutIt();
		await arriveOn(made, room, from, { records });
		const again = await awayAndBack(room, tree, (there) =>
			committedIn(there, "again.txt"),
		);
		await arriveOn(made, room, again.from, { records });
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(stays(CAME_BEFORE));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "the trees put aside").toHaveLength(2);
	});
});
