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

/** Arrives on the room `at`, keeping every line said and each git run. */
async function arriveOn(
	at: { home: string; trees: string; store: string },
	from: string,
) {
	const said: ArrivalLine[] = [];
	const ran: string[][] = [];
	const through: Exec = (command, args) => {
		ran.push([command, ...args]);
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
