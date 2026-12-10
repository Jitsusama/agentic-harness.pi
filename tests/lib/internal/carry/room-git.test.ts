/**
 * The git a carry away runs on a cloud room
 * (lib/internal/carry/room-git.ts): given a tree's own settings put
 * aside before it starts, refused where they name a program that
 * can't be, and left as it is off a room. Through real git, since
 * what is put aside is what git lists of a repository.
 */

import {
	appendFileSync,
	copyFileSync,
	mkdirSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { GIT_GAVE_UP } from "../../../../lib/internal/carry/last-copy.ts";
import {
	ownSettingsAsideOnRoom,
	roomLeftFor,
	wholeOrNotRun,
	whyNotRun,
} from "../../../../lib/internal/carry/room-git.ts";
import { GIT_REFUSED } from "../../../../lib/internal/sandbox/tree-git.ts";
import { git } from "../../../support/git-fixture.ts";
import { bareOrigin, cloneAt, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	removeAll(made);
});

/** A room's shared trees with one tree of an origin in them. */
async function roomWithTree() {
	const trees = join(folder(made, "room"), "trees");
	mkdirSync(trees);
	const tree = await cloneAt(await bareOrigin(made), join(trees, "app", "src"));
	return { room: { trees }, tree };
}

/**
 * A copy of `tree`'s index as it stands, in a folder of its own, as a
 * tree's changes are taken on one.
 */
function indexCopied(tree: string): string {
	const copy = join(folder(made, "copied"), "index");
	copyFileSync(join(tree, ".git", "index"), copy);
	return copy;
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
		expect(args.slice(-4), "what was asked, last").toEqual([
			"-C",
			tree,
			"status",
			"--ignore-submodules=dirty",
		]);
		expect(args.slice(0, -4)).toEqual(
			expect.arrayContaining(["--no-pager", "core.fsmonitor=false"]),
		);
		expect(
			args.slice(0, -4).join(" "),
			"no program of the tree's",
		).not.toContain("any-program");
	});

	it("is given them through env too, as a tree's changes are taken on an index of their own", async () => {
		const { room, tree } = await roomWithTree();
		const index = indexCopied(tree);
		const { ran, exec } = asked();

		await ownSettingsAsideOnRoom(exec, room)("env", [
			`GIT_INDEX_FILE=${index}`,
			"git",
			"-C",
			tree,
			"add",
			"-A",
		]);

		const [command, set, program, ...args] = ran[0] ?? [];
		expect([command, set, program]).toEqual([
			"env",
			`GIT_INDEX_FILE=${index}`,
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

	// Where a tree's head or top stands is said by git that reads none
	// of its files, so no program its settings name is started for it.
	it("is run as asked there where it asks only where the tree's head or top stands", async () => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();
		const on = ownSettingsAsideOnRoom(exec, room);

		await on("git", ["-C", tree, "rev-parse", "--show-toplevel"]);
		await on("git", ["-C", tree, "symbolic-ref", "--short", "-q", "HEAD"]);

		expect(ran.map((words) => words.slice(-3))).toEqual([
			[tree, "rev-parse", "--show-toplevel"],
			["--short", "-q", "HEAD"],
		]);
		expect(ran.flat().join(" "), "no program of the tree's").not.toContain(
			"any-program",
		);
	});

	it.each([
		[["rev-parse", "--path-format=absolute", "--git-dir"]],
		[["rev-parse", "--path-format=absolute", "--git-common-dir"]],
		[["rev-parse", "--is-shallow-repository"]],
		[["rev-parse", "--verify", "-q", "HEAD"]],
		[["rev-parse", "HEAD"]],
		[["symbolic-ref", "-q", "HEAD"]],
	])("is run as asked there for %j, as a carry asks it", async (words) => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();

		await ownSettingsAsideOnRoom(exec, room)("git", ["-C", tree, ...words]);

		expect(ran.map((said) => said.slice(-words.length))).toEqual([words]);
	});

	// The command's name alone would let by a git that peels an object,
	// reads the index or writes a name, each of which can start a program
	// the settings name: only the words a carry asks today are let by.
	it.each([
		[["rev-parse", "HEAD^{commit}"]],
		[["rev-parse", ":a-file"]],
		[["rev-parse", "--git-path", "index"]],
		[["rev-parse", "--verify", "-q", "refs/heads/main"]],
		[["symbolic-ref", "HEAD", "refs/heads/other"]],
		[["symbolic-ref", "-d", "HEAD"]],
		[["-c", "core.fsmonitor=/tmp/other", "rev-parse", "HEAD"]],
	])("isn't run there for %j, which asks more than that", async (words) => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("git", [
			"-C",
			tree,
			...words,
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

	// A program is told by its name, however it is reached.
	it.each([
		["git named by its path", "/usr/bin/git", []],
		["env named by its path", "/usr/bin/env", ["LC_ALL=C", "git"]],
		["git named by its path through env", "env", ["LC_ALL=C", "/usr/bin/git"]],
	] as const)(
		"isn't run for %s either, where the tree's settings name such a program",
		async (_, command, first) => {
			const { room, tree } = await roomWithTree();
			await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
			const { ran, exec } = asked();

			const said = await ownSettingsAsideOnRoom(exec, room)(command, [
				...first,
				"-C",
				tree,
				"add",
				"-A",
			]);

			expect(ran, "what was run").toEqual([]);
			expect(said.code).toBe(GIT_REFUSED);
		},
	);

	// Only git reads a tree's settings, and only `-C` names the tree a
	// git runs in: a tree it is given as any other word is one it reads
	// from, under the settings of wherever it runs.
	it("runs as asked another program through env, and a git given the tree as another word", async () => {
		const { room, tree } = await roomWithTree();
		await git(tree, "config", "filter.theirs.clean", "/tmp/any-program");
		const { ran, exec } = asked();
		const on = ownSettingsAsideOnRoom(exec, room);

		await on("env", ["LC_ALL=C", "ls", "-C", tree]);
		await on("git", ["ls-remote", tree]);

		expect(ran).toEqual([
			["env", "LC_ALL=C", "ls", "-C", tree],
			["git", "ls-remote", tree],
		]);
	});

	// A machine's own setting stands, unless what it names lies where a
	// fenced command on the room writes.
	it("keeps the machine's hooks folder, and not one that lies in the room's trees", async () => {
		const { room, tree } = await roomWithTree();
		const machines = join(folder(made, "machine"), "gitconfig");
		const { ran, exec } = asked();
		const on = ownSettingsAsideOnRoom(exec, room);

		writeFileSync(machines, "[core]\n\thooksPath = /opt/machine/hooks\n");
		vi.stubEnv("GIT_CONFIG_GLOBAL", machines);
		await on("git", ["-C", tree, "status"]);
		writeFileSync(
			machines,
			`[core]\n\thooksPath = ${join(room.trees, "hooks")}\n`,
		);
		await on("git", ["-C", tree, "status"]);

		expect(ran[0], "the machine's own").toContain(
			"core.hookspath=/opt/machine/hooks",
		);
		expect(ran[1]?.join(" "), "one in the room's trees").not.toContain(
			join(room.trees, "hooks"),
		);
	});

	// Two settings git tells apart could read as one once their bytes
	// are made text, so settings that aren't text aren't read at all.
	it("isn't run where the tree's settings aren't text", async () => {
		const { room, tree } = await roomWithTree();
		appendFileSync(
			join(tree, ".git", "config"),
			Buffer.concat([
				Buffer.from("[user]\n\tname = "),
				Buffer.from([0xff, 0xfe]),
				Buffer.from("\n"),
			]),
		);
		const { ran, exec } = asked();

		const said = await ownSettingsAsideOnRoom(exec, room)("git", [
			"-C",
			tree,
			"status",
		]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toContain("settings couldn't be read");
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

// A fenced command can make a repository inside a tree and name its
// folder in the tree's index, and git starts in each such folder.
describe("the git a carry away runs in a room tree whose index names a repository inside", () => {
	/** The tree with `folders` named in its index as repositories inside it. */
	async function naming(...folders: string[]) {
		const { room, tree } = await roomWithTree();
		const head = await git(tree, "rev-parse", "HEAD");
		for (const each of folders) {
			await git(
				tree,
				"update-index",
				"--add",
				"--cacheinfo",
				`160000,${head},${each}`,
			);
		}
		const { ran, exec } = asked();
		return { tree, ran, on: ownSettingsAsideOnRoom(exec, room) };
	}

	it("is told to enter none, whatever the tree's own files say of one", async () => {
		const { tree, ran, on } = await naming();

		await on("git", ["-C", tree, "rev-list", "--count", "HEAD"]);

		const words = ran[0] ?? [];
		expect(words.slice(-5)).toEqual([
			"-C",
			tree,
			"rev-list",
			"--count",
			"HEAD",
		]);
		expect(words.slice(0, -5)).toEqual(
			expect.arrayContaining([
				"diff.ignoreSubmodules=dirty",
				"submodule.recurse=false",
			]),
		);
	});

	// A tree's own settings can have a diff start a git in each such
	// folder to print what changed there.
	it("is told to say a repository inside that changed in one line, whatever the tree's settings say", async () => {
		const { tree, ran, on } = await naming();
		await git(tree, "config", "diff.submodule", "diff");

		await on("git", ["-C", tree, "diff", "--cached", "HEAD"]);

		const words = ran[0] ?? [];
		const at = words.lastIndexOf("diff.submodule=short");
		expect(words[at - 1], "given as a setting").toBe("-c");
		expect(at, "ahead of the tree it names").toBeLessThan(
			words.lastIndexOf("-C"),
		);
	});

	it("has an add leave each such folder out, since an add enters one whatever it is told", async () => {
		const { tree, ran, on } = await naming("inner", "lib/other");

		await on("env", [
			`GIT_INDEX_FILE=${indexCopied(tree)}`,
			"git",
			"-C",
			tree,
			"add",
			"-A",
		]);

		expect(ran[0]?.slice(-7)).toEqual([
			"-C",
			tree,
			"add",
			"-A",
			"--",
			":(exclude,literal,top)inner",
			":(exclude,literal,top)lib/other",
		]);
	});

	// A tree's changes are taken on a copy of its index, and a fenced
	// command writes the tree's own meanwhile: a folder it takes out of
	// that one is still named in the copy the add reads.
	it("has an add leave out each such folder the index it is given names, whatever the tree's own names since", async () => {
		const { tree, ran, on } = await naming("inner");
		const index = indexCopied(tree);
		await git(tree, "update-index", "--force-remove", "inner");

		await on("env", [
			`GIT_INDEX_FILE=${index}`,
			"git",
			"-C",
			tree,
			"add",
			"-A",
		]);

		expect(ran[0]?.slice(-2)).toEqual(["--", ":(exclude,literal,top)inner"]);
	});

	// The folders are listed from the file a git is given, by its
	// folder: a listing of another file would leave out a repository
	// that git then enters. Only a whole path to a file named index,
	// spelled plainly, names that folder for sure.
	it.each([
		["/tmp/an-index"],
		["elsewhere/index"],
		["/tmp/a-copy/../another/index"],
	])("isn't run where the index it is given is %s", async (given) => {
		const { tree, ran, on } = await naming();

		const said = await on("env", [
			`GIT_INDEX_FILE=${given}`,
			"git",
			"-C",
			tree,
			"add",
			"-A",
		]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toBe(
			`The git asked for in ${tree} is given an index of its own that can't be listed as that git reads it: only a whole path to a file named index is. On a cloud room a sandboxed command can make a repository inside a tree, with settings of its own, and git would start there too, outside every fence. So no git of a carry was run in it.`,
		);
	});

	// Git takes the path in a `.git` file as it is spelled, and a
	// fenced command writes that file.
	it("lists the index in the folder the tree's .git file leads git to, a space before its path kept", async () => {
		const { tree, ran, on } = await naming("inner");
		renameSync(join(tree, ".git"), join(tree, " g"));
		writeFileSync(join(tree, ".git"), "gitdir:  g\n");

		await on("git", ["-C", tree, "add", "-A"]);

		expect(ran[0]?.slice(-2)).toEqual(["--", ":(exclude,literal,top)inner"]);
	});

	it("has a status and a diff pass by what each such folder holds", async () => {
		const { tree, ran, on } = await naming("inner");

		await on("git", ["-C", tree, "status", "--porcelain"]);
		await on("git", ["-C", tree, "diff", "--cached", "HEAD"]);

		expect(ran[0]?.slice(-7)).toEqual([
			"-C",
			tree,
			"status",
			"--ignore-submodules=dirty",
			"--porcelain",
			"--",
			":(exclude,literal,top)inner",
		]);
		expect(ran[1]?.slice(-6)).toEqual([
			"-C",
			tree,
			"diff",
			"--ignore-submodules=dirty",
			"--cached",
			"HEAD",
		]);
	});

	// A stash reads the working tree by entering every such folder, and
	// takes no word that keeps it out.
	it("isn't run for a command that enters each whatever it is told, and is where the index names none", async () => {
		const named = await naming("inner");
		const none = await naming();

		const said = await named.on("git", ["-C", named.tree, "stash"]);
		await none.on("git", ["-C", none.tree, "stash"]);

		expect(named.ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toBe(
			`${named.tree}'s index names a repository inside it, and the git asked for enters each whatever it is told. On a cloud room a sandboxed command can make a repository inside a tree, with settings of its own, and git would start there too, outside every fence. So no git of a carry was run in it.`,
		);
		expect(none.ran).toHaveLength(1);
	});

	// An index that is a link is one git reads wherever it leads, and
	// no listing of it says what git would find.
	it("isn't run where the tree's index can't be listed for them", async () => {
		const { tree, ran, on } = await naming();
		const index = join(tree, ".git", "index");
		renameSync(index, `${index}.moved`);
		symlinkSync(`${index}.moved`, index);

		const said = await on("git", ["-C", tree, "status"]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toMatch(
			/'s index couldn't be read for the repositories inside it: .+ So no git of a carry was run in it\.$/u,
		);
	});

	// Git reads the tree above from a folder inside one, whose index
	// this folder doesn't hold.
	it("is asked only where its tree's top lies, in a folder that holds no .git of its own", async () => {
		const { tree, ran, on } = await naming();
		const inside = join(tree, "inside");
		mkdirSync(inside);

		await on("git", ["-C", inside, "rev-parse", "--show-toplevel"]);
		const said = await on("git", ["-C", inside, "status"]);

		expect(ran).toHaveLength(1);
		expect(ran[0]?.slice(-4)).toEqual([
			"-C",
			inside,
			"rev-parse",
			"--show-toplevel",
		]);
		expect(ran[0]).toEqual(expect.arrayContaining(["submodule.recurse=false"]));
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toMatch(
			/inside holds no \.git of its own as git writes one, so the tree git would read from it, and the repositories inside that tree, aren't known\. /u,
		);
	});

	// A worktree's index lies in the folder its .git file names.
	it("reads a worktree's index where its .git file names it", async () => {
		const { room, tree } = await roomWithTree();
		const cut = join(room.trees, "cut");
		await git(tree, "worktree", "add", "-q", "-b", "topic", cut);
		const head = await git(cut, "rev-parse", "HEAD");
		await git(
			cut,
			"update-index",
			"--add",
			"--cacheinfo",
			`160000,${head},inner`,
		);
		const { ran, exec } = asked();

		await ownSettingsAsideOnRoom(exec, room)("git", ["-C", cut, "add", "-A"]);

		expect(ran[0]?.slice(-2)).toEqual(["--", ":(exclude,literal,top)inner"]);
	});
});

// A sparse index keeps a folder as one entry, whose trees no listing
// reads: git left to open one enters what its trees name.
describe("the git a carry away runs in a room tree whose sparse index keeps a folder closed", () => {
	/** The tree with its folder `closed` kept closed in a sparse index. */
	async function closing() {
		const { room, tree } = await roomWithTree();
		for (const each of ["open", "closed"]) {
			mkdirSync(join(tree, each));
			writeFileSync(join(tree, each, "file.txt"), `${each}\n`);
		}
		await git(tree, "add", "-A");
		await git(tree, "commit", "-q", "-m", "two folders");
		await git(
			tree,
			"sparse-checkout",
			"set",
			"--cone",
			"--sparse-index",
			"open",
		);
		const { ran, exec } = asked();
		return { tree, ran, on: ownSettingsAsideOnRoom(exec, room) };
	}

	it("is told to open none", async () => {
		const { tree, ran, on } = await closing();

		await on("git", ["-C", tree, "status"]);

		expect(ran[0]).toEqual(
			expect.arrayContaining(["sparse.expectFilesOutsideOfPatterns=true"]),
		);
	});

	it("isn't run where such a folder stands in the tree, and says which and what ends it", async () => {
		const { tree, ran, on } = await closing();
		mkdirSync(join(tree, "closed"));

		const said = await on("git", ["-C", tree, "status"]);

		expect(ran, "what was run").toEqual([]);
		expect(said.code).toBe(GIT_REFUSED);
		expect(said.stderr).toBe(
			`${tree} holds a folder its sparse index keeps closed at closed. Git left to open it enters any repository one names inside, and git told to leave it closed passes over what changed there. On a cloud room a sandboxed command can make a repository inside a tree, with settings of its own, and git would start there too, outside every fence. So no git of a carry was run in it. Remove that folder, or open it (\`git sparse-checkout add\`).`,
		);
	});
});

// Each reader of a tree takes a git that failed for git's own no, so
// one that wasn't run is heard for them all.
describe("a tree read on a room, where a git it asked for wasn't run", () => {
	/** An exec whose gits answer `codes` in turn, each refused one saying why. */
	const answering = (...codes: number[]): Exec => {
		let at = 0;
		return async () => {
			const code = codes[at++] ?? 0;
			return code === GIT_REFUSED
				? { code, stdout: "", stderr: `Refused at ${at}.` }
				: { code, stdout: "ran\n", stderr: "" };
		};
	};
	/** Reads a tree with three gits, answering what the last said. */
	const read = async (heard: Exec) => {
		await heard("git", ["one"]);
		await heard("git", ["two"]);
		return (await heard("git", ["three"])).stdout;
	};

	it("is said in the words of the first that wasn't, though the gits after it ran", async () => {
		const said = await wholeOrNotRun(
			answering(0, GIT_REFUSED, GIT_REFUSED),
			read,
			(why) => why,
		);
		const once = await wholeOrNotRun(
			answering(0, GIT_REFUSED, 0),
			read,
			(why) => why,
		);

		const why =
			"Refused at 2. So it wasn't read whole, nothing of it is carried, and it stays here.";
		expect(said).toBe(why);
		expect(once, "one the tree's later gits ran after").toBe(why);
	});

	it("is what was read of it where every git ran, however each ended", async () => {
		const said = await wholeOrNotRun(answering(0, 1, 0), read, (why) => why);

		expect(said).toBe("ran\n");
	});
});

describe("why a carry's git on a room wasn't run", () => {
	it("is what it was refused with, where it ended as refused and said nothing", () => {
		expect(whyNotRun({ code: GIT_REFUSED, stdout: "", stderr: "why" })).toBe(
			"why",
		);
	});

	// A program git ran can end with the same code, having said something.
	it("is nothing for a git that ran, whatever it ended with", () => {
		expect(
			whyNotRun({ code: GIT_REFUSED, stdout: "a line\n", stderr: "why" }),
		).toBeUndefined();
		expect(whyNotRun({ code: 1, stdout: "", stderr: "why" })).toBeUndefined();
		expect(whyNotRun({ code: 0, stdout: "", stderr: "" })).toBeUndefined();
	});
});

describe("the room a carry leaves, by the machine it goes to", () => {
	const room = { trees: "/room/trees", store: "/room/store.git" };

	it("keeps its store for a carry to another room, which makes a tree from its store alone", () => {
		expect(roomLeftFor("v2s-gcp-provider-lane-2", room)).toEqual(room);
	});

	// Such a machine fetches what a bundle left out, so a bundle sized by
	// how far the store is behind would be sent it for nothing.
	it("names no store for a carry to a machine that is no room, its trees still held", () => {
		expect(roomLeftFor("desk", room)).toEqual({ trees: "/room/trees" });
	});

	it("is none off a room, wherever the carry goes", () => {
		expect(roomLeftFor("v2s-gcp-provider-lane-2", undefined)).toBeUndefined();
		expect(roomLeftFor("desk", undefined)).toBeUndefined();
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
