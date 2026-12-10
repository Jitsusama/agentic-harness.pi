/**
 * A commit a room's store lacks, asked of origin for the tree that
 * needs it, through real git: the store fetches the branch its done
 * file names, once, from the remote it names at the tree's origin and
 * under its view of that remote, and nothing else in it is written.
 * What the store must be is in room-tree-store.test.ts.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { roomTree } from "../../../../lib/internal/carry/room-tree.ts";
import { git } from "../../../support/git-fixture.ts";
import { SESSION } from "./support/arriving.ts";
import { bareOrigin, commit, exec, removeAll } from "./support/machines.ts";
import {
	arriveOn,
	askedOrigin,
	carriedFrom,
	heldByName,
	needing,
	PLACE,
	printOf,
	roomOf,
	type TestRoom,
	visibleIn,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** How a refusal ends that a later arrival may mend. */
const AGAIN = "so arrive again once the store has caught up with origin.";

/** What the store is asked to fetch for `branch`, as git is told it. */
const asking = (branch: string) => [
	"--",
	"upstream",
	`+refs/heads/${branch}:refs/remotes/upstream/${branch}`,
];

/** The store's settings, and every name it holds but its view of the remote at origin. */
const ownOf = async (room: TestRoom) => ({
	settings: readFileSync(join(room.store, "config"), "utf8"),
	names: await git(
		room.store,
		"for-each-ref",
		"--format=%(refname) %(objectname)",
		"refs/heads",
		"refs/tags",
		"refs/remotes/origin",
	),
});

/** What the store holds as its view of the remote at origin. */
const viewOf = (room: TestRoom) =>
	git(
		room.store,
		"for-each-ref",
		"--format=%(refname) %(objectname)",
		"refs/remotes/upstream",
	);

/** A room, and a tree carried to it whose branch was pushed after the store's last fetch. */
async function pushedSince() {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const carried = await carriedFrom(made, origin, PLACE, async () => {}, {
		pushed: true,
	});
	return { room, origin, ...carried, tree: join(room.trees, "app", "src") };
}

describe("a commit a room's store lacks, asked of origin", () => {
	// As a move went: six trees refused, each for a head pushed to origin
	// that the room's store hadn't fetched, and the seat ran nowhere
	// until a hand fetched each branch there.
	it("is fetched by the store for a head that was pushed, and the tree arrives whole", async () => {
		const { room, from, head, tree } = await pushedSince();
		const before = await ownOf(room);

		const {
			whole,
			tree: line,
			ran,
		} = await arriveOn(made, room, from, { reaches: "origin" });

		expect(line).toMatchObject({
			did: "cloned",
			asked: expect.stringMatching(
				new RegExp(
					`^Its store fetched topic from origin as refs/remotes/upstream/topic in \\d+ seconds?, for ${head}\\.$`,
				),
			),
		});
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/topic ${head}`);
		expect(await viewOf(room)).toBe(`refs/remotes/upstream/topic ${head}`);
		expect(await ownOf(room), "the store's own names and settings").toEqual(
			before,
		);
		const asked = askedOrigin(ran, from);
		expect(asked, "what it asked a remote for").toHaveLength(1);
		expect(asked[0]?.slice(-3)).toEqual(asking("topic"));
		expect(asked[0], "where it was asked").toContain(`--git-dir=${room.store}`);
	});

	it("is fetched for a commit its branch is based on, pushed after the store's fetch", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from, head, based } = await carriedFrom(
			made,
			origin,
			PLACE,
			async (tree) => {
				await commit(tree, "newer.txt", "pushed after the store's fetch\n");
				await git(tree, "push", "-q", "origin", "main");
			},
		);

		const { whole } = await arriveOn(made, room, from, { reaches: "origin" });

		const tree = join(room.trees, "app", "src");
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
	});

	it("asks nothing where the store holds what the tree needs", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE);
		const before = printOf(room.store);

		const {
			whole,
			tree: line,
			ran,
		} = await arriveOn(made, room, from, { reaches: "origin" });

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "its line").not.toHaveProperty("asked");
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
		expect(printOf(room.store), "everything in the store").toBe(before);
	});

	// A store made by a plain clone keeps its remote's HEAD as a pointer
	// to its view of the trunk, and a fetch into that name would move
	// the trunk's view to whatever origin holds as a branch so named.
	it("asks nothing where the name to be written points at another in the store", async () => {
		const { room, origin, from, head } = await pushedSince();
		await git(origin, "update-ref", "refs/heads/HEAD", head);
		const view = "refs/remotes/upstream";
		await git(room.store, "fetch", "-q", "upstream", `main:${view}/main`);
		await git(room.store, "symbolic-ref", `${view}/HEAD`, `${view}/main`);
		needing(from, [{ commit: head, on: "origin/HEAD" }]);
		const before = await viewOf(room);

		const { whole, why, ran } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		expect(why).toBe(
			`It needs ${head} from origin/HEAD, which the room's store doesn't hold yet, and its store couldn't fetch HEAD from origin: it keeps ${view}/HEAD as a pointer to another name, which a fetch would write through, ${AGAIN}`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
		expect(await viewOf(room), "the store's view of origin").toBe(before);
	});

	it("is refused in git's words where origin can't be asked, leaving nothing and the store as it was", async () => {
		const { room, from, head } = await pushedSince();
		const before = printOf(room.store);

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toMatch(
			new RegExp(
				`^It needs ${head} from origin/topic, which the room's store doesn't hold yet, and its store couldn't fetch topic from origin: .+, ${AGAIN}$`,
				"s",
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(printOf(room.store), "everything in the store").toBe(before);
	});

	it("asks nothing once the time its tree had to reach origin is spent", async () => {
		const { room, from, head, tree } = await pushedSince();
		const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
		if (handed === undefined) throw new Error("no tree was carried");
		const before = printOf(room.store);

		const refused = await roomTree(
			exec,
			handed,
			from,
			tree,
			room,
			() => 0,
			() => undefined,
		);

		expect(refused).toEqual({
			did: "refused",
			why: `It needs ${head} from origin/topic, which the room's store doesn't hold yet, and its store couldn't fetch topic from origin: the time its tree had to reach origin ran out before it was asked, ${AGAIN}`,
		});
		expect(printOf(room.store), "everything in the store").toBe(before);
	});

	it("asks for a branch once, and is refused where origin's branch doesn't hold the commit either", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from, based } = await carriedFrom(
			made,
			origin,
			PLACE,
			async (tree) => {
				await commit(tree, "newer.txt", "pushed after the store's fetch\n");
				await git(tree, "push", "-q", "origin", "main");
			},
		);
		const nowhere = "1".repeat(40);
		needing(from, [
			{ commit: based, on: "origin/main" },
			{ commit: nowhere, on: "origin/main" },
		]);

		const { whole, why, ran } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		expect(why).toBe(
			`It needs ${nowhere} from origin/main, which the room's store doesn't hold yet, and origin's main doesn't hold it either, so it can't be made here until it does.`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(
			askedOrigin(ran, from).map((one) => one.slice(-3)),
			"what it asked a remote for",
		).toEqual([asking("main")]);
		expect(await viewOf(room)).toBe(`refs/remotes/upstream/main ${based}`);
	});

	it("asks nothing where its done file names no branch for the commit", async () => {
		const { room, from, head } = await pushedSince();
		needing(from, [{ commit: head }]);

		const { whole, why, ran } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		expect(why).toBe(
			`It needs ${head}, which the room's store doesn't hold yet, and its done file names no branch of origin to ask for it, ${AGAIN}`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
	});

	// A done file is one a fenced command may have written, and what it
	// names goes in what the store is asked to fetch: only what git
	// takes as a branch's name does. One holding a colon or a star is
	// no done file at all (handover.ts).
	it.each([
		["a name with two dots", "origin/topic..main"],
		["a name ending as a lock does", "origin/topic.lock"],
		["a branch of no letters", "origin/"],
	])("asks nothing where what its done file names is %s", async (_what, on) => {
		const { room, from, head } = await pushedSince();
		needing(from, [{ commit: head, on }]);
		const before = printOf(room.store);

		const { whole, why, ran } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		expect(why).toBe(
			`It needs ${head} from ${on}, which the room's store doesn't hold yet, and its done file names no branch of origin to ask for it, ${AGAIN}`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
		expect(printOf(room.store), "everything in the store").toBe(before);
	});

	// Origin gave the commit under the branch asked, so it is claimed as
	// origin's there. One that origin's branch of the name its done file
	// gives doesn't hold is held aside, as it was before any was asked.
	it("claims as origin's only what the branch origin gave holds", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const history = { aside: "" };
		const { from, based } = await carriedFrom(
			made,
			origin,
			PLACE,
			async (tree) => {
				await git(tree, "checkout", "-q", "-b", "side");
				history.aside = await commit(tree, "side.txt", "aside\n");
				await git(tree, "checkout", "-q", "main");
				await commit(tree, "newer.txt", "newer\n");
				await git(tree, "push", "-q", "origin", "main", "side");
				await git(room.store, "fetch", "-q", "upstream", "main:main");
			},
		);
		needing(from, [
			{ commit: history.aside, on: "origin/side" },
			{ commit: based, on: "origin/side" },
		]);

		const { whole, tree: line } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		const tree = join(room.trees, "app", "src");
		expect(whole, "it arrived whole").toBe(true);
		expect(await heldByName(tree)).toBe(
			[
				`refs/carry/needed/${based} ${based}`,
				`refs/remotes/origin/side ${history.aside}`,
			].join("\n"),
		);
		expect(line).toMatchObject({
			unsure: expect.stringContaining(
				`${based}, which its done file says origin/side held`,
			),
		});
	});
});
