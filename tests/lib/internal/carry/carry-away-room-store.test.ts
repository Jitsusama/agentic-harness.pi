/**
 * A carry away from a cloud room brings what the room's store lacks
 * (lib/core/work/carry.ts, lib/internal/carry/carry-away.ts). A tree
 * arriving on a room is made from that room's store alone, with origin
 * asked nothing (room-tree.ts), and a room's store holds the branches
 * its image came with: one pushed since is on origin and in no store.
 * A bundle that left out whatever a remote holds left such a branch
 * out, and its session was lost at arrival for a commit only origin
 * held. Through real git: a store, a tree that borrows it as a room
 * seats one, and a second room to arrive on.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carryAway,
	carryQuestTrees,
} from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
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
import { arriveOn, heldByName, roomOf, type TestRoom } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * A tree seated on `room` as a room seats one: a repository of its own
 * that borrows the room's store, `origin` its remote, on `branch` cut
 * from its view of origin's main.
 */
async function seated(
	room: TestRoom,
	origin: string,
	branch = "topic",
): Promise<string> {
	const led = join(room.trees, "app", "src");
	mkdirSync(led, { recursive: true });
	await git(led, "init", "-q");
	writeFileSync(
		join(led, ".git", "objects", "info", "alternates"),
		`${join(room.store, "objects")}\n`,
	);
	await git(led, "remote", "add", "origin", origin);
	await git(led, "config", "user.email", "test@example.com");
	await git(led, "config", "user.name", "Test");
	await git(led, "config", "commit.gpgsign", "false");
	await git(led, "fetch", "-q", "origin", "main");
	await git(led, "checkout", "-q", "-b", branch, "origin/main");
	return led;
}

/** Moves origin's main on by a commit made elsewhere; answers it. */
async function mainMoved(origin: string): Promise<string> {
	const elsewhere = await cloneAt(
		origin,
		join(folder(made, "elsewhere"), "src"),
	);
	const later = await commit(elsewhere, "later.txt", "made since\n");
	await git(elsewhere, "push", "-q", "origin", "main");
	return later;
}

/** Makes `branch` on origin, a commit past its main; answers the commit. */
async function branchMade(origin: string, branch: string): Promise<string> {
	const elsewhere = await cloneAt(
		origin,
		join(folder(made, "elsewhere"), "src"),
	);
	await git(elsewhere, "checkout", "-q", "-b", branch);
	const file = `${branch.replaceAll("/", "-")}.txt`;
	const tip = await commit(elsewhere, file, "made elsewhere\n");
	await git(elsewhere, "push", "-q", "origin", branch);
	return tip;
}

/** Moves origin's `branch` on by a commit made elsewhere; answers it. */
async function branchMoved(origin: string, branch: string): Promise<string> {
	const elsewhere = await cloneAt(
		origin,
		join(folder(made, "elsewhere"), "src"),
	);
	await git(elsewhere, "checkout", "-q", branch);
	const file = `${branch.replaceAll("/", "-")}-later.txt`;
	const tip = await commit(elsewhere, file, "made since\n");
	await git(elsewhere, "push", "-q", "origin", branch);
	return tip;
}

/**
 * Merges origin's `branch` into its main elsewhere, by a commit of the
 * merge's own: main holds the branch's commits and never stood at one.
 */
async function mergedIntoMain(origin: string, branch: string): Promise<string> {
	const elsewhere = await cloneAt(
		origin,
		join(folder(made, "elsewhere"), "src"),
	);
	const theirs = `origin/${branch}`;
	await git(elsewhere, "merge", "-q", "--no-ff", "-m", "merged", theirs);
	await git(elsewhere, "push", "-q", "origin", "main");
	return git(elsewhere, "rev-parse", "HEAD");
}

/** Commits on the tree's branch and pushes it; answers the commit. */
async function pushed(led: string, branch = "topic"): Promise<string> {
	const head = await commit(led, "work.txt", "pushed\n");
	await git(led, "push", "-q", "-u", "origin", branch);
	return head;
}

/**
 * Carries the tree at `led` away from `room`, or from the same folders
 * as a machine that is no room; answers the handover it went into and
 * how its done file names the tree.
 */
async function carried(room: TestRoom, led: string, onRoom = true) {
	const into = join(folder(made, "scratch"), QUEST, "handover", "room");
	const away = await carryAway({
		exec,
		into,
		home: room.home,
		quest: QUEST,
		session: { id: SESSION, cwd: led },
		trees: [led],
		...(onRoom ? { room } : {}),
		whole: true,
	});
	const [tree] = readHandover(away.file)?.trees ?? [];
	return { into, tree };
}

/** An origin, a room whose store is a store of it, and a second such room. */
async function twoRooms() {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const far = await roomOf(made, origin);
	const base = await git(room.store, "rev-parse", "main");
	return { origin, room, far, base };
}

describe("a carry away from a room, of a tree whose pushed branch the room's store lacks", () => {
	it("bundles the pushed commits, needing only what the store holds", async () => {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);

		const { into, tree } = await carried(room, led);

		expect(tree?.head).toBe(head);
		expect(tree?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(tree?.bundle, "a bundle went with it").toBeDefined();
		expect(
			existsSync(join(into, tree?.bundle ?? "none")),
			"and lies in the handover",
		).toBe(true);
	});

	it("arrives whole on another room whose store lacks the branch too, with origin asked nothing", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);
		writeFileSync(join(led, "README.md"), "changed, never committed\n");
		writeFileSync(join(led, "draft.txt"), "never added\n");
		const { into } = await carried(room, led);

		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(arrived.whole, "the arrival is whole").toBe(true);
		expect(await git(tree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("topic");
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${base}`);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed, never committed\n",
		);
		expect(readFileSync(join(tree, "draft.txt"), "utf8")).toBe("never added\n");
	});

	// git lists a tree's remote branches by name, and the pushed branch
	// holds the commit it was cut from as surely as main does.
	it("names a branch the store holds as where its base was, though the pushed branch's name sorts first", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin, "alpha");
		const head = await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${base}`);
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("bundles the commits pushed and those made since together", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin);
		await pushed(led);
		const head = await commit(led, "since.txt", "never pushed\n");

		const { into, tree } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(tree?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(join(far.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
	});

	it("goes so too as a tree of its quest that no session holds", async () => {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		await pushed(led);
		const into = join(folder(made, "scratch"), QUEST, "handover", "room");

		const { trees } = await carryQuestTrees(
			exec,
			[led],
			into,
			room.home,
			QUEST,
			undefined,
			undefined,
			[],
			room,
		);

		const [one] = trees;
		expect(one?.kind === "carried" ? one.tree.needs : one).toEqual([
			{ commit: base, on: "origin/main" },
		]);
	});

	it("leaves out what the store holds of main where the tree's own view of main is past it", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin);
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "main");
		const head = await pushed(led);

		const { into, tree } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(tree?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		const there = join(far.trees, "app", "src");
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(there, "rev-parse", "HEAD")).toBe(head);
	});

	// No remote branch of the tree stands at what the store holds of
	// main, so nothing but the store can say which name holds it.
	it("names main as where its base was where the tree's view of main is past the store's, though the pushed branch's name sorts first", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin, "alpha");
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "main");
		const head = await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(arrived.tree, "and nothing is held aside").not.toHaveProperty(
			"unsure",
		);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${base}`);
	});

	it("names main so too where the branch was cut past the store's main", async () => {
		const { origin, room, far, base } = await twoRooms();
		const later = await mainMoved(origin);
		const led = await seated(room, origin, "alpha");
		const head = await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await git(tree, "rev-parse", "HEAD~1")).toBe(later);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${base}`);
	});

	it("names the store's branch that holds its base, not one that stands before it", async () => {
		const origin = await bareOrigin(made);
		await git(origin, "branch", "aside", "main");
		const room = await roomOf(made, origin);
		const far = await roomOf(made, origin);
		const later = await mainMoved(origin);
		await git(room.store, "fetch", "-q", "upstream", "main:main");
		await git(far.store, "fetch", "-q", "upstream", "main:main");
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "aside");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: later, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${later}`,
		);
	});

	// Every branch of the store cut past the commit holds it, and git
	// lists them by name: the branch the store is on is the one a tree
	// is cut from, so it is the view a tree arrives needing.
	it("names the branch the store is on, though another the store holds has the base behind it and sorts first", async () => {
		const origin = await bareOrigin(made);
		await branchMade(origin, "develop");
		const room = await roomOf(made, origin);
		const far = await roomOf(made, origin);
		const base = await git(room.store, "rev-parse", "main");
		await branchMoved(origin, "develop");
		const led = await seated(room, origin);
		await git(led, "fetch", "-q", "origin", "develop");
		await pushed(led);

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${base}`,
		);
	});

	it("names the store's main where it has moved on since the branch was cut", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin, "alpha");
		await mainMoved(origin);
		await git(room.store, "fetch", "-q", "upstream", "main:main");
		await git(far.store, "fetch", "-q", "upstream", "main:main");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${base}`,
		);
	});

	it("names the branch the store is on though it has moved on, where another the store holds stands at the commit", async () => {
		const origin = await bareOrigin(made);
		await git(origin, "branch", "aside", "main");
		const room = await roomOf(made, origin);
		const far = await roomOf(made, origin);
		const base = await git(room.store, "rev-parse", "main");
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "aside");
		await mainMoved(origin);
		await git(room.store, "fetch", "-q", "upstream", "main:main");
		await git(far.store, "fetch", "-q", "upstream", "main:main");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(await git(room.store, "rev-parse", "aside")).toBe(base);
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${base}`,
		);
	});

	it("names a branch standing at the commit where the store is on no branch", async () => {
		const origin = await bareOrigin(made);
		await branchMade(origin, "develop");
		const room = await roomOf(made, origin);
		const base = await git(room.store, "rev-parse", "main");
		await git(room.store, "update-ref", "--no-deref", "HEAD", base);
		const led = await seated(room, origin);
		await git(led, "fetch", "-q", "origin", "develop");
		await pushed(led);

		const { tree: went } = await carried(room, led);

		expect(went?.bundle, "a bundle went with it").toBeDefined();
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("names main where the store holds it only as its view of a remote's", async () => {
		const { origin, room, far } = await twoRooms();
		const later = await mainMoved(origin);
		const viewed = "main:refs/remotes/upstream/main";
		await git(room.store, "fetch", "-q", "upstream", viewed);
		await git(far.store, "fetch", "-q", "upstream", viewed);
		const led = await seated(room, origin, "alpha");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: later, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${later}`,
		);
	});

	// The tree's own view of main stands past the commit, so the tree
	// would name the pushed branch, the first of its own by name.
	it("names main so where the tree's view of main has moved past the store's view of it", async () => {
		const { origin, room, far } = await twoRooms();
		const later = await mainMoved(origin);
		const viewed = "main:refs/remotes/upstream/main";
		await git(room.store, "fetch", "-q", "upstream", viewed);
		await git(far.store, "fetch", "-q", "upstream", viewed);
		const led = await seated(room, origin, "alpha");
		await branchMoved(origin, "main");
		await git(led, "fetch", "-q", "origin", "main");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: later, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/main ${later}`,
		);
	});

	// Neither the branch the store is on nor one standing at the commit
	// holds it: the first of the store's that does, by name, is named.
	it("names the store's branch that holds the commit where it is not the store's own and has moved on", async () => {
		const { origin, room, far } = await twoRooms();
		const release = await branchMade(origin, "release");
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "release");
		await git(led, "reset", "-q", "--hard", "origin/release");
		await branchMoved(origin, "release");
		await git(room.store, "fetch", "-q", "upstream", "release:release");
		await git(far.store, "fetch", "-q", "upstream", "release:release");
		await git(led, "fetch", "-q", "origin", "release");
		const head = await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.needs).toEqual([{ commit: release, on: "origin/release" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(
			`refs/remotes/origin/release ${release}`,
		);
	});

	it("leaves out a commit the store holds under another name, where a branch the tree views stands at it", async () => {
		const { origin, room, far } = await twoRooms();
		const release = await branchMade(origin, "release");
		// Under that name alone: no view of the remote's branch beside it.
		const renamed = ["fetch", "-q", "--refmap=", "upstream", "release:old"];
		await git(room.store, ...renamed);
		await git(far.store, ...renamed);
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "release");
		await git(led, "reset", "-q", "--hard", "origin/release");
		const head = await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: release, on: "origin/release" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(
			arrived.tree,
			"held aside, by the name it stood under",
		).toMatchObject({ unsure: expect.stringContaining("origin/release") });
		expect(await git(join(far.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
	});

	// An arrival that could hold a base under no branch's name leaves a
	// tree with no view of origin until its next fetch.
	it("bundles a pushed branch from a tree whose only view of origin is that branch, its base held aside by the arrival that made it", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin);
		await git(led, "update-ref", `refs/carry/needed/${base}`, base);
		await git(led, "update-ref", "-d", "refs/remotes/origin/main");
		const head = await pushed(led);

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.bundle, "a bundle went with it").toBeDefined();
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree), "its view of main is back").toBe(
			`refs/remotes/origin/main ${base}`,
		);
	});

	// git shortens a name only as far as it stays one thing's, so a
	// store's branch is asked by its whole name.
	it("bundles that tree so too where the store holds a tag of its branch's name", async () => {
		const { origin, room, base } = await twoRooms();
		await git(room.store, "tag", "main", base);
		const led = await seated(room, origin);
		await git(led, "update-ref", "-d", "refs/remotes/origin/main");
		await pushed(led);

		const { tree: went } = await carried(room, led);

		expect(went?.bundle, "a bundle went with it").toBeDefined();
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("bundles what the tree fetched of main itself, where it was cut past the store's main", async () => {
		const { origin, room, far, base } = await twoRooms();
		const later = await mainMoved(origin);
		const led = await seated(room, origin);
		const head = await pushed(led);

		const { into, tree } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(tree?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		const there = join(far.trees, "app", "src");
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(there, "rev-parse", "HEAD")).toBe(head);
		expect(await git(there, "rev-parse", "HEAD~1")).toBe(later);
	});

	it("is still refused on a room whose store is behind the one it left, for the commit it was cut from", async () => {
		const { origin, room, far } = await twoRooms();
		const later = await mainMoved(origin);
		await git(room.store, "fetch", "-q", "upstream", "main:main");
		const led = await seated(room, origin);
		await pushed(led);

		const { into, tree } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(tree?.needs).toEqual([{ commit: later, on: "origin/main" }]);
		expect(arrived.why).toBe(
			`It needs ${later} from origin/main, which the room's store doesn't hold yet, so arrive again once the store has caught up with origin.`,
		);
	});
});

describe("a carry away from a room is as it was", () => {
	it("where the store holds the pushed branch: no bundle, and its head needed of the branch", async () => {
		const { origin, room } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);
		await git(room.store, "fetch", "-q", "upstream", "topic:topic");

		const { tree } = await carried(room, led);

		expect(tree?.bundle, "no bundle").toBeUndefined();
		expect(tree?.needs).toEqual([{ commit: head, on: "origin/topic" }]);
	});

	it("where the branch was never pushed and the store holds what it was cut from", async () => {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		await commit(led, "work.txt", "never pushed\n");

		const { tree } = await carried(room, led);

		expect(tree?.bundle, "a bundle went with it").toBeDefined();
		expect(tree?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	// The store holds what such a branch was cut from, so the bundle is
	// as for any machine; the name is still the store's to say.
	it("but for the name where another branch the tree views sorts first, which is the store's main", async () => {
		const { origin, room, far, base } = await twoRooms();
		const led = await seated(room, origin);
		await branchMade(origin, "alpha");
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "alpha", "main");
		const head = await commit(led, "work.txt", "never pushed\n");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(arrived.tree, "and nothing is held aside").not.toHaveProperty(
			"unsure",
		);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${base}`);
	});

	it("and so for a tree with nothing to bundle, whose head the store holds", async () => {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		await branchMade(origin, "alpha");
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "alpha", "main");

		const { tree: went } = await carried(room, led);

		expect(went?.bundle, "no bundle").toBeUndefined();
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("off a room: a pushed branch goes as its head, needed of origin", async () => {
		const { origin, room } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);

		const { tree } = await carried(room, led, false);

		expect(tree?.bundle, "no bundle").toBeUndefined();
		expect(tree?.needs).toEqual([{ commit: head, on: "origin/topic" }]);
	});

	it("for a tree of another repository, none of which the store holds, though it has a main of its own", async () => {
		const { origin, room } = await twoRooms();
		await mainMoved(origin);
		await git(room.store, "fetch", "-q", "upstream", "main:main");
		const apart = join(folder(made, "apart"), "origin.git");
		await git(folder(made, "anywhere"), "init", "-q", "--bare", apart);
		const led = await cloneAt(apart, join(room.trees, "app", "src"));
		await git(led, "symbolic-ref", "HEAD", "refs/heads/main");
		await commit(led, "apart.txt", "another repository\n");
		await git(led, "push", "-q", "-u", "origin", "main");
		await git(led, "checkout", "-q", "-b", "topic");
		const head = await pushed(led);

		const { tree } = await carried(room, led);

		expect(tree?.bundle, "no bundle").toBeUndefined();
		expect(tree?.needs).toEqual([{ commit: head, on: "origin/topic" }]);
	});

	it("where the room's store can't be read", async () => {
		const { origin, room } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);
		const unread = { ...room, store: join(room.trees, "no-store.git") };

		const { tree } = await carried(unread, led);

		expect(tree?.bundle, "no bundle").toBeUndefined();
		expect(tree?.needs).toEqual([{ commit: head, on: "origin/topic" }]);
	});
});

// The branch a store is on holds every commit merged into it, and it
// stood only at those on its own line: its first parents.
describe("a need is named by a branch that stood at its commit", () => {
	it("names the branch a tree was cut from, not the store's own, which only merged it", async () => {
		const origin = await bareOrigin(made);
		const develop = await branchMade(origin, "develop");
		await mergedIntoMain(origin, "develop");
		const room = await roomOf(made, origin);
		const far = await roomOf(made, origin);
		const led = await seated(room, origin);
		await git(led, "fetch", "-q", "origin", "develop");
		await git(led, "reset", "-q", "--hard", "origin/develop");
		const head = await commit(led, "work.txt", "never pushed\n");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(went?.needs).toEqual([{ commit: develop, on: "origin/develop" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(
			`refs/remotes/origin/develop ${develop}`,
		);
	});

	it("names a pushed branch by itself where the store's own has merged it since", async () => {
		const { origin, room } = await twoRooms();
		const led = await seated(room, origin);
		const head = await pushed(led);
		await mergedIntoMain(origin, "topic");
		const both = ["fetch", "-q", "upstream", "main:main", "topic:topic"];
		await git(room.store, ...both);

		const { tree: went } = await carried(room, led);

		expect(went?.bundle, "no bundle").toBeUndefined();
		expect(went?.needs).toEqual([{ commit: head, on: "origin/topic" }]);
	});

	// The store on develop, and main standing at the commit: the branch
	// the store is on is read from the store, whatever its name.
	it("names the branch the store is on where that is not main", async () => {
		const origin = await bareOrigin(made);
		await branchMade(origin, "develop");
		const room = await roomOf(made, origin);
		const base = await git(room.store, "rev-parse", "main");
		await git(room.store, "symbolic-ref", "HEAD", "refs/heads/develop");
		const led = await seated(room, origin);
		await git(led, "fetch", "-q", "origin", "develop");
		await pushed(led);

		const { tree: went } = await carried(room, led);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/develop" }]);
	});

	it("names the first by name of two the store holds past the commit, neither its own", async () => {
		const { origin, room } = await twoRooms();
		const release = await branchMade(origin, "release");
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "release");
		await git(led, "reset", "-q", "--hard", "origin/release");
		await git(origin, "branch", "beta", "release");
		await branchMoved(origin, "beta");
		await branchMoved(origin, "release");
		const both = ["fetch", "-q", "upstream", "release:release", "beta:beta"];
		await git(room.store, ...both);
		await git(led, "fetch", "-q", "origin", "release", "beta");
		await pushed(led, "alpha");

		const { tree: went } = await carried(room, led);

		expect(went?.needs).toEqual([{ commit: release, on: "origin/beta" }]);
	});

	it("names a branch whose name has a slash, held as the store's view of a remote's", async () => {
		const { origin, room, far } = await twoRooms();
		const feature = await branchMade(origin, "feature/x");
		const viewed = "feature/x:refs/remotes/upstream/feature/x";
		await git(room.store, "fetch", "-q", "upstream", viewed);
		await git(far.store, "fetch", "-q", "upstream", viewed);
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "feature/x");
		await git(led, "reset", "-q", "--hard", "origin/feature/x");
		await pushed(led, "alpha");

		const { into, tree: went } = await carried(room, led);
		const arrived = await arriveOn(made, far, into);

		expect(went?.needs).toEqual([{ commit: feature, on: "origin/feature/x" }]);
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(await heldByName(join(far.trees, "app", "src"))).toBe(
			`refs/remotes/origin/feature/x ${feature}`,
		);
	});

	// git lists a name asked for and every name under it: asked of
	// `release`, a store holding `release/1.0` answers with that.
	it("names no branch of the store's that the tree doesn't view, though its name begins as one the tree views", async () => {
		const { origin, room } = await twoRooms();
		const cut = await branchMade(origin, "release/1.0");
		const led = await seated(room, origin, "alpha");
		await git(led, "fetch", "-q", "origin", "release/1.0");
		await git(led, "reset", "-q", "--hard", cut);
		await git(led, "update-ref", "-d", "refs/remotes/origin/release/1.0");
		await git(led, "update-ref", "refs/remotes/origin/release", cut);
		await branchMoved(origin, "release/1.0");
		const under = "release/1.0:release/1.0";
		await git(room.store, "fetch", "-q", "--refmap=", "upstream", under);
		await pushed(led, "alpha");

		const { tree: went } = await carried(room, led);

		expect(went?.needs).toEqual([{ commit: cut, on: "origin/release" }]);
	});
});

describe("a carry from a machine that is no room names a need from its tree", () => {
	/** A tree that fetched an `alpha` cut past main, and never pushed. */
	async function fetchedAlpha(mainMoves: boolean) {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		await branchMade(origin, "alpha");
		if (mainMoves) await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "alpha", "main");
		await commit(led, "work.txt", "never pushed\n");
		return { origin, room, base, led };
	}

	it("by a branch standing at the commit, though another sorts first", async () => {
		const { room, base, led } = await fetchedAlpha(false);

		const { tree: went } = await carried(room, led, false);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("by the first by name where none stands at the commit", async () => {
		const { room, base, led } = await fetchedAlpha(true);

		const { tree: went } = await carried(room, led, false);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/alpha" }]);
	});

	// A tree arriving is given `origin` alone, so a need named by another
	// remote's branch is one it can't fetch.
	it("by the first remote's branch, though a second remote's stands at the commit", async () => {
		const { origin, room, base, led } = await fetchedAlpha(true);
		const second = join(folder(made, "second"), "second.git");
		await git(led, "clone", "-q", "--bare", origin, second);
		await git(second, "update-ref", "refs/heads/main", base);
		await git(led, "remote", "add", "upstream", second);
		await git(led, "fetch", "-q", "upstream", "main");

		const { tree: went } = await carried(room, led, false);

		expect(await git(led, "rev-parse", "upstream/main")).toBe(base);
		expect(went?.needs).toEqual([{ commit: base, on: "origin/alpha" }]);
	});
});
