/**
 * What a room's store must be and hold for a tree to be made from it in
 * the room's shared trees, through real git: a whole store of the
 * tree's origin, holding every commit its bundle left out; and how the
 * tree then holds those commits by name, claiming as origin's only
 * what the store itself holds under a branch of that name. The making
 * itself is in room-tree.test.ts.
 */

import {
	appendFileSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { git } from "../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import {
	arriveOn,
	askedOrigin,
	carriedFrom,
	heldByName,
	needing,
	PLACE,
	printOf,
	roomOf,
	visibleIn,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** How every refusal of a store ends. */
const ONLY_FROM_STORE =
	"and a tree in a room's shared trees is only made from its store, so it isn't made.";

/** A room, and a tree of its origin carried to it. */
async function carriedToRoom() {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const carried = await carriedFrom(made, origin, PLACE);
	return { room, origin, ...carried, tree: join(room.trees, "app", "src") };
}

/**
 * A room and a carry to it whose trunk holds `earlier` then `based`,
 * with `aside` on a branch of its own from `earlier`. The store holds
 * each as `kept` says: under its own branches, as an image leaves
 * them, or under its view of the remote at origin, as a room's fetches
 * move it.
 */
async function carriedWithHistory(kept: "heads" | "remotes" = "heads") {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const history = { earlier: "", aside: "" };
	const { from, based } = await carriedFrom(
		made,
		origin,
		PLACE,
		async (tree) => {
			history.earlier = await git(tree, "rev-parse", "HEAD");
			await git(tree, "checkout", "-q", "-b", "side");
			history.aside = await commit(tree, "side.txt", "aside\n");
			await git(tree, "checkout", "-q", "main");
			await commit(tree, "newer.txt", "newer\n");
			await git(tree, "push", "-q", "origin", "main", "side");
			const under = kept === "heads" ? "" : "refs/remotes/upstream/";
			await git(
				room.store,
				"fetch",
				"-q",
				"upstream",
				`main:${under}main`,
				`side:${under}side`,
			);
		},
	);
	return { room, from, based, ...history, tree: join(room.home, ...PLACE) };
}

/** Rewrites the carried tree in its done file. */
function handed(from: string, change: (tree: Record<string, unknown>) => void) {
	const file = doneFileOf(from, SESSION);
	const handover = JSON.parse(readFileSync(file, "utf8"));
	change(handover.trees[0]);
	writeFileSync(file, JSON.stringify(handover));
}

/** What the tree's line says a need could only be held aside for. */
const aside = (commit: string, on: string) =>
	`The room's store holds under no branch of that name ${commit}, which its done file says ${on} held, so it is held aside as no remote's: a carry onward bundles it, and nothing in the store keeps it.`;

describe("the store a room's tree is made from", () => {
	it("is refused where it names the tree's origin under no remote, naming those it has and leaving nothing", async () => {
		const { room, origin, from } = await carriedToRoom();
		await git(room.store, "remote", "remove", "upstream");
		await git(room.store, "remote", "add", "mirror", "https://example.com/y");
		const before = printOf(room.store);

		const { whole, why, ran } = await arriveOn(made, room, from);

		expect(why).toBe(
			`The room's store at ${room.store} names no remote at ${origin}, only origin and mirror, ${ONLY_FROM_STORE}`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(printOf(room.store), "everything in the store").toBe(before);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
	});

	it("is refused where it names no remote at all", async () => {
		const { room, origin, from } = await carriedToRoom();
		await git(room.store, "remote", "remove", "upstream");
		await git(room.store, "remote", "remove", "origin");

		const { why } = await arriveOn(made, room, from);

		expect(why).toBe(
			`The room's store at ${room.store} names no remote at ${origin}, ${ONLY_FROM_STORE}`,
		);
	});

	// Only a remote's address says what a store is a store of.
	it("is refused where it names the tree's origin only as where a remote pushes", async () => {
		const { room, origin, from } = await carriedToRoom();
		await git(room.store, "remote", "remove", "upstream");
		await git(room.store, "config", "remote.origin.pushurl", origin);

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toMatch(/names no remote at .*origin\.git, only origin, /);
		expect(whole, "it arrived whole").toBe(false);
	});

	it("is refused where its settings can't be read", async () => {
		const { room, from } = await carriedToRoom();
		writeFileSync(join(room.store, "config"), "[remote\n");

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toMatch(
			new RegExp(
				`^The settings of the room's store at ${room.store} couldn't be read: [\\s\\S]+, ${ONLY_FROM_STORE}$`,
			),
		);
		expect(whole, "it arrived whole").toBe(false);
	});

	// A tree that borrows such a store lacks what it left out, and fails
	// later in git's own words.
	it.each<[string, (store: string) => Promise<unknown>]>([
		[
			"is shallow",
			async (store) =>
				writeFileSync(join(store, "shallow"), `${"0".repeat(40)}\n`),
		],
		[
			"names a remote that promises what it left out",
			(store) => git(store, "config", "remote.upstream.promisor", "true"),
		],
		[
			"names a remote that promises it, said as git also reads a yes",
			(store) => git(store, "config", "remote.upstream.promisor", "on"),
		],
		[
			"names a remote that promises it, said by the key alone",
			async (store) =>
				appendFileSync(
					join(store, "config"),
					'[remote "upstream"]\n\tpromisor\n',
				),
		],
		[
			"names a remote's filter for what it leaves out",
			(store) =>
				git(store, "config", "remote.upstream.partialclonefilter", "blob:none"),
		],
		[
			"is marked a partial clone",
			(store) => git(store, "config", "extensions.partialClone", "upstream"),
		],
	])(
		"is refused where it %s, keeping only part of its repository",
		async (_how, part) => {
			const { room, from } = await carriedToRoom();
			await part(room.store);

			const { whole, why } = await arriveOn(made, room, from);

			expect(why).toBe(
				`The room's store at ${room.store} keeps only part of its repository, so a tree borrowing it would lack what it left out, ${ONLY_FROM_STORE}`,
			);
			expect(whole, "it arrived whole").toBe(false);
			expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		},
	);

	it.each(["false", "no", "OFF", "0"])(
		"is one to make a tree from where it says a remote promises nothing, as %s",
		async (said) => {
			const { room, from, head, tree } = await carriedToRoom();
			await git(room.store, "config", "remote.upstream.promisor", said);

			const { whole } = await arriveOn(made, room, from);

			expect(whole, "it arrived whole").toBe(true);
			expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		},
	);

	it.each([
		["https://github.com/quay/world", "https://github.com/quay/world.git"],
		["https://github.com/quay/world", "https://token@GitHub.com/quay/world/"],
		["https://github.com/quay/world.git", "git@github.com:quay/world.git"],
		["git@github.com:quay/world", "ssh://git@github.com/quay/world.git"],
	])(
		"is the tree's where it names %s and the tree names %s",
		async (stores, trees) => {
			const { room, from, head, tree } = await carriedToRoom();
			await git(room.store, "remote", "set-url", "upstream", stores);
			handed(from, (carried) => {
				carried.origin = trees;
			});

			const { whole } = await arriveOn(made, room, from);

			expect(whole, "it arrived whole").toBe(true);
			expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
			expect(await git(tree, "remote", "get-url", "origin")).toBe(trees);
		},
	);

	it.each([
		["https://github.com/quay/world", "https://github.com/quay/other"],
		["https://github.com/quay/world", "https://example.com/quay/world"],
		["https://github.com/quay/world", "https://github.com/quay/world.git.git"],
		["/srv/git/world", "/srv/git/world.git"],
	])(
		"is not the tree's where it names %s and the tree names %s",
		async (stores, trees) => {
			const { room, from } = await carriedToRoom();
			await git(room.store, "remote", "set-url", "upstream", stores);
			handed(from, (carried) => {
				carried.origin = trees;
			});

			const { whole, why } = await arriveOn(made, room, from);

			expect(why).toMatch(/names no remote at /);
			expect(whole, "it arrived whole").toBe(false);
		},
	);
});

describe("what a room's tree needs of its store", () => {
	// Origin is out of reach in these: what the store is asked for where
	// it can be reached is in room-tree-asks.test.ts.
	it("is refused while the store lacks a commit it is based on and can't fetch it, and arrives once the store has it", async () => {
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
		const before = printOf(room.store);

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toMatch(
			new RegExp(
				`^It needs ${based} from origin/main, which the room's store doesn't hold yet, and its store couldn't fetch main from origin: .+, so arrive again once the store has caught up with origin\\.$`,
				"s",
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(printOf(room.store), "everything in the store").toBe(before);

		await git(room.store, "fetch", "-q", "upstream", "main:main");
		const again = await arriveOn(made, room, from);

		expect(again.whole, "it arrived whole once the store caught up").toBe(true);
		expect(await git(join(room.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
	});

	// Pushed before it left, its bundle holds nothing: the store alone
	// has its head.
	it("is refused while the store lacks a head that was pushed and can't fetch it, and arrives with no bundle once the store has it", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from, head } = await carriedFrom(
			made,
			origin,
			PLACE,
			async () => {},
			{ pushed: true },
		);
		const [carried] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
		expect(carried?.bundle, "the bundle it left with").toBeUndefined();

		const lacking = await arriveOn(made, room, from);

		expect(lacking.why).toMatch(
			new RegExp(
				`^It needs ${head} from origin/topic, which the room's store doesn't hold yet, and its store couldn't fetch topic from origin: `,
			),
		);

		await git(room.store, "fetch", "-q", "upstream", "topic:topic");
		const { whole, tree: line } = await arriveOn(made, room, from);

		const tree = join(room.trees, "app", "src");
		expect(line).toMatchObject({ did: "cloned" });
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/topic ${head}`);
	});

	it("is refused where its head came in no bundle and the store lacks it, leaving nothing", async () => {
		const { room, from, head } = await carriedToRoom();
		handed(from, (carried) => {
			carried.bundle = undefined;
			carried.needs = [];
		});

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toBe(`Its head ${head} didn't come.`);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
	});
});

describe("what a room's tree holds by name of what its bundle left out", () => {
	// A carry counts only what a remote branch holds as on origin, and a
	// tree with none would bundle all of its trunk.
	it("is its view of origin where the store's own branch holds it, so a carry onward bundles only its own commits", async () => {
		const { room, from, based } = await carriedToRoom();
		const { tree: line } = await arriveOn(made, room, from);
		const tree = join(room.home, ...PLACE);

		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
		const onward = join(folder(made, "onward"), QUEST, "handover", "room");
		await carryAway({
			exec,
			into: onward,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: tree },
			trees: [tree],
		});
		const [carried] = readHandover(doneFileOf(onward, SESSION))?.trees ?? [];
		expect(carried?.needs).toEqual([{ commit: based, on: "origin/main" }]);
		expect(
			await git(
				tree,
				"bundle",
				"list-heads",
				join(onward, carried?.bundle ?? ""),
			),
		).toContain("refs/heads/topic");
	});

	// A room's fetches move its store's view of each remote, never its
	// own branches, which stay as the image it came with left them.
	it("is its view of origin where only the store's view of the remote at its origin holds it", async () => {
		const { room, from, based, tree } = await carriedWithHistory("remotes");

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
	});

	// git keeps a remote's name as written, capitals and all, and the
	// store's view of it lies under that name.
	it("is its view of origin where the store names the remote at its origin with capitals", async () => {
		const { room, from, based, tree } = await carriedWithHistory("remotes");
		await git(room.store, "remote", "rename", "upstream", "Upstream");

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
	});

	it("is held aside where only the store's view of a remote at another address holds it", async () => {
		const { room, from, based, tree } = await carriedWithHistory("remotes");
		await git(room.store, "update-ref", "refs/remotes/origin/main", based);
		await git(room.store, "update-ref", "-d", "refs/remotes/upstream/main");

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line).toMatchObject({ unsure: aside(based, "origin/main") });
		expect(await heldByName(tree)).toBe(`refs/carry/needed/${based} ${based}`);
	});

	it.each(["last", "first"])(
		"is one branch's view at the latest commit its done file says it held, named %s",
		async (named) => {
			const { room, from, based, earlier, tree } = await carriedWithHistory();
			const commits = named === "last" ? [earlier, based] : [based, earlier];
			needing(
				from,
				commits.map((commit) => ({ commit, on: "origin/main" })),
			);

			const { whole } = await arriveOn(made, room, from);

			expect(whole, "it arrived whole").toBe(true);
			expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
		},
	);

	// The branch is origin's whatever the machine it left called the remote.
	it("is its view of origin's branch where its done file names the branch under another remote's name", async () => {
		const { room, from, based, tree } = await carriedWithHistory();
		needing(from, [{ commit: based, on: "upstream/main" }]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
	});

	// A bundle is only taken where what it stands on is held by name.
	it("is held aside, with nothing said, where its done file names no branch for it", async () => {
		const { room, from, based, tree } = await carriedWithHistory();
		needing(from, [{ commit: based }]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect(await heldByName(tree)).toBe(`refs/carry/needed/${based} ${based}`);
	});

	// A done file is one a fenced command may have written, and the tree
	// then leaves out of a carry onward whatever it claims origin holds.
	it("is held aside, and said so, where the store's branch of that name doesn't hold it or is gone", async () => {
		const {
			room,
			from,
			based,
			earlier,
			aside: side,
			tree,
		} = await carriedWithHistory();
		needing(from, [
			{ commit: earlier, on: "origin/main" },
			{ commit: side, on: "origin/main" },
			{ commit: based, on: "origin/gone" },
		]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line).toMatchObject({
			did: "cloned",
			unsure: `The room's store holds under no branch of that name ${side}, which its done file says origin/main held, nor ${based}, which its done file says origin/gone held, so it is held aside as no remote's: a carry onward bundles it, and nothing in the store keeps it.`,
		});
		expect((await heldByName(tree)).split("\n").sort()).toEqual(
			[
				`refs/carry/needed/${side} ${side}`,
				`refs/carry/needed/${based} ${based}`,
				`refs/remotes/origin/main ${earlier}`,
			].sort(),
		);
	});

	// Git reads a name no ref has in other ways too: one spelled as
	// `git describe` prints a commit names that commit itself.
	it("is held aside, and said so, where its done file names a branch spelled as git describes the commit", async () => {
		const { room, from, based, tree } = await carriedWithHistory();
		const on = `origin/x-1-g${based}`;
		needing(from, [{ commit: based, on }]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line).toMatchObject({ unsure: aside(based, on) });
		expect(await heldByName(tree)).toBe(`refs/carry/needed/${based} ${based}`);
	});

	it.each([
		["names no remote before its branch", "main"],
		["ends at its remote's name", "origin/"],
		["names a branch git takes as no name", "origin/a..b"],
	])("is held aside, and said so, where its done file %s", async (_how, on) => {
		const { room, from, based, tree } = await carriedWithHistory();
		needing(from, [{ commit: based, on }]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(line).toMatchObject({ unsure: aside(based, on) });
		expect(await heldByName(tree)).toBe(`refs/carry/needed/${based} ${based}`);
	});

	it("is refused in git's own words where git can't hold it under that name, leaving nothing", async () => {
		const { room, from, based } = await carriedToRoom();

		const { whole, why } = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("update-ref")) return;
				for (const clone of readdirSync(room.making)) {
					writeFileSync(join(room.making, clone, ".git/refs/remotes"), "");
				}
			},
		});

		expect(why).toContain(
			`git couldn't hold ${based} as refs/remotes/origin/main: `,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	// Both on the branch, neither before the other, as the two sides of
	// a merge are: one name holds one commit.
	it("is held aside where a branch that holds it is already the view of another commit beside it", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const sides = { one: "", other: "" };
		const { from } = await carriedFrom(made, origin, PLACE, async (tree) => {
			await git(tree, "checkout", "-q", "-b", "side");
			sides.other = await commit(tree, "side.txt", "aside\n");
			await git(tree, "checkout", "-q", "main");
			sides.one = await commit(tree, "newer.txt", "newer\n");
			await git(tree, "merge", "-q", "--no-ff", "-m", "merge side", "side");
			await git(tree, "push", "-q", "origin", "main");
			await git(room.store, "fetch", "-q", "upstream", "main:main");
		});
		const based = await git(room.store, "rev-parse", "main");
		needing(from, [
			{ commit: sides.one, on: "origin/main" },
			{ commit: sides.other, on: "origin/main" },
			{ commit: based, on: "origin/main" },
		]);

		const { whole, tree: line } = await arriveOn(made, room, from);

		const tree = join(room.home, ...PLACE);
		expect(whole, "it arrived whole").toBe(true);
		expect(line, "a need it was unsure of").not.toHaveProperty("unsure");
		expect((await heldByName(tree)).split("\n").sort()).toEqual(
			[
				`refs/carry/needed/${sides.other} ${sides.other}`,
				`refs/remotes/origin/main ${based}`,
			].sort(),
		);
	});
});
