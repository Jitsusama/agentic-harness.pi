/**
 * The git a carry away runs on a cloud room
 * (lib/internal/carry/room-git.ts): given a tree's own settings put
 * aside before it starts, refused where they name a program that
 * can't be, and left as it is off a room. Through real git, since
 * what is put aside is what git lists of a repository.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { GIT_GAVE_UP } from "../../../../lib/internal/carry/last-copy.ts";
import { ownSettingsAsideOnRoom } from "../../../../lib/internal/carry/room-git.ts";
import { GIT_REFUSED } from "../../../../lib/internal/sandbox/tree-git.ts";
import { git } from "../../../support/git-fixture.ts";
import { bareOrigin, cloneAt, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A room's shared trees with one tree of an origin in them. */
async function roomWithTree() {
	const trees = join(folder(made, "room"), "trees");
	mkdirSync(trees);
	const tree = await cloneAt(await bareOrigin(made), join(trees, "app", "src"));
	return { room: { trees }, tree };
}

/** An exec that runs nothing and keeps what it was asked. */
function asked() {
	const ran: string[][] = [];
	const exec: Exec = async (command, args) => {
		ran.push([command, ...args]);
		return { code: 0, stdout: "ran\n", stderr: "" };
	};
	return { ran, exec };
}

describe("the git a carry away runs in a tree on a room", () => {
	it("is given the tree's own settings put aside, ahead of the tree it names", async () => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "core.fsmonitor", "/tmp/any-program");
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("git", [
			"-C",
			tree,
			"status",
		]);

		const [command, ...args] = ran[0] ?? [];
		expect(said.stdout, "what the git said").toBe("ran\n");
		expect(command).toBe("git");
		expect(args.slice(-3), "what was asked, last").toEqual([
			"-C",
			tree,
			"status",
		]);
		expect(args.slice(0, -3)).toEqual(
			expect.arrayContaining(["--no-pager", "core.fsmonitor=false"]),
		);
		expect(
			args.slice(0, -3).join(" "),
			"no program of the tree's",
		).not.toContain("any-program");
	});

	it("is given them through env too, as a tree's changes are taken on an index of their own", async () => {
		const { room, tree } = await roomWithTree();
		const { ran, exec } = asked();

		await ownSettingsAsideOnRoom(exec, room)("env", [
			"GIT_INDEX_FILE=/tmp/an-index",
			"git",
			"-C",
			tree,
			"add",
			"-A",
		]);

		const [command, set, program, ...args] = ran[0] ?? [];
		expect([command, set, program]).toEqual([
			"env",
			"GIT_INDEX_FILE=/tmp/an-index",
			"git",
		]);
		expect(args.slice(-4)).toEqual(["-C", tree, "add", "-A"]);
		expect(args.slice(0, -4)).toEqual(
			expect.arrayContaining(["core.fsmonitor=false"]),
		);
	});

	it("isn't run where the tree's settings name a program that can't be put aside, and says which", async () => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("git", [
			"-C",
			tree,
			"add",
			"-A",
		]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toMatch(
			/settings, as git reads them there, name a program for filter\.theirs\.clean/u,
		);
	});

	it("isn't run through env where env is given an option, whose words can't be told from git's", async () => {
		const { room, tree } = await roomWithTree();
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("env", [
			"-u",
			"HOME",
			"git",
			"-C",
			tree,
			"status",
		]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toBe(
			"On a cloud room a carry's git runs with the tree's own settings put aside, and where they go isn't known for an env given options, so it wasn't run.",
		);
	});

	// A snapshot whose checkout is gone is told from other trees by git
	// having given up there: that answer is kept, with git's own words.
	it("answers as git giving up where git gives up reading the settings, running nothing more", async () => {
		const { room } = await roomWithTree();
		const snapshot = join(room.trees, "snapshot");
		mkdirSync(snapshot);
		writeFileSync(
			join(snapshot, ".git"),
			`gitdir: ${join(room.trees, "gone", ".git", "worktrees", "snapshot")}\n`,
		);
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("git", [
			"-C",
			snapshot,
			"rev-parse",
			"--show-toplevel",
		]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_GAVE_UP);
		expect(said.stderr, "git's own words").toMatch(/^fatal: /u);
	});

	it("is run as asked where it names no tree, as any other program is", async () => {
		const { room } = await roomWithTree();
		const { ran, exec } = asked();
		const on = ownSettingsAsideOnRoom(exec, room);

		await on("git", ["--version"]);
		await on("lsof", ["-F", "n"]);

		expect(ran).toEqual([
			["git", "--version"],
			["lsof", "-F", "n"],
		]);
	});
});

describe("the git a carry away runs off a room", () => {
	it("is run as asked, whatever the tree's settings name", async () => {
		const { tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();

		await ownSettingsAsideOnRoom(exec, undefined)("git", [
			"-C",
			tree,
			"add",
			"-A",
		]);

		expect(ran).toEqual([["git", "-C", tree, "add", "-A"]]);
	});
});
