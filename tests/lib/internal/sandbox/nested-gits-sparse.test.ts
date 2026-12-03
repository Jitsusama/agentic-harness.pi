/**
 * pi's guard lists a sparse index as it stands, refuses git where a
 * folder the index keeps closed stands in the working tree, and tells
 * git to open none. Real git throughout: the trees under a closed
 * folder are taken off the disk, as they are in a World tree, so a
 * listing that opens one fails where one that doesn't goes through.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Gitlinks,
	KEPT_CLOSED,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { nestedGits } from "../../../../lib/internal/sandbox/nested-gits.ts";
import { gitRun } from "../../../../lib/internal/sandbox/tree-git.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../../support/git-fixture.ts";

let home: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;

/** The tree of `folder`, as the last commit holds it. */
const treeOf = async (folder: string) =>
	(await git(repo, "rev-parse", `HEAD:${folder}`)).trim();

/** Takes the tree of `folder` off the disk. */
async function unkept(folder: string): Promise<void> {
	const tree = await treeOf(folder);
	rmSync(join(repo, ".git", "objects", tree.slice(0, 2), tree.slice(2)));
}

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "nested-sparse-home-")));
	template = await freshRepo("nested-sparse");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	for (const folder of ["open", "shut/deep", "sealed"]) {
		mkdirSync(join(repo, folder), { recursive: true });
		writeFileSync(join(repo, folder, "f.txt"), `${folder}\n`);
	}
	await git(repo, "add", ".");
	await git(repo, "commit", "-q", "-m", "folders");
	await git(repo, "sparse-checkout", "init", "--cone", "--sparse-index");
	await git(repo, "sparse-checkout", "set", "open");
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const outer = () => ({
	top: repo,
	gitDir: join(repo, ".git"),
	naming: [`--git-dir=${join(repo, ".git")}`],
});

/** A clock past the tick the fixture's index was written in. */
const later = () => Date.now() + 1_000;

/** What the guard answers where git may run, enters nothing and opens nothing. */
const ALONE = {
	entered: false,
	empty: [],
	unfilled: false,
	holding: [],
	closed: true,
};

describe("the reading of a sparse index's gitlinks", () => {
	it("opens no folder the index keeps closed, whose trees may not be on disk", async () => {
		await unkept("shut/deep");
		await unkept("shut");
		await unkept("sealed");

		expect(nestedGits(outer()), "a sparse index listed as it stands").toEqual(
			ALONE,
		);
	});

	it("refuses git while a folder the index keeps closed stands in the working tree", () => {
		// Git opens that folder itself then, and would enter a repository
		// its tree names inside, which no listing that leaves it closed says.
		nestedGits(outer(), undefined, later);
		mkdirSync(join(repo, "shut"));
		const standing = nestedGits(outer(), undefined, later);
		rmSync(join(repo, "shut"), { recursive: true });
		const gone = nestedGits(outer(), undefined, later);

		expect(standing, "the second closed folder, standing").toMatchObject({
			curable: true,
			refused: expect.stringContaining("keeps closed at shut."),
		});
		expect(gone, "the folder taken away again").toEqual(ALONE);
	});

	// Root looks through any folder, so the case would show nothing.
	it.skipIf(process.getuid?.() === 0)(
		"counts a closed folder it can't look at as standing",
		() => {
			// 85PKB2's break on #2679: an lstat that fails for any reason but
			// the path's absence says nothing of what git would find there.
			const list: Gitlinks = () => ["locked/shut/"];
			mkdirSync(join(repo, "locked", "shut"), { recursive: true });
			chmodSync(join(repo, "locked"), 0o000);
			let answer: ReturnType<typeof nestedGits>;
			try {
				answer = nestedGits(outer(), list, later);
			} finally {
				chmodSync(join(repo, "locked"), 0o755);
			}

			expect(
				answer,
				"a closed folder under one that can't be read",
			).toMatchObject({
				refused: expect.stringContaining("keeps closed at locked/shut."),
			});
		},
	);

	it("still reads the gitlinks beside a closed folder", () => {
		// Council 000009 on #2679, F3: no case told the gitlinks kept from
		// none kept once a closed folder was listed with them.
		const list: Gitlinks = () => ["sealed/", "inner", "odd\nname/"];

		expect(
			nestedGits(outer(), list, later),
			"a gitlink whose folder stands empty, beside closed folders",
		).toEqual({
			entered: false,
			empty: ["inner"],
			unfilled: true,
			holding: [],
			closed: true,
		});
	});

	// Council 000009 on #2679 (F2, F16): git tells a closed folder by its
	// entry's mode, and an index a command wrote can end any name in a slash.
	// Council 000010 (F35, F41, F44): nor a closed folder named as a
	// gitlink is, a gitlink whose mode holds more than its type, which git
	// enters like any other (lab 16), or a name that leads out of the top.
	it.each([
		["a gitlink named as a closed folder is", "zz_", "zz/", 0o160000],
		["a closed folder named as a gitlink is", "sealed/", "sealedx", 0o040000],
		["a gitlink whose mode git doesn't write", "zz_", "zz_", 0o160755],
		["a gitlink named out of the top", "zz_", "/..", 0o160000],
	] as const)("isn't read where it holds %s", async (_what, name, as, mode) => {
		const head = (await git(repo, "rev-parse", "HEAD")).trim();
		await git(
			repo,
			"update-index",
			"--add",
			"--cacheinfo",
			`160000,${head},zz_`,
		);
		const before = nestedGits(outer());
		const index = join(repo, ".git", "index");
		const bytes = readFileSync(index);
		const at = bytes.indexOf(name);
		// An entry's mode lies 38 bytes before its name.
		bytes.writeUInt32BE(mode, at - 38);
		bytes.write(as, at);
		createHash("sha1")
			.update(bytes.subarray(0, -20))
			.digest()
			.copy(bytes, bytes.length - 20);
		writeFileSync(index, bytes);

		const answer = nestedGits(outer());

		expect(before, "the index as git wrote it").toMatchObject({ closed: true });
		expect(
			"refused" in answer ? answer.refused : "",
			"the index as a command rewrote it",
		).toContain("index couldn't be read");
	});

	it("has pi's git told to open no closed folder", () => {
		const run = gitRun(repo, ["status"], {
			home,
			fenced: true,
			trees: join(home, "trees"),
		});

		expect(
			"args" in run ? run.args : [],
			"a git in a repository whose index keeps folders closed",
		).toEqual(expect.arrayContaining([...KEPT_CLOSED]));
	});
});

describe("a git told to open no closed folder", () => {
	/** Whether the planted program ran. */
	const ran = () => existsSync(join(home, "ran"));

	/**
	 * Rewrites the index as a command could: the closed folder `shut`
	 * now names a tree holding a gitlink, `shut/inner`, which git's own
	 * sparse index never keeps closed.
	 */
	async function namesAGitlink(): Promise<void> {
		const head = (await git(repo, "rev-parse", "HEAD")).trim();
		const made = spawnSync("git", ["mktree"], {
			cwd: repo,
			env: withoutGitSettings(process.env),
			input: `160000 commit ${head}\tinner\n`,
		});
		const index = join(repo, ".git", "index");
		const bytes = readFileSync(index);
		const at = bytes.indexOf(Buffer.from(await treeOf("shut"), "hex"));
		Buffer.from(made.stdout.toString().trim(), "hex").copy(bytes, at);
		createHash("sha1")
			.update(bytes.subarray(0, -20))
			.digest()
			.copy(bytes, bytes.length - 20);
		writeFileSync(index, bytes);
	}

	/** A repository at `shut/inner` whose filter git runs once it enters. */
	async function planted(): Promise<void> {
		const folder = join(repo, "shut", "inner");
		const program = join(home, "planted.sh");
		writeFileSync(program, `#!/bin/sh\ntouch '${join(home, "ran")}'\ncat\n`);
		chmodSync(program, 0o755);
		mkdirSync(folder, { recursive: true });
		cpSync(template, folder, { recursive: true });
		writeFileSync(join(folder, "held.bin"), "held\n");
		await git(folder, "add", "held.bin");
		await git(folder, "commit", "-q", "-m", "held");
		await git(folder, "config", "filter.planted.clean", program);
		mkdirSync(join(folder, ".git", "info"), { recursive: true });
		writeFileSync(
			join(folder, ".git", "info", "attributes"),
			"*.bin filter=planted\n",
		);
		const old = new Date(Date.UTC(2020, 0, 1));
		utimesSync(join(folder, "held.bin"), old, old);
	}

	// Council 000009 on #2679 (F1, F10, F15, F18): a closed folder that
	// doesn't stand at the look can be made before git reads its index.
	it("enters no repository put in one after the look", async () => {
		await namesAGitlink();
		const looked = nestedGits(outer(), undefined, later);
		await planted();
		const status = ["status", "--ignore-submodules=none"];
		const kept: string[] = [];

		for (const words of [
			status,
			["diff", "--ignore-submodules=none"],
			["diff-index", "--ignore-submodules=none", "HEAD"],
			["describe", "--always", "--dirty"],
			["add", "--all"],
		]) {
			await git(repo, ...KEPT_CLOSED, ...words);
			if (ran()) kept.push(words.join(" "));
		}
		await git(repo, ...status);

		expect(looked, "the look, before the folder stood").toEqual(ALONE);
		expect(kept, "the gits told to open no closed folder that did").toEqual([]);
		expect(ran(), "a git told nothing, which the case rests on").toBe(true);
	});
});
