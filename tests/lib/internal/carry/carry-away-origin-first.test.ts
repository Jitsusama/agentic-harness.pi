/**
 * A need named from a tree is named by origin's branch wherever origin
 * holds its commit (lib/core/work/carry.ts): a tree arriving is given
 * `origin` alone, so a need named by another remote's branch is one it
 * can't fetch, whatever that remote is called and however the tree's
 * git lists branches. And where git can't count a branch's own line,
 * the store's own branch is named, as before any count was asked.
 * Through real git, but for the counts a test answers for.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { roomOf } from "./support/room.ts";
import { roomCarries } from "./support/room-carry.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { seated, mainMoved, branchMade, mergedIntoMain, carried, twoRooms } =
	roomCarries(made);

describe("a carry from a machine that is no room names a need by origin's branch", () => {
	/**
	 * A tree cut at origin's main, and a second repository, a copy of
	 * origin as it then stood, that the tree knows as `fork`: a name
	 * that sorts before `origin`.
	 */
	async function withFork() {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		const fork = join(folder(made, "fork"), "fork.git");
		await git(led, "clone", "-q", "--bare", origin, fork);
		await git(led, "remote", "add", "fork", fork);
		return { origin, room, base, led, fork };
	}

	it("standing at the commit, though another remote's sorts first and has moved past it", async () => {
		const { room, base, led, fork } = await withFork();
		await branchMade(fork, "alpha");
		await git(led, "fetch", "-q", "fork", "alpha");
		await commit(led, "work.txt", "never pushed\n");

		const { tree: went } = await carried(room, led, false);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("that has moved past the commit, though another remote's stands at it", async () => {
		const { origin, room, base, led } = await withFork();
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "main");
		await git(led, "fetch", "-q", "fork", "main");
		await commit(led, "work.txt", "never pushed\n");

		const { tree: went } = await carried(room, led, false);

		expect(await git(led, "rev-parse", "fork/main")).toBe(base);
		expect(went?.needs).toEqual([{ commit: base, on: "origin/main" }]);
	});

	it("or by another remote's where origin holds none of it", async () => {
		const { room, led, fork } = await withFork();
		const side = await branchMade(fork, "side");
		await git(led, "fetch", "-q", "fork", "side");
		await git(led, "reset", "-q", "--hard", "fork/side");
		await commit(led, "work.txt", "never pushed\n");

		const { tree: went } = await carried(room, led, false);

		expect(went?.needs).toEqual([{ commit: side, on: "fork/side" }]);
	});

	// A person's git may list branches newest first, or last by name.
	it("the first by name, however the tree's git is set to list branches", async () => {
		const { origin, room, base } = await twoRooms();
		const led = await seated(room, origin);
		await branchMade(origin, "alpha");
		await mainMoved(origin);
		await git(led, "fetch", "-q", "origin", "alpha", "main");
		await git(led, "config", "branch.sort", "-refname");
		await commit(led, "work.txt", "never pushed\n");

		const { tree: went } = await carried(room, led, false);

		expect(went?.needs).toEqual([{ commit: base, on: "origin/alpha" }]);
	});
});

describe("a need whose branch's own line git can't count", () => {
	/** A tree on a room, cut from a `develop` that main has merged. */
	async function cutFromDevelop() {
		const origin = await bareOrigin(made);
		const develop = await branchMade(origin, "develop");
		await mergedIntoMain(origin, "develop");
		const room = await roomOf(made, origin);
		const led = await seated(room, origin);
		await git(led, "fetch", "-q", "origin", "develop");
		await git(led, "reset", "-q", "--hard", "origin/develop");
		await commit(led, "work.txt", "never pushed\n");
		return { room, led, develop };
	}

	/**
	 * Real git, but for a count of a branch's own line, which is answered
	 * `code` and `stdout`.
	 */
	const counting =
		(code: number, stdout: string): Exec =>
		(command, args) =>
			args.includes("--first-parent")
				? Promise.resolve({ code, stdout, stderr: "" })
				: exec(command, args);

	it("is named by the store's own branch where the count fails, whatever it printed", async () => {
		const { room, led, develop } = await cutFromDevelop();

		const { tree: went } = await carried(room, led, true, counting(128, "0\n"));

		expect(went?.needs).toEqual([{ commit: develop, on: "origin/main" }]);
	});

	it("is named by the store's own branch where the count answers no number", async () => {
		const { room, led, develop } = await cutFromDevelop();

		const { tree: went } = await carried(room, led, true, counting(0, "\n"));

		expect(went?.needs).toEqual([{ commit: develop, on: "origin/main" }]);
	});
});
