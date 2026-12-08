/**
 * A peer's presence says, where it can be read from afar, why a carry
 * to any room would be refused for a tree its session holds
 * (lib/internal/carry/room-takes.ts), so whoever chooses which session
 * to move to a room needn't order a carry to learn it stays.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { whenRefreshed } from "../../../../lib/internal/work-records.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { createPresences } from "../../../../lib/mesh/presence.ts";
import {
	REFUSES_ROOMS_CHARS,
	refusesRoomsSaid,
} from "../../../../lib/mesh/presence-rooms.ts";

let root: string;
const session = "01a1e0aa-0000-7000-8000-000000000301";
const other = "01a1e0aa-0000-7000-8000-000000000998";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-rooms-"));
});

afterEach(() => {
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
