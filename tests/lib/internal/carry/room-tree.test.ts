/**
 * Arriving on a room with a tree placed in the trees folder its
 * sessions share, through real git: the tree is made as a repository
 * of its own that borrows the room's store, never cloned from origin
 * and never a worktree of the store, and stands whole or not at all.
 */

import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	type ArrivalLine,
	arrive,
} from "../../../../lib/internal/carry/arrive.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { git } from "../../../support/git-fixture.ts";
import { fakeClock, QUEST, SESSION, scratchOf } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const run = promisify(execFile);

const made: string[] = [];
afterEach(() => removeAll(made));

/** Where the work tool cuts trees, under a home. */
const TREES = join(".local", "state", "pi", "work", "trees");

/**
 * A room: the trees folder its sessions share, its store of `origin`
 * as a room keeps one (origin's address under a second remote's name,
 * its own origin another address), and a home whose `world/trees` is a
 * link to those trees.
 */
async function roomOf(origin: string) {
	const root = folder(made, "room");
	const trees = join(root, "trees");
	mkdirSync(trees);
	const store = join(root, "world.git");
	await run("git", ["clone", "-q", "--bare", origin, store]);
	await git(store, "remote", "set-url", "origin", "https://example.com/x.git");
	await git(store, "remote", "add", "upstream", origin);
	const home = folder(made, "arriving");
	mkdirSync(join(home, "world"));
	symlinkSync(trees, join(home, "world", "trees"));
	return { trees, store, home };
}

/**
 * A tree of `origin` at `place` under the leaving home, on `topic` with
 * a commit no remote has, a change and a file never added, carried.
 * `shaped` works in it on main first.
 */
async function carriedFrom(
	origin: string,
	place: readonly string[],
	shaped: (tree: string) => Promise<void> = async () => {},
) {
	const leaving = folder(made, "leaving");
	const tree = await cloneAt(origin, join(leaving, ...place));
	await shaped(tree);
	const based = await git(tree, "rev-parse", "HEAD");
	await git(tree, "checkout", "-q", "-b", "topic");
	const head = await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	writeFileSync(join(tree, "draft.txt"), "never added\n");
	const from = join(folder(made, "scratch"), QUEST, "handover", "desk");
	await carryAway({
		exec,
		into: from,
		home: leaving,
		quest: QUEST,
		session: { id: SESSION, cwd: tree },
		trees: [tree],
	});
	return { from, head, based };
}

/**
 * Arrives on the room `at`, keeping every line said and each git run.
 * `before` is told each run's words as it starts, to change the room
 * under an arrival part way.
 */
async function arriveOn(
	at: { home: string; trees: string; store: string },
	from: string,
	before: (args: readonly string[]) => void = () => {},
) {
	const said: ArrivalLine[] = [];
	const ran: string[][] = [];
	const through: Exec = (command, args) => {
		ran.push([command, ...args]);
		before(args);
		return exec(command, args);
	};
	const whole = await arrive({
		exec: through,
		from,
		session: SESSION,
		home: at.home,
		scratch: scratchOf(from),
		sessions: folder(made, "store"),
		clock: fakeClock(),
		say: (line) => said.push(line),
		timed: () => {},
		takeNotes: async (_quest, notes) => notes.length,
		trees: join(at.home, TREES),
		room: { trees: at.trees, store: at.store },
	});
	const tree = said.find((line) => line.kind === "tree");
	return { whole, tree, ran };
}

/** Makes the carried tree's done file say its bundle left out `needs`. */
function needing(
	from: string,
	needs: readonly { commit: string; on?: string }[],
): void {
	const file = doneFileOf(from, SESSION);
	const handover = JSON.parse(readFileSync(file, "utf8"));
	handover.trees[0].needs = needs;
	writeFileSync(file, JSON.stringify(handover));
}

/**
 * A room and a carry to it whose trunk holds `earlier` then `based`,
 * with `aside` on a branch of its own from `earlier`, all in the store.
 */
async function carriedWithHistory() {
	const origin = await bareOrigin(made);
	const room = await roomOf(origin);
	const history = { earlier: "", aside: "" };
	const { from, based } = await carriedFrom(origin, PLACE, async (tree) => {
		history.earlier = await git(tree, "rev-parse", "HEAD");
		await git(tree, "checkout", "-q", "-b", "side");
		history.aside = await commit(tree, "side.txt", "aside\n");
		await git(tree, "checkout", "-q", "main");
		await commit(tree, "newer.txt", "newer\n");
		await git(tree, "push", "-q", "origin", "main", "side");
		await git(room.store, "fetch", "-q", "upstream", "main:main", "side:side");
	});
	return { room, from, based, ...history, tree: join(room.home, ...PLACE) };
}

/** What the tree at `path` holds by name beside its own branches, and where. */
const heldByName = (path: string) =>
	git(
		path,
		"for-each-ref",
		"--format=%(refname) %(objectname)",
		"refs/remotes",
		"refs/carry",
	);

/** Every ref the repository at `path` holds, as git lists them. */
const refsOf = (path: string) => git(path, "for-each-ref");

/** The runs among `ran` that ask git to clone, or to fetch from a remote. */
const askedOrigin = (ran: readonly string[][], from: string) =>
	ran.filter(
		(one) =>
			one.includes("clone") ||
			(one.includes("fetch") && !one.some((arg) => arg.startsWith(from))),
	);

const PLACE = ["world", "trees", "app", "src"];

describe("a tree arriving in a room's shared trees", () => {
	it("is made a repository of its own that borrows the store, on its branch at its head with its changes", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head } = await carriedFrom(origin, PLACE);
		const before = await refsOf(room.store);

		const { whole, tree: line, ran } = await arriveOn(room, from);

		const tree = join(room.trees, "app", "src");
		expect(line, "what it said of the tree").toMatchObject({
			did: "cloned",
			path: join(room.home, ...PLACE),
		});
		expect(whole, "it arrived whole").toBe(true);
		expect(
			statSync(join(tree, ".git")).isDirectory(),
			"its git folder is its own, no worktree's file",
		).toBe(true);
		expect(
			readFileSync(join(tree, ".git", "objects", "info", "alternates"), "utf8"),
		).toBe(`${join(room.store, "objects")}\n`);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed, never committed\n",
		);
		expect(readFileSync(join(tree, "draft.txt"), "utf8")).toBe("never added\n");
		expect(await git(tree, "remote", "get-url", "origin")).toBe(origin);
		expect(await refsOf(room.store), "the store's refs").toBe(before);
		expect(
			existsSync(join(room.store, "worktrees")),
			"a worktree added to the store",
		).toBe(false);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
		expect(readdirSync(room.trees)).toEqual(["app"]);
		expect(readdirSync(join(room.trees, "app"))).toEqual(["src"]);
	});

	// As a room's own trees are set, which borrow the same store.
	it("is told to pack and prune nothing by itself, and to fetch origin's branches as its view of them", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE);

		await arriveOn(room, from);

		const said = (key: string) =>
			git(join(room.trees, "app", "src"), "config", "--local", "--get", key);
		expect(await said("gc.auto")).toBe("0");
		expect(await said("maintenance.auto")).toBe("false");
		expect(await said("remote.origin.fetch")).toBe(
			"+refs/heads/*:refs/remotes/origin/*",
		);
	});

	it("is taken directly within the trees too", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head } = await carriedFrom(origin, ["world", "trees", "app"]);

		const { whole } = await arriveOn(room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(await git(join(room.trees, "app"), "rev-parse", "HEAD")).toBe(head);
	});

	// A carry counts only what a remote branch holds as on origin, and a
	// tree with none would bundle all of its trunk.
	it("holds what its done file says origin has as its view of origin, so a carry onward bundles only its own commits", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, based } = await carriedFrom(origin, PLACE);
		await arriveOn(room, from);
		const tree = join(room.home, ...PLACE);

		expect(await git(tree, "rev-parse", "refs/remotes/origin/main")).toBe(
			based,
		);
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

	it.each(["last", "first"])(
		"holds a branch at the latest commit its done file says it held, named %s",
		async (named) => {
			const { room, from, based, earlier, tree } = await carriedWithHistory();
			const commits = named === "last" ? [earlier, based] : [based, earlier];
			needing(
				from,
				commits.map((commit) => ({ commit, on: "origin/main" })),
			);

			const { whole } = await arriveOn(room, from);

			expect(whole, "it arrived whole").toBe(true);
			expect(await heldByName(tree)).toBe(`refs/remotes/origin/main ${based}`);
		},
	);

	// A bundle is only taken where what it stands on is held by name.
	it("holds aside, as no branch of origin's, a commit its done file names no branch for, or a second one a branch can't also hold", async () => {
		const { room, from, based, earlier, aside, tree } =
			await carriedWithHistory();
		needing(from, [
			{ commit: earlier },
			{ commit: aside, on: "origin/side" },
			{ commit: based, on: "origin/side" },
		]);

		const { whole } = await arriveOn(room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect((await heldByName(tree)).split("\n").sort()).toEqual(
			[
				`refs/carry/needed/${earlier} ${earlier}`,
				`refs/carry/needed/${based} ${based}`,
				`refs/remotes/origin/side ${aside}`,
			].sort(),
		);
	});

	it("stands in the sparse checkout it left in", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE, async (tree) => {
			mkdirSync(join(tree, "zone"));
			mkdirSync(join(tree, "elsewhere"));
			await commit(tree, "zone/kept.txt", "kept\n");
			await commit(tree, "elsewhere/left.txt", "left\n");
			await git(tree, "push", "-q", "origin", "main");
			await git(room.store, "fetch", "-q", "upstream", "main:main");
			await git(tree, "sparse-checkout", "set", "--cone", "zone");
		});

		const { whole } = await arriveOn(room, from);

		const tree = join(room.trees, "app", "src");
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "sparse-checkout", "list")).toBe("zone");
		expect(existsSync(join(tree, "zone", "kept.txt")), "its zone is here").toBe(
			true,
		);
		expect(
			existsSync(join(tree, "elsewhere")),
			"a folder outside its zones",
		).toBe(false);
	});

	it("is left as it is where it already stands as carried, so arriving again does no harm", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head } = await carriedFrom(origin, PLACE);
		await arriveOn(room, from);

		const { whole, tree: line, ran } = await arriveOn(room, from);

		expect(line).toMatchObject({ did: "fetched" });
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(join(room.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
	});
});

describe("a tree arriving on a room in the work tool's own trees", () => {
	it("is cloned from its origin as on any machine, borrowing nothing of the store", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head } = await carriedFrom(origin, [TREES, "app"]);

		const { whole, ran } = await arriveOn(room, from);

		const tree = join(room.home, TREES, "app");
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(
			existsSync(join(tree, ".git", "objects", "info", "alternates")),
			"it borrows a store",
		).toBe(false);
		expect(
			askedOrigin(ran, from).length,
			"what it asked a remote for",
		).toBeGreaterThan(0);
	});
});

describe("a tree a room's shared trees don't take", () => {
	it("is refused where the store names its origin under no remote, leaving nothing", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		await git(room.store, "remote", "remove", "upstream");
		const { from } = await carriedFrom(origin, PLACE);

		const { whole, tree: line, ran } = await arriveOn(room, from);

		expect(line).toMatchObject({ did: "refused" });
		expect(line?.kind === "tree" ? line.why : undefined).toMatch(
			/names no remote at .*origin\.git, and a tree in a room's shared trees is only made from its store/,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([]);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
	});

	it("is refused while the store lacks a commit it is based on, asking no remote, and arrives once the store has it", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head, based } = await carriedFrom(
			origin,
			PLACE,
			async (tree) => {
				await commit(tree, "newer.txt", "pushed after the store's fetch\n");
				await git(tree, "push", "-q", "origin", "main");
			},
		);

		const { whole, tree: line, ran } = await arriveOn(room, from);

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			`It needs ${based} from origin/main, which the room's store doesn't hold yet, so arrive again once the store has caught up with origin.`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([]);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);

		await git(room.store, "fetch", "-q", "upstream", "main:main");
		const again = await arriveOn(room, from);

		expect(again.whole, "it arrived whole once the store caught up").toBe(true);
		expect(await git(join(room.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
	});

	// The folder is every session's on the room, so a tree there is only
	// ever made by its arrival, never written into.
	it("is refused where another tree stands at its place, which is left as it was", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const theirs = await cloneAt(origin, join(room.trees, "app", "src"));
		const stood = await git(theirs, "rev-parse", "HEAD");
		const { from } = await carriedFrom(origin, PLACE);

		const { whole, tree: line } = await arriveOn(room, from);

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			"Something already stands there, and in a room's shared trees an arrival only makes a tree, never writes into one.",
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(await git(theirs, "symbolic-ref", "--short", "HEAD")).toBe("main");
		expect(await git(theirs, "rev-parse", "HEAD")).toBe(stood);
		expect(
			await git(theirs, "for-each-ref", "refs/heads/topic"),
			"a branch of the carried name",
		).toBe("");
	});

	it("is refused where what stands at its place is as carried but of another origin, or no tree at all", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE);
		const tree = join(room.trees, "app", "src");
		mkdirSync(tree, { recursive: true });
		writeFileSync(join(tree, "theirs.txt"), "another's\n");

		const plain = await arriveOn(room, from);

		expect(plain.tree).toMatchObject({
			did: "refused",
			why: "Something already stands there, and in a room's shared trees an arrival only makes a tree, never writes into one.",
		});
		expect(readdirSync(tree), "what the folder holds").toEqual(["theirs.txt"]);

		rmSync(tree, { recursive: true });
		await arriveOn(room, from);
		await git(tree, "config", "remote.origin.url", "https://example.com/x.git");
		const moved = await arriveOn(room, from);

		expect(moved.tree).toMatchObject({ did: "refused" });
		expect(moved.whole, "it arrived whole").toBe(false);
	});

	// An empty folder at its place reads to git as part of whatever
	// tree lies above it, which may itself stand exactly as carried.
	it("is refused where an empty folder stands at its place inside a tree that stands as carried", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE);
		await arriveOn(room, from);
		const above = join(room.trees, "app", "src");
		const link = join(room.home, "world", "trees");
		rmSync(link);
		symlinkSync(above, link);
		mkdirSync(join(above, "app", "src"), { recursive: true });

		const { whole, tree: line } = await arriveOn(
			{ ...room, trees: above },
			from,
		);

		expect(line).toMatchObject({
			did: "refused",
			why: "Something already stands there, and in a room's shared trees an arrival only makes a tree, never writes into one.",
		});
		expect(whole, "it arrived whole").toBe(false);
	});

	// Only a remote's address says what a store is a store of.
	it("is refused where the store names its origin only as where a remote pushes", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		await git(room.store, "remote", "remove", "upstream");
		await git(room.store, "config", "remote.origin.pushurl", origin);
		const { from } = await carriedFrom(origin, PLACE);

		const { whole, tree: line } = await arriveOn(room, from);

		expect(line?.kind === "tree" ? line.why : undefined).toMatch(
			/names no remote at .*origin\.git/,
		);
		expect(whole, "it arrived whole").toBe(false);
	});

	it("is refused where its head came in no bundle and the store lacks it, leaving nothing", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, head } = await carriedFrom(origin, PLACE);
		const file = doneFileOf(from, SESSION);
		const handover = JSON.parse(readFileSync(file, "utf8"));
		handover.trees[0].bundle = undefined;
		handover.trees[0].needs = [];
		writeFileSync(file, JSON.stringify(handover));

		const { whole, tree: line } = await arriveOn(room, from);

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			`Its head ${head} didn't come.`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([]);
	});

	it("is refused where its done file names a branch git takes as no name, leaving nothing", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, based } = await carriedFrom(origin, PLACE);
		needing(from, [{ commit: based, on: "origin/a..b" }]);

		const { whole, tree: line } = await arriveOn(room, from);

		expect(line?.kind === "tree" ? line.why : undefined).toMatch(
			new RegExp(
				`^git couldn't hold ${based} as refs/remotes/origin/a\\.\\.b: `,
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([]);
	});

	it("is taken out again where its place comes to lead out of the room's trees while it is made", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE);
		const link = join(room.home, "world", "trees");
		const elsewhere = folder(made, "elsewhere");

		const { whole, tree: line } = await arriveOn(room, from, (args) => {
			if (!args.includes("checkout")) return;
			rmSync(link);
			symlinkSync(elsewhere, link);
		});

		expect(line?.kind === "tree" ? line.why : undefined).toMatch(
			/outside the work broker's trees/,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([]);
		expect(readdirSync(elsewhere), "what its place now leads to").toEqual([]);
	});

	it("is taken out again where its place comes to lead to another the room would take", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, ["world", "trees", "src"]);
		const link = join(room.home, "world", "trees");

		const { whole, tree: line } = await arriveOn(room, from, (args) => {
			if (!args.includes("checkout")) return;
			mkdirSync(join(room.trees, "other"));
			rmSync(link);
			symlinkSync(join(room.trees, "other"), link);
		});

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			"Its place came to lead elsewhere while it was made, so it isn't put there.",
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(room.trees), "what is left in the trees").toEqual([
			"other",
		]);
		expect(readdirSync(join(room.trees, "other"))).toEqual([]);
	});

	it("leaves what arrived at its place while it was made, taking only its own clone out", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE);
		const place = join(room.trees, "app", "src");

		const { whole, tree: line } = await arriveOn(room, from, (args) => {
			if (!args.includes("checkout")) return;
			mkdirSync(place);
			writeFileSync(join(place, "theirs.txt"), "another's\n");
		});

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			"Something arrived there while it was made.",
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(readdirSync(join(room.trees, "app"))).toEqual(["src"]);
		expect(readdirSync(place)).toEqual(["theirs.txt"]);
	});

	it("leaves the folder it made where another's work came to lie in it, saying no more", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from, based } = await carriedFrom(origin, PLACE, async (tree) => {
			await commit(tree, "newer.txt", "pushed after the store's fetch\n");
			await git(tree, "push", "-q", "origin", "main");
		});

		const { tree: line } = await arriveOn(room, from, (args) => {
			if (args.includes("init")) mkdirSync(join(room.trees, "app", "other"));
		});

		expect(line?.kind === "tree" ? line.why : undefined).toBe(
			`It needs ${based} from origin/main, which the room's store doesn't hold yet, so arrive again once the store has caught up with origin.`,
		);
		expect(readdirSync(join(room.trees, "app"))).toEqual(["other"]);
	});

	it("leaves the folder it made for the tree's src empty of its clone where the tree is refused", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(origin);
		const { from } = await carriedFrom(origin, PLACE, async (tree) => {
			await commit(tree, "newer.txt", "pushed after the store's fetch\n");
			await git(tree, "push", "-q", "origin", "main");
		});
		mkdirSync(join(room.trees, "app"));

		await arriveOn(room, from);

		expect(readdirSync(room.trees), "a folder that stood stays").toEqual([
			"app",
		]);
		expect(readdirSync(join(room.trees, "app"))).toEqual([]);
	});
});
