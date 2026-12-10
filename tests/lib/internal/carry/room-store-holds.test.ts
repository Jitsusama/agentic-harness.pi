/**
 * Whether a room's store holds a commit a bundle left out, and which of
 * its names the walk that says so reads: those it gives the branch a
 * done file names, and every name only where those don't hold it.
 * Against real repositories.
 */

import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	holdsWhole,
	type Store,
} from "../../../../lib/internal/carry/room-store.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { arriveOn, carriedFrom, PLACE, roomOf } from "./support/room.ts";

const made: string[] = [];

afterEach(() => removeAll(made));

/** A store of `origin` as a room keeps one, and each git run asked of it. */
async function storeOf(origin: string) {
	const room = await roomOf(made, origin);
	const store: Store = { at: room.store, remotes: ["upstream"] };
	const ran: string[][] = [];
	const through: Exec = (command, args) => {
		ran.push([command, ...args]);
		return exec(command, args);
	};
	return { room, store, ran, through };
}

/** The runs among `ran` that walk against every name a store holds. */
const everyName = (ran: readonly string[][]) =>
	ran.filter((one) => one.includes("--all"));

/** A commit made on `branch` of a clone of `origin`, pushed there. */
async function pushed(origin: string, branch: string): Promise<string> {
	const tree = await cloneAt(origin, join(folder(made, "desk"), "src"));
	if (branch !== "main") await git(tree, "checkout", "-q", "-b", branch);
	const head = await commit(tree, `${branch}.txt`, `on ${branch}\n`);
	await git(tree, "push", "-q", "origin", branch);
	return head;
}

/** Puts in `store`, loose and under no name, `object` as `origin` holds it. */
function copiedLoose(origin: string, store: string, object: string): void {
	const type = execFileSync("git", ["cat-file", "-t", object], {
		cwd: origin,
		encoding: "utf8",
	}).trim();
	const body = execFileSync("git", ["cat-file", type, object], {
		cwd: origin,
	});
	execFileSync("git", ["hash-object", "-t", type, "-w", "--stdin"], {
		cwd: store,
		input: body,
	});
}

describe("a commit a room's store holds under the branch its done file names", () => {
	// As an arrival went: each of 26 trees walked against every name of
	// a store holding several hundred thousand, and ran past its bound.
	it("is held by the store's view of that branch, with no walk against every name", async () => {
		const origin = await bareOrigin(made);
		const head = await pushed(origin, "topic");
		const { store, ran, through } = await storeOf(origin);
		await git(store.at, "update-ref", "refs/remotes/upstream/topic", head);
		await git(store.at, "update-ref", "-d", "refs/heads/topic");

		const held = await holdsWhole(through, store, head, "topic");

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toEqual([]);
	});

	it("is held by the store's own branch of that name, with no walk against every name", async () => {
		const origin = await bareOrigin(made);
		const head = await pushed(origin, "topic");
		const { store, ran, through } = await storeOf(origin);
		await git(store.at, "symbolic-ref", "HEAD", "refs/heads/elsewhere");

		const held = await holdsWhole(through, store, head, "topic");

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toEqual([]);
	});

	it("is held by a commit before where that branch stands", async () => {
		const origin = await bareOrigin(made);
		const before = await git(origin, "rev-parse", "main");
		await pushed(origin, "main");
		const { store, ran, through } = await storeOf(origin);
		await git(store.at, "symbolic-ref", "HEAD", "refs/heads/elsewhere");

		const held = await holdsWhole(through, store, before, "main");

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toEqual([]);
	});

	it("is held by the branch the store is on, where its done file names none", async () => {
		const origin = await bareOrigin(made);
		const head = await git(origin, "rev-parse", "main");
		const { store, ran, through } = await storeOf(origin);

		const held = await holdsWhole(through, store, head);

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toEqual([]);
	});

	// As a room's store stands: its own trunk where its image left it,
	// and its view of the remote where its last fetch did. So only the
	// branch the done file names reaches the commit.
	it("reaches an arrival: a tree whose bundle left out a commit only the store's view of origin's main holds, with no walk against every name", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		await pushed(origin, "main");
		await git(
			room.store,
			"fetch",
			"-q",
			"upstream",
			"+refs/heads/main:refs/remotes/upstream/main",
		);
		const { from, head } = await carriedFrom(made, origin, PLACE);

		const { whole, why, ran } = await arriveOn(made, room, from);

		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		expect(
			await git(join(room.trees, "app", "src"), "rev-parse", "HEAD"),
			"where its tree stands",
		).toBe(head);
		expect(everyName(ran), "walks against every name").toEqual([]);
	});
});

describe("a commit a room's store holds under no name its done file's branch has", () => {
	it("is held where another name holds it, by the walk against every name", async () => {
		const origin = await bareOrigin(made);
		const head = await pushed(origin, "topic");
		const { store, ran, through } = await storeOf(origin);
		await git(store.at, "symbolic-ref", "HEAD", "refs/heads/elsewhere");

		const held = await holdsWhole(through, store, head, "main");

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toHaveLength(1);
	});

	// The store lists its refs by pattern, and a name matches what lies
	// under it too: only the name itself is the branch asked of.
	it("is held by the walk against every name where only a branch under that name holds it", async () => {
		const origin = await bareOrigin(made);
		const head = await pushed(origin, "topic");
		const { store, ran, through } = await storeOf(origin);
		await git(store.at, "symbolic-ref", "HEAD", "refs/heads/elsewhere");
		await git(store.at, "update-ref", "-d", "refs/heads/topic");
		await git(store.at, "update-ref", "refs/heads/topic/kept", head);

		const held = await holdsWhole(through, store, head, "topic");

		expect(held, "the commit is held").toBe(true);
		expect(everyName(ran), "walks against every name").toHaveLength(1);
	});

	it.each(["topi*", "topi?", "topi[c]", "topic/", ""])(
		"asks the store for no ref by a branch's name that reads as a pattern, %s",
		async (branch) => {
			const origin = await bareOrigin(made);
			const head = await pushed(origin, "topic");
			const { store, ran, through } = await storeOf(origin);
			await git(store.at, "symbolic-ref", "HEAD", "refs/heads/elsewhere");

			const held = await holdsWhole(through, store, head, branch);

			expect(held, "the commit is held").toBe(true);
			expect(
				ran.filter((one) => one.includes("for-each-ref")),
				"listings of the store's refs",
			).toEqual([]);
			expect(everyName(ran), "walks against every name").toHaveLength(1);
		},
	);

	it("isn't held where the store lacks it", async () => {
		const origin = await bareOrigin(made);
		const { store, through } = await storeOf(origin);
		const head = await pushed(origin, "topic");

		const held = await holdsWhole(through, store, head, "topic");

		expect(held, "the commit is held").toBe(false);
	});

	it("isn't held where the store has it without what it is made of", async () => {
		const origin = await bareOrigin(made);
		const { store, through } = await storeOf(origin);
		const head = await pushed(origin, "topic");
		copiedLoose(origin, store.at, head);

		const held = await holdsWhole(through, store, head, "topic");

		expect(held, "the commit is held").toBe(false);
	});

	// A done file is one a fenced command may have written: a range in a
	// branch's place would name the commit itself as held.
	it("isn't held on the word of a branch's name git wouldn't take", async () => {
		const origin = await bareOrigin(made);
		const { store, through } = await storeOf(origin);
		const head = await pushed(origin, "topic");
		copiedLoose(origin, store.at, head);

		const held = await holdsWhole(through, store, head, `main..${head}`);

		expect(held, "the commit is held").toBe(false);
	});

	// Git reads a name no ref has in other ways too: one spelled as
	// `git describe` prints a commit names that commit itself, and git
	// takes it as a branch's name.
	it.each(["x-1-g", "x-g"])(
		"isn't held on the word of a branch spelled as git describes the commit, %s and its id",
		async (spelled) => {
			const origin = await bareOrigin(made);
			const { store, through } = await storeOf(origin);
			const head = await pushed(origin, "topic");
			copiedLoose(origin, store.at, head);

			const held = await holdsWhole(through, store, head, `${spelled}${head}`);

			expect(held, "the commit is held").toBe(false);
		},
	);

	// A done file's commit is checked for its letters alone.
	it("isn't held where what its done file names as a commit is a tree the store holds", async () => {
		const origin = await bareOrigin(made);
		const { store, through } = await storeOf(origin);
		const tree = await git(origin, "rev-parse", "main^{tree}");

		const held = await holdsWhole(through, store, tree, "main");

		expect(held, "the commit is held").toBe(false);
	});
});
