/**
 * A peer's presence says, where it can be read from afar, why a carry
 * to any room would be refused for a tree its session holds
 * (lib/internal/carry/room-takes.ts), so whoever chooses which session
 * to move to a room needn't order a carry to learn it stays. A carry
 * takes its quest's trees with it, so a tree of the quest no room
 * takes is said too.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serializeQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { keepSeatSessions } from "../../../../lib/internal/quest/sessions/seat-sessions.ts";
import { whenRefreshed } from "../../../../lib/internal/work-records.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { createPresences } from "../../../../lib/mesh/presence.ts";
import {
	type QuestRead,
	REFUSES_ROOMS_CHARS,
	refusesRoomsSaid,
	roomsRefusedOf,
} from "../../../../lib/mesh/presence-rooms.ts";

let root: string;
const session = "01a1e0aa-0000-7000-8000-000000000301";
const other = "01a1e0aa-0000-7000-8000-000000000998";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-rooms-"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** The home a session would leave, and the broker's trees in it. */
function leaving() {
	const home = join(root, "home");
	return { home, trees: join(home, "state", "trees") };
}

/** A folder at `parts` under home, as a tree lies there. */
function treeAt(...parts: string[]): string {
	const at = join(leaving().home, ...parts);
	mkdirSync(at, { recursive: true });
	return at;
}

/** The broker's record `key` of the tree at `path`, held by `sessions`. */
function record(key: string, path: string, sessions: readonly string[]): void {
	mkdirSync(join(root, "cut"), { recursive: true });
	writeFileSync(
		join(root, "cut", `${key}.json`),
		JSON.stringify({
			identity: { key, shareable: false },
			path,
			providerId: "git",
			owners: [],
			sessions,
		}),
	);
}

const QUEST = "QEST-20261208-ROOMS1";

/**
 * The session on a quest whose README lists the trees at `trees`, on
 * this machine unless `host` names another, and the sessions
 * `sessions`.
 */
function onQuest(
	trees: readonly string[],
	sessions: readonly string[] = [],
	host: string = hostname(),
): void {
	mkdirSync(join(root, "quests", QUEST), { recursive: true });
	writeFileSync(
		join(root, "quests", QUEST, "README.md"),
		`${serializeQuestFrontMatter({
			id: QUEST,
			kind: "quest",
			parent: null,
			status: "active",
			priority: "active",
			rank: 1,
			started: "2026-12-08",
			updated: "2026-12-08",
			aliases: [],
			sessions: sessions.map((id) => ({ id })),
			trees: trees.map((path) => ({
				path,
				providerId: "git",
				host,
			})),
		})}\n# Rooms\n`,
	);
	mkdirSync(join(root, "sessions"), { recursive: true });
	writeFileSync(
		join(root, "sessions", `${session}.json`),
		JSON.stringify({ quest: QUEST }),
	);
}

/** A peer publishing in `presences`, leaving from the home under root. */
function peerOn(presences: ReturnType<typeof createPresences>) {
	return localPeer({
		session,
		cwd: root,
		records: {
			sessions: join(root, "sessions"),
			quests: join(root, "quests"),
			trees: join(root, "cut"),
		},
		presences,
		leaving: leaving(),
	});
}

/** A peer republished once its first reading of the records has landed. */
async function peerHavingRead() {
	const presences = createPresences(join(root, "presence"));
	const peer = peerOn(presences);
	await whenRefreshed(join(root, "cut"));
	peer.refresh();
	return { presences, peer };
}

describe("what a peer's presence says of rooms", () => {
	it("is why none would take it, naming the tree it holds where no room puts one", async () => {
		record("app", treeAt("src", "app"), [session]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"it holds ~/src/app, which no room takes",
		);
		peer.dispose();
	});

	it("names the first such tree by its path and counts the rest, the same at every publish", async () => {
		record("z-first-read", treeAt("src", "lib"), [session]);
		record("a-last-read", treeAt("src", "zed"), [session]);
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"it holds ~/src/lib and 1 more, which no room takes",
		);
		peer.dispose();
	});

	it("is nothing while every tree it holds lies where a room takes one", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		expect(
			Object.keys(presences.of(session) ?? {}),
			"absent, never null",
		).not.toContain("refusesRooms");
		peer.dispose();
	});

	it("is nothing of a tree only another session holds", async () => {
		record("theirs", treeAt("src", "theirs"), [other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	// A carry of the session takes every tree of its quest, all or none.
	it("names a tree its quest's README lists here where no room puts one", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		onQuest([treeAt("src", "listed")]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"its quest holds ~/src/listed, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	it("names a tree listed by its folder as the checkout standing in its src", async () => {
		const tree = treeAt("src", "dev");
		mkdirSync(join(tree, "src", ".git"), { recursive: true });
		onQuest([tree]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"its quest holds ~/src/dev/src, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	// A room makes such a tree in the trees its sessions share, so a quest
	// working in World's trees is one a mover may take.
	it("is nothing of a World tree of its quest, which a room makes at that name", async () => {
		const tree = treeAt("world", "trees", "app");
		mkdirSync(join(tree, "src", ".git"), { recursive: true });
		record("theirs", treeAt("world", "trees", "lib"), [other]);
		onQuest([tree], [session, other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	it("names a tree another session of its quest holds where no room puts one", async () => {
		record("theirs", treeAt("src", "theirs"), [other]);
		onQuest([], [session, other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"its quest holds ~/src/theirs, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	it("names the first of its quest's trees by its path and counts the rest", async () => {
		record("theirs", treeAt("src", "mid"), [other]);
		onQuest([treeAt("src", "zed"), treeAt("src", "app")], [other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"its quest holds ~/src/app and 2 more, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	it("is nothing of a tree its quest's README lists on another machine", async () => {
		onQuest([treeAt("src", "listed")], [], `${hostname()}-elsewhere`);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	// A README is a file a share brings and any session of the quest
	// edits: a path it lists is named only whole, and seen to stand.
	it.each([
		[
			"that isn't whole, though a folder stands there from here",
			// From wherever the tests run, so it stands by its making.
			() => relative(process.cwd(), treeAt("src", "from-here")),
		],
		["that can't be seen to stand", () => `/${"x".repeat(300)}`],
	])("is nothing of a path its quest's README lists %s", async (_, path) => {
		onQuest([path()]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	it("is nothing of a tree held by a session its quest doesn't list", async () => {
		record("theirs", treeAt("src", "theirs"), [other]);
		onQuest([], [session]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	// A room keeps the sessions it attached beside the README, not in it.
	it("names a tree held by a session a room keeps beside its quest's README", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/w.sock");
		record("theirs", treeAt("src", "theirs"), [other]);
		onQuest([], [session]);
		keepSeatSessions(join(root, "quests", QUEST), {
			sessions: [{ id: other }],
			gone: [],
		});
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"its quest holds ~/src/theirs, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	it("is nothing of a session kept beside the README where the machine is no room", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "");
		record("theirs", treeAt("src", "theirs"), [other]);
		onQuest([], [session]);
		keepSeatSessions(join(root, "quests", QUEST), {
			sessions: [{ id: other }],
			gone: [],
		});
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	it("names its own tree before its quest's", async () => {
		const own = treeAt("src", "own");
		record("own", own, [session]);
		record("theirs", treeAt("src", "theirs"), [other]);
		onQuest([own, treeAt("src", "listed")], [session, other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBe(
			"it holds ~/src/own, which no room takes",
		);
		peer.dispose();
	});

	it("is nothing while every tree of its quest lies where a room takes one", async () => {
		record("theirs", treeAt("state", "trees", "w-theirs"), [other]);
		onQuest([treeAt("state", "trees", "w-listed")], [other]);
		const { presences, peer } = await peerHavingRead();

		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});

	it("is said again as its quest's trees change", async () => {
		onQuest([]);
		const { presences, peer } = await peerHavingRead();
		expect(
			presences.of(session)?.refusesRooms,
			"nothing refuses yet",
		).toBeUndefined();

		onQuest([treeAt("src", "listed")]);
		peer.refresh();

		expect(presences.of(session)?.refusesRooms, "the tree listed").toBe(
			"its quest holds ~/src/listed, which no room takes, and a carry takes its quest's trees too",
		);
		peer.dispose();
	});

	it("is said again as the trees it holds change", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const { presences, peer } = await peerHavingRead();
		expect(
			presences.of(session)?.refusesRooms,
			"nothing refuses yet",
		).toBeUndefined();

		record("app", treeAt("src", "app"), [session]);
		peer.refresh();
		await whenRefreshed(join(root, "cut"));
		peer.refresh();

		expect(presences.of(session)?.refusesRooms, "the tree taken up").toBe(
			"it holds ~/src/app, which no room takes",
		);
		peer.dispose();
	});

	it("stands as its presence last said it until the process has read the records", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const presences = createPresences(join(root, "presence"));
		const first = localPeer({
			session,
			cwd: root,
			records: {
				sessions: join(root, "sessions"),
				quests: join(root, "quests"),
			},
			presences,
			leaving: leaving(),
		});
		const own = presences.of(session);
		if (own === undefined) throw new Error("the peer published nothing");
		expect(own.refusesRooms, "nothing with no records to read").toBe(undefined);
		first.dispose();
		const said = "it holds ~/src/said, which no room takes";
		writeFileSync(
			join(root, "presence", `${session}.json`),
			JSON.stringify({ ...own, refusesRooms: said }),
		);
		const peer = peerOn(presences);

		expect(
			presences.of(session)?.refusesRooms,
			"what it said, until the records are read",
		).toBe(said);
		await whenRefreshed(join(root, "cut"));
		peer.refresh();
		expect(
			presences.of(session)?.refusesRooms,
			"what the records say: nothing refuses",
		).toBeUndefined();
		peer.dispose();
	});
});

// Judging a tree looks at the disk, and a presence is published often,
// so the same trees are judged again only once half a minute has passed.
describe("what a session says of rooms, asked again and again", () => {
	it("judges the same trees once, and again half a minute on", async () => {
		const tree = treeAt("src", "app");
		record("app", tree, [session]);
		const clock = { at: 1_000 };
		const cut = join(root, "cut");
		const now = () => clock.at;
		const says = roomsRefusedOf(session, cut, undefined, leaving(), now);
		says();
		await whenRefreshed(cut);
		const first = says();
		// Gone from this machine, it is no longer a tree a carry would take.
		rmSync(tree, { recursive: true });
		clock.at += 29_000;
		const soon = says();
		clock.at += 2_000;

		expect(first, "judged").toEqual({
			refusesRooms: "it holds ~/src/app, which no room takes",
		});
		expect(soon, "not judged again yet").toEqual(first);
		expect(says(), "judged again").toEqual({});
	});

	it("judges at once the trees that changed", async () => {
		record("app", treeAt("src", "app"), [session]);
		const cut = join(root, "cut");
		const now = () => 1_000;
		const says = roomsRefusedOf(session, cut, undefined, leaving(), now);
		says();
		await whenRefreshed(cut);
		const first = says();
		record("lib", treeAt("src", "lib"), [session]);
		says();
		await whenRefreshed(cut);

		expect(first).toEqual({
			refusesRooms: "it holds ~/src/app, which no room takes",
		});
		expect(says()).toEqual({
			refusesRooms: "it holds ~/src/app and 1 more, which no room takes",
		});
	});

	/**
	 * The session's quest as each ask reads it: a README written in the
	 * last seconds is parsed anew at each read, so its front matter is
	 * another object each time, reading the same.
	 */
	function questListing(lists: {
		trees: string[];
		sessions: string[];
		dir?: string;
	}): () => QuestRead {
		return () => ({
			dir: lists.dir ?? join(root, "quests", QUEST),
			frontMatter: {
				id: QUEST,
				kind: "quest",
				parent: null,
				status: "active",
				priority: "active",
				rank: 1,
				started: "2026-12-08",
				updated: "2026-12-08",
				aliases: [],
				sessions: lists.sessions.map((id) => ({ id })),
				trees: lists.trees.map((path) => ({
					path,
					providerId: "git",
					host: hostname(),
				})),
			},
		});
	}

	const QUESTS_TREE =
		"its quest holds ~/src/listed, which no room takes, and a carry takes its quest's trees too";

	it("judges its quest's trees once while its README lists the same, though read anew each time", async () => {
		const tree = treeAt("src", "listed");
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const clock = { at: 1_000 };
		const cut = join(root, "cut");
		const says = roomsRefusedOf(
			session,
			cut,
			undefined,
			leaving(),
			() => clock.at,
			questListing({ trees: [tree], sessions: [] }),
		);
		says();
		await whenRefreshed(cut);
		const first = says();
		rmSync(tree, { recursive: true });
		clock.at += 29_000;
		const soon = says();
		clock.at += 2_000;

		expect(first, "judged").toEqual({ refusesRooms: QUESTS_TREE });
		expect(soon, "not judged again yet").toEqual(first);
		expect(says(), "judged again").toEqual({});
	});

	it("judges at once a quest whose README lists another tree", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const cut = join(root, "cut");
		const lists = { trees: [] as string[], sessions: [] };
		const says = roomsRefusedOf(
			session,
			cut,
			undefined,
			leaving(),
			() => 1_000,
			questListing(lists),
		);
		says();
		await whenRefreshed(cut);
		const first = says();
		lists.trees = [treeAt("src", "listed")];

		expect(first, "nothing refuses yet").toEqual({});
		expect(says(), "the tree listed").toEqual({ refusesRooms: QUESTS_TREE });
	});

	it("judges at once a quest whose README lists another session", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		record("theirs", treeAt("src", "listed"), [other]);
		const cut = join(root, "cut");
		const lists = { trees: [], sessions: [] as string[] };
		const says = roomsRefusedOf(
			session,
			cut,
			undefined,
			leaving(),
			() => 1_000,
			questListing(lists),
		);
		says();
		await whenRefreshed(cut);
		const first = says();
		lists.sessions = [other];

		expect(first, "nothing refuses yet").toEqual({});
		expect(says(), "its holder listed").toEqual({ refusesRooms: QUESTS_TREE });
	});

	// Its own trees and its README read the same, so nothing tells it of
	// a tree another session of the quest took up until the half minute.
	it("sees a tree another session of its quest took up only when its trees are judged again", async () => {
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		const clock = { at: 1_000 };
		const cut = join(root, "cut");
		const says = roomsRefusedOf(
			session,
			cut,
			undefined,
			leaving(),
			() => clock.at,
			questListing({ trees: [], sessions: [other] }),
		);
		says();
		await whenRefreshed(cut);
		const first = says();
		record("theirs", treeAt("src", "listed"), [other]);
		says();
		await whenRefreshed(cut);
		clock.at += 29_000;
		const soon = says();
		clock.at += 2_000;

		expect(first, "nothing refuses yet").toEqual({});
		expect(soon, "not judged again yet").toEqual({});
		expect(says(), "judged again").toEqual({ refusesRooms: QUESTS_TREE });
	});

	// A room keeps its own sessions beside the README, so the folder the
	// quest is read from decides its trees as much as what it lists.
	it("judges at once a quest read from another folder, listing the same", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/w.sock");
		record("taken", treeAt("state", "trees", "w-taken"), [session]);
		record("theirs", treeAt("src", "listed"), [other]);
		const seated = join(root, "quests", "seated");
		mkdirSync(seated, { recursive: true });
		keepSeatSessions(seated, { sessions: [{ id: other }], gone: [] });
		const cut = join(root, "cut");
		const lists: { trees: string[]; sessions: string[]; dir?: string } = {
			trees: [],
			sessions: [],
		};
		const says = roomsRefusedOf(
			session,
			cut,
			undefined,
			leaving(),
			() => 1_000,
			questListing(lists),
		);
		says();
		await whenRefreshed(cut);
		const first = says();
		lists.dir = seated;

		expect(first, "nothing refuses yet").toEqual({});
		expect(says(), "its room's session counted").toEqual({
			refusesRooms: QUESTS_TREE,
		});
	});
});

describe("what a presence read from disk says of rooms", () => {
	it("is its words on one line", () => {
		expect(
			refusesRoomsSaid("it holds ~/src/a\nb, which no room takes"),
		).toEqual({ refusesRooms: "it holds ~/src/a b, which no room takes" });
	});

	it.each([
		["nothing", undefined],
		["null", null],
		["no words", ""],
		["only a break", "\n"],
		["a number", 7],
		["a list", ["it holds a tree"]],
	])("is nothing where it says %s", (_, value) => {
		expect(refusesRoomsSaid(value)).toEqual({});
	});

	it("is cut to what a presence holds", () => {
		const said = refusesRoomsSaid(`it holds ~/src/${"a".repeat(2000)}`);

		expect(said.refusesRooms).toHaveLength(REFUSES_ROOMS_CHARS + 3);
		expect(said.refusesRooms, "marked as cut").toMatch(/a\.\.\.$/);
	});

	it("reaches a reader of the presence", () => {
		const presences = createPresences(join(root, "presence"));
		const peer = peerOn(presences);
		const own = presences.of(session);
		if (own === undefined) throw new Error("the peer published nothing");
		const file = join(root, "presence", `${session}.json`);
		writeFileSync(
			file,
			JSON.stringify({
				...own,
				refusesRooms: "it holds ~/src/a, which\nno room takes",
			}),
		);
		const read = presences.of(session)?.refusesRooms;
		writeFileSync(file, JSON.stringify({ ...own, refusesRooms: null }));

		expect(read).toBe("it holds ~/src/a, which no room takes");
		expect(presences.of(session)?.refusesRooms).toBeUndefined();
		peer.dispose();
	});
});
