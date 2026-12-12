/**
 * Where pi runs git outside the sandbox: only where the git a folder
 * answers to is what its own files agree on, and, for a sandboxed
 * session, a repository the fence keeps read-only.
 */
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnExec } from "../../../../lib/core/exec/index.ts";
import { NOT_ENTERED } from "../../../../lib/internal/sandbox/nested-gits.ts";
import {
	type GitRules,
	gitRun as guarded,
	guardedExec,
	heldGit,
	NOT_MOVED,
	NOT_REPLAYED,
	NOT_TIDIED,
	refusedIn,
	treeGit,
	within,
	withoutDoor,
	withoutFolders,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";
import {
	LATE_MS,
	type LateWriter,
	lateWriter,
	timed,
} from "../../../support/late-writer.ts";

let home: string;
let trees: string;
let template: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "tree-git-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("tree-git");
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

describe("a path within a folder", () => {
	it("is one not there yet below a linked folder, judged where the link leads", () => {
		// A Mac's /tmp is a link, so a folder not yet made in its caches was
		// judged outside them.
		const folder = join(home, "really");
		mkdirSync(folder);
		const linked = join(home, "linked");
		symlinkSync(folder, linked);
		const missing = join(linked, "not-yet", "deeper");
		expect(
			within(missing, linked),
			"a path not made yet below the link is within the link",
		).toBe(true);
		expect(
			within(missing, folder),
			"a path not made yet below the link is within where it leads",
		).toBe(true);
		expect(
			within(join(folder, "not-yet"), linked),
			"a path not made yet in the real folder is within its link",
		).toBe(true);
		expect(
			within(join(home, "beside", "not-yet"), linked),
			"a path beside the real folder is not within its link",
		).toBe(false);
	});

	it("is judged inside a folder not there yet below a linked one", () => {
		const folder = join(home, "really");
		mkdirSync(folder);
		symlinkSync(folder, join(home, "linked"));
		const missing = join(home, "linked", "not-yet");
		expect(
			within(join(folder, "not-yet", "deeper"), missing),
			"a path below where the missing folder would be is within it",
		).toBe(true);
		expect(
			within(join(home, "not-yet", "deeper"), missing),
			"the same name beside the link is not within the missing folder",
		).toBe(false);
	});

	it("climbs from where a link leads, not from how its path is spelled", () => {
		mkdirSync(join(home, "really"));
		mkdirSync(join(home, "two"));
		symlinkSync(join(home, "really"), join(home, "two", "linked"));
		// Built as a string, since join would fold the `..` before within saw it.
		const climbed = `${join(home, "two", "linked")}/../beside`;
		expect(
			within(climbed, join(home, "two")),
			"`..` climbs from where the link leads, out of the folder spelled",
		).toBe(false);
		expect(
			within(climbed, home),
			"`..` from where the link leads stays within home",
		).toBe(true);
	});

	it("is judged where a link to nothing would make its file", () => {
		const folder = join(home, "really");
		mkdirSync(folder);
		symlinkSync(join(home, "outside", "file"), join(folder, "dangling"));
		expect(
			within(join(folder, "dangling"), folder),
			"a link to nothing outside is not within the folder holding it",
		).toBe(false);
		expect(
			within(join(folder, "dangling"), join(home, "outside")),
			"a link to nothing is within where it would make its file",
		).toBe(true);
	});

	it("is judged as spelled past where its links loop, in the folder holding it", () => {
		// A check refusing a folder that meets the work must still meet one
		// whose links loop, as a self-linked cache folder would.
		symlinkSync(join(home, "loop"), join(home, "loop"));
		expect(
			within(join(home, "loop"), home),
			"a looping link is within the folder holding it",
		).toBe(true);
		expect(
			within(join(home, "loop", "x"), join(home, "loop")),
			"a path below a looping link is within it, as spelled",
		).toBe(true);
		expect(
			within(home, join(home, "loop")),
			"the folder holding a looping link is not within it",
		).toBe(false);
		expect(
			within(join(home, "loop"), join(home, "beside")),
			"a looping link is not within a folder beside it",
		).toBe(false);
	});

	it("is judged past a linked folder above a loop", () => {
		const folder = join(home, "really");
		mkdirSync(folder);
		symlinkSync(folder, join(home, "linked"));
		symlinkSync(join(folder, "loop"), join(folder, "loop"));
		expect(
			within(join(home, "linked", "loop"), folder),
			"a loop below a linked folder is within where the link leads",
		).toBe(true);
	});

	it("keeps a relative path's way out", () => {
		expect(
			within(join("..", "x"), process.cwd()),
			"a relative path climbing out is not within the working folder",
		).toBe(false);
		expect(
			within("x", process.cwd()),
			"a relative name is within the working folder",
		).toBe(true);
	});
});

/**
 * The guard's answer without the folders it holds a git to finding no
 * link in, which `planted-links.test.ts` judges, and without what a
 * git that stages is looked behind by, which `staged-back.test.ts`
 * does: these cases are about the words git is given.
 */
const gitRun: typeof guarded = (...asked) => {
	const run = guarded(...asked);
	if ("refused" in run) return run;
	const { linkless: _linkless, staged: _staged, ...words } = run;
	return words;
};

/** What every git pi runs outside the fence is given first. */
const NO_MONITOR = ["-c", "core.fsmonitor=false"];

/**
 * What a git held to the guard is given first where the repository
 * holds no other inside it (`nested-gits.test.ts`).
 */
const ALONE = [...NO_MONITOR, ...NOT_REPLAYED, ...NOT_TIDIED, ...NOT_ENTERED];

/** The same where the git folder is a sandboxed command's to write, as a tree's own is. */
const IN_A_TREE = [
	...NO_MONITOR,
	...NOT_REPLAYED,
	...NOT_TIDIED,
	...NOT_MOVED,
	...NOT_ENTERED,
];

/** A status as such a git is given it. */
const STATUS = ["status", "--ignore-submodules=dirty"];

// No room unless a test makes one: the machine running the tests may be
// a room itself, with this home under the trees its git accepts.
const rules = (over: Partial<GitRules> = {}): GitRules => ({
	home,
	fenced: false,
	trees,
	room: join(home, "no-room"),
	...over,
});

/** A room's repository gets more than the monitor off (`own-settings.test.ts`). */
const asOnARoom = (...last: string[]) => ({
	args: expect.arrayContaining([
		...NO_MONITOR,
		"core.hookspath=/dev/null",
		...NOT_ENTERED,
		...last,
	]),
	// And is held to the reading of its own settings that answered it.
	settled: {
		git: expect.any(String),
		print: expect.stringMatching(/^[0-9a-f]{64}$/),
	},
});

/** A copy of the template repository at `where` under the home folder. */
function repository(where: string): string {
	const path = join(home, where);
	mkdirSync(path, { recursive: true });
	cpSync(template, path, { recursive: true });
	return path;
}

/** A worktree of `repo` cut where the work tool cuts them. */
async function tree(repo: string, name: string): Promise<string> {
	const path = join(trees, name);
	await git(repo, "worktree", "add", "-q", "--detach", path);
	return path;
}

describe("git that pi runs outside the sandbox", () => {
	it("names a tree's own git folder and working folder outright", async () => {
		const repo = repository("src/r");
		const cut = await tree(repo, "t");

		expect(gitRun(cut, ["status"], rules())).toEqual({
			args: [
				...IN_A_TREE,
				`--git-dir=${join(repo, ".git/worktrees/t")}`,
				`--work-tree=${cut}`,
				...STATUS,
			],
		});
		const ran = await guardedExec(spawnExec(), () => rules())("git", [
			"-C",
			join(cut),
			"rev-parse",
			"--show-toplevel",
		]);
		expect(ran.stdout.trim(), ran.stderr).toBe(cut);
	});

	// Council 000015 on #2686, F18: a record's path so spelled went to git
	// with no guard at all.
	it("names them for a command given a path spelled like git's own option", async () => {
		const repo = repository("src/r");
		const cut = await tree(repo, "t");
		const add = ["add", "--", "--git-dir=elsewhere"];

		expect(gitRun(cut, add, rules())).toEqual({
			args: [
				...IN_A_TREE,
				`--git-dir=${join(repo, ".git/worktrees/t")}`,
				`--work-tree=${cut}`,
				...add,
			],
		});
		expect(
			gitRun(cut, ["-c", "a=b", "--git-dir=elsewhere", "status"], rules()),
			"a git that names its own git folder is left to it, as before",
		).not.toHaveProperty("refused");
	});

	it("won't run where a .git file was pointed at a git folder of a command's own", async () => {
		const repo = repository("src/r");
		const cut = await tree(repo, "t");
		// What a fenced command can do: make a git folder it writes, with
		// a program for git to start, and point a tree at it.
		const forged = join(home, ".cache/forged");
		cpSync(join(repo, ".git"), forged, { recursive: true });
		const ran = join(home, "ran");
		const monitor = join(home, "monitor.sh");
		writeFileSync(monitor, `#!/bin/sh\ntouch ${ran}\n`);
		chmodSync(monitor, 0o755);
		writeFileSync(
			join(forged, "config"),
			`[core]\n\trepositoryformatversion = 0\n\tfsmonitor = ${monitor}\n`,
		);
		writeFileSync(join(cut, ".git"), `gitdir: ${forged}\n`);

		const answer = await guardedExec(spawnExec(), () => rules())("git", [
			"-C",
			cut,
			"status",
		]);

		expect(answer.code, answer.stderr).toBe(126);
		expect(answer.stderr).toContain("names no worktree");
		expect(existsSync(ran), "the forged monitor never ran").toBe(false);
		expect(refusedIn(cut, rules()), "the tree refused").toBe(cut);
	});

	it("won't run in a cut tree whose repository lies outside the guard, laid out to agree", async () => {
		const repo = repository("src/r");
		const cut = await tree(repo, "t");
		// The whole layout a check of the files alone would take: a
		// repository a command writes, its worktree pointing back.
		const forged = join(home, ".cache/forged");
		cpSync(join(repo, ".git"), forged, { recursive: true });
		const own = join(forged, "worktrees/t");
		writeFileSync(join(own, "gitdir"), `${join(cut, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(cut, ".git"), `gitdir: ${own}\n`);

		expect(gitRun(cut, ["status"], rules())).toMatchObject({
			top: cut,
			refused: expect.stringContaining(`a worktree of ${forged}`),
		});
	});

	it("won't run where a repository's git folder holds a commondir sending git elsewhere", async () => {
		const repo = repository("src/r");
		// git reads a main repository's commondir too, and takes that
		// folder's settings, whatever the fence keeps read-only here.
		const forged = join(home, ".cache/forged");
		cpSync(join(repo, ".git"), forged, { recursive: true });
		const ran = join(home, "ran");
		const monitor = join(home, "monitor.sh");
		writeFileSync(monitor, `#!/bin/sh\ntouch ${ran}\n`);
		chmodSync(monitor, 0o755);
		writeFileSync(
			join(forged, "config"),
			`[core]\n\trepositoryformatversion = 0\n\tfsmonitor = ${monitor}\n`,
		);
		writeFileSync(join(repo, ".git/commondir"), `${forged}\n`);
		const cut = join(trees, "t");
		mkdirSync(join(repo, ".git/worktrees/t"), { recursive: true });
		mkdirSync(cut);
		writeFileSync(join(cut, ".git"), `gitdir: ${repo}/.git/worktrees/t\n`);
		writeFileSync(join(repo, ".git/worktrees/t/gitdir"), `${cut}/.git\n`);
		writeFileSync(join(repo, ".git/worktrees/t/commondir"), "../..\n");

		const answer = await guardedExec(spawnExec(), () => rules())("git", [
			"-C",
			repo,
			"status",
		]);

		expect(answer.code, answer.stderr).toBe(126);
		expect(answer.stderr).toContain("holds a commondir");
		expect(existsSync(ran), "the forged monitor never ran").toBe(false);
		expect(gitRun(cut, ["status"], rules())).toMatchObject({
			top: cut,
			refused: expect.stringContaining("holds a commondir"),
		});
		expect(refusedIn(repo, rules()), "the repository refused").toBe(repo);
	});

	it("won't run in a repository of its own where trees are cut", () => {
		const own = join(trees, "made");
		mkdirSync(own);
		cpSync(template, own, { recursive: true });

		expect(gitRun(own, ["status"], rules())).toMatchObject({
			top: own,
			refused: expect.stringContaining("rather than a worktree"),
		});
	});

	it("won't follow a .git that is a link", () => {
		const folder = join(home, "linked");
		mkdirSync(folder);
		symlinkSync(join(template, ".git"), join(folder, ".git"));

		expect(gitRun(folder, ["status"], rules())).toMatchObject({
			refused: expect.stringContaining("is a link"),
		});
	});

	it("names the repository it refuses, from any folder below it", () => {
		const folder = join(home, "linked");
		mkdirSync(join(folder, "src"), { recursive: true });
		symlinkSync(join(template, ".git"), join(folder, ".git"));

		expect(refusedIn(join(folder, "src"), rules())).toBe(folder);
		expect(refusedIn(template, rules()), "git may run there").toBeUndefined();
	});

	it("holds a sandboxed session to repositories the fence guards", async () => {
		const guarded = repository("src/r");
		const scratch = repository(".cache/quest/clone");
		const scratchTree = await tree(scratch, "s");
		const fenced = rules({ fenced: true });

		expect(gitRun(guarded, ["status"], fenced)).toEqual({
			args: [...ALONE, ...STATUS],
		});
		expect(
			gitRun(repository("notes"), ["status"], fenced),
			"a repository in another entry of the home folder, which a command can make",
		).toMatchObject({ refused: expect.stringContaining("doesn't keep") });
		expect(gitRun(scratch, ["status"], fenced)).toMatchObject({
			top: scratch,
			refused: expect.stringContaining("doesn't keep read-only"),
		});
		expect(gitRun(scratchTree, ["status"], fenced)).toMatchObject({
			top: scratchTree,
			refused: expect.stringContaining(`a worktree of ${scratch}/.git`),
		});
		expect(
			gitRun(scratch, ["status"], rules()),
			"an unsandboxed session's commands could do anything anyway",
		).toEqual({ args: [...NO_MONITOR, "status"] });
		expect(
			gitRun(scratchTree, ["status"], rules()),
			"a cut tree is held to the guard in every session",
		).toMatchObject({ refused: expect.stringContaining("a worktree of") });
	});

	// Joel, 17:46 on 2 December: a room is held to the desktop's bar, so
	// pi's git accepts its checkouts and World trees under any fence.
	it("accepts a room's checkouts and trees under a fence, and nothing else there", async () => {
		const room = join(home, "room");
		const checkout = repository("room/src/core.nix");
		const laneTree = repository("room/trees/lane-a/src");
		const cut = await tree(checkout, "c");
		const beside = repository("room/runs/other");
		const fenced = rules({ fenced: true, room });

		expect(
			gitRun(checkout, ["status"], fenced),
			"not a room until World's store stands",
		).toMatchObject({ refused: expect.stringContaining("doesn't keep") });

		mkdirSync(join(room, "world.git", "objects"), { recursive: true });
		for (const [path, what] of [
			[checkout, "a room's checkout"],
			[laneTree, "a World tree in the room's trees"],
		] as const) {
			expect(gitRun(path, ["status"], fenced), what).toEqual(
				asOnARoom(...STATUS),
			);
		}
		expect(
			gitRun(cut, ["status"], fenced),
			"a tree cut from a room's checkout",
		).toEqual(asOnARoom(`--work-tree=${cut}`, "status"));
		// Today's room lanes run no sandbox, and push with the work tool.
		const unsandboxed = rules({ room });
		for (const command of ["status", "push"]) {
			expect(
				gitRun(cut, [command], unsandboxed),
				`a ${command} in an unsandboxed lane's tree runs as it did`,
			).toEqual({
				args: expect.not.arrayContaining(["core.hookspath=/dev/null"]),
			});
		}
		expect(
			gitRun(cut, ["push"], fenced),
			"a push where a sandboxed command writes the hooks",
		).toMatchObject({ refused: expect.stringContaining("won't push") });
		expect(
			gitRun(beside, ["status"], fenced),
			"a repository elsewhere on the room",
		).toMatchObject({ refused: expect.stringContaining("doesn't keep") });
	});

	// WCJQSG, 2 December: a room lane's review round refused World's tree
	// at /world/home/world/trees, where World's own layout keeps them.
	it("accepts World's own layout on a room, its repository and trees", async () => {
		const room = join(home, "room");
		mkdirSync(join(room, "world.git", "objects"), { recursive: true });
		const world = repository("room/home/world/git");
		const lane = join(room, "home", "world", "trees", "round", "src");
		mkdirSync(dirname(lane), { recursive: true });
		await git(world, "worktree", "add", "-q", "--detach", lane);
		const fenced = rules({ fenced: true, room });
		expect(gitRun(world, ["status"], fenced), "World's repository").toEqual(
			asOnARoom(...STATUS),
		);
		expect(gitRun(lane, ["status"], fenced), "a tree of it").toEqual(
			asOnARoom(
				`--git-dir=${join(world, ".git", "worktrees", "src")}`,
				`--work-tree=${lane}`,
				...STATUS,
			),
		);
		for (const [where, what] of [
			["room/home/other", "another folder of the room's home"],
			["room/home/world/scratch", "another folder of World's own"],
		] as const) {
			expect(gitRun(repository(where), ["status"], fenced), what).toMatchObject(
				{ refused: expect.stringContaining("doesn't keep") },
			);
		}
	});

	// 1OGSE7's round 000012 on #2658: a sandboxed command that can write
	// the room's home could point World's folder at any repository.
	it("refuses World's layout on a room where a folder of it is a link", () => {
		const room = join(home, "linked-room");
		mkdirSync(join(room, "world.git", "objects"), { recursive: true });
		const elsewhere = repository("elsewhere/world/git");
		mkdirSync(join(room, "home"), { recursive: true });
		symlinkSync(dirname(elsewhere), join(room, "home", "world"));
		const fenced = rules({ fenced: true, room });
		expect(
			gitRun(join(room, "home", "world", "git"), ["status"], fenced),
			"reached through the link",
		).toMatchObject({ refused: expect.stringContaining("doesn't keep") });
		expect(
			gitRun(elsewhere, ["status"], fenced),
			"where the link leads",
		).toMatchObject({ refused: expect.stringContaining("doesn't keep") });
	});

	// A cloud room starts a session in /world/src/REPO, which the fence
	// doesn't guard, while ~/src/REPO is its door (WCJQSG, 2 December).
	it("opens a refusal with the checkout of the same name under ~/src", async () => {
		const door = repository("src/mycelium");
		const seat = repository("world/src/mycelium");
		const seatTree = await tree(seat, "t");
		const lone = repository("world/src/lone");
		const fenced = rules({ fenced: true });
		const opens = `Cut it from ~/src/mycelium, if it's the same repository: \`work tree\` with checkout ${door}. `;

		const refused = gitRun(seat, ["status"], fenced);
		expect("refused" in refused && refused.refused, "the seat's refusal").toBe(
			`${opens}${seat} is a repository the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox. Cut the tree from a checkout under ~/src, or under a repository home the person's settings name in sections.fence.repositoryHomes, whose settings the fence keeps read-only (\`work tree\`).`,
		);
		const inTree = gitRun(seatTree, ["status"], fenced);
		expect(
			"refused" in inTree &&
				inTree.refused.startsWith(`${opens}${seatTree} is a worktree of`),
			"a tree of the seat opens with the door too",
		).toBe(true);
		const alone = gitRun(lone, ["status"], fenced);
		expect(
			"refused" in alone && alone.refused.startsWith(lone),
			"no door where ~/src holds no checkout of its name",
		).toBe(true);
		expect(gitRun(door, ["status"], fenced), "the door itself runs").toEqual({
			args: [...ALONE, ...STATUS],
		});
		expect(
			withoutDoor("refused" in refused ? refused.refused : "").startsWith(
				`${seat} is a repository`,
			),
			"the refusal without its door starts with the folder refused",
		).toBe(true);
	});

	it("passes what has no repository, or names its git folder, as it is", () => {
		const plain = join(home, "plain");
		mkdirSync(plain);

		expect(gitRun(plain, ["ls-remote", "x"], rules())).toEqual({
			args: [...NO_MONITOR, "ls-remote", "x"],
			unrooted: plain,
		});
		expect(
			gitRun(plain, ["--git-dir=/x", "status"], rules({ fenced: true })),
		).toEqual({ args: [...NO_MONITOR, "--git-dir=/x", "status"] });
	});

	it("carries the folder that held no git, as it really is, from any path to it", () => {
		const plain = join(home, "plain");
		mkdirSync(join(plain, "below"), { recursive: true });
		symlinkSync(plain, join(home, "alias"));

		expect(gitRun(join(home, "alias", "below"), ["status"], rules())).toEqual({
			args: [...NO_MONITOR, "status"],
			unrooted: join(plain, "below"),
		});
	});

	// The queue runs it there, so a link in the path it was given can't
	// be repointed to a repository while it waits.
	it("hands the queue the folder that held no git, and git's words without its folders", () => {
		const plain = join(home, "plain");
		mkdirSync(join(plain, "below"), { recursive: true });
		symlinkSync(plain, join(home, "alias"));
		const asked = ["-C", join(home, "alias"), "-C", "below", "push", "origin"];

		expect(heldGit(() => rules())("git", asked)).toEqual({
			args: [...NO_MONITOR, ...asked],
			unrooted: {
				folder: join(plain, "below"),
				args: [...NO_MONITOR, "push", "origin"],
			},
		});
		expect(withoutFolders(["-c", "a=-C", "-C", "x", "log", "-C"])).toEqual([
			"-c",
			"a=-C",
			"log",
			"-C",
		]);
	});

	// git reads a bare repository's objects from the folder its commondir
	// names, so HEAD and a commondir are a repository with settings of a
	// command's own choosing.
	it("finds a bare repository that names its objects through a commondir", () => {
		const bare = join(home, "bare");
		mkdirSync(join(bare, "below"), { recursive: true });
		writeFileSync(join(bare, "HEAD"), "ref: refs/heads/x\n");
		writeFileSync(join(bare, "commondir"), "/elsewhere\n");

		expect(gitRun(join(bare, "below"), ["status"], rules())).toMatchObject({
			top: bare,
			refused: expect.stringContaining("holds a commondir"),
		});
	});

	it("won't run where trees are cut when the repository it finds lies above them", () => {
		// A home kept as a repository of its own has a tree whose .git was
		// taken away answer to it.
		const above = repository("dots");
		const cutHere = join(above, "trees");
		mkdirSync(join(cutHere, "t"), { recursive: true });

		expect(
			gitRun(join(cutHere, "t"), ["status"], rules({ trees: cutHere })),
		).toMatchObject({
			top: join(cutHere, "t"),
			refused: expect.stringContaining("holds no .git"),
		});
		expect(gitRun(above, ["status"], rules({ trees: cutHere }))).toEqual({
			args: [...NO_MONITOR, "status"],
		});
	});

	// Any session's sandboxed commands can write a cut tree's folder, so
	// one can take its `.git` away while a push waits for the queue and
	// put back one naming a git folder of its own before the push runs.
	it("won't run where trees are cut in a folder holding no .git", async () => {
		const cut = await tree(repository("src/r"), "t");
		rmSync(join(cut, ".git"));
		const ran = await guardedExec(spawnExec(), () => rules())("git", [
			"-C",
			cut,
			"status",
		]);

		expect(gitRun(cut, ["status"], rules())).toMatchObject({
			top: cut,
			refused: expect.stringContaining("holds no .git"),
		});
		expect(ran.code, ran.stderr).toBe(126);
		expect(refusedIn(cut, rules()), "the tree refused").toBe(cut);
		expect(
			refusedIn(join(trees, "never-cut"), rules()),
			"a tree's folder not there yet",
		).toBe(join(trees, "never-cut"));
	});

	// Git takes a bare repository whose HEAD or objects is a link, so a
	// folder shaped so is found, and held to the guard, rather than read
	// as holding no git while pi's git runs its settings.
	it.each(["objects", "HEAD"])(
		"finds a bare repository whose %s is a link",
		(linked) => {
			const bare = join(home, ".cache/bare");
			cpSync(join(template, ".git"), bare, { recursive: true });
			cpSync(join(bare, linked), join(home, ".cache", `real-${linked}`), {
				recursive: true,
			});
			rmSync(join(bare, linked), { recursive: true });
			symlinkSync(join(home, ".cache", `real-${linked}`), join(bare, linked));

			expect(gitRun(bare, ["status"], rules({ fenced: true }))).toMatchObject({
				top: bare,
				refused: expect.stringContaining("doesn't keep read-only"),
			});
			expect(gitRun(bare, ["status"], rules())).toEqual({
				args: [...NO_MONITOR, "status"],
			});
		},
	);
});

// A fenced command chooses what stands at a tree's `.git`, and the guard
// reads it before every git pi runs and in reclaim's survey, so a read
// waiting on a fifo would hold them all. Each writer is late and names
// what a good tree's file would, so a read that waits is slow and finds
// the tree's git.
describe("a tree's git where a fifo stands", () => {
	const writers: LateWriter[] = [];
	afterEach(() => {
		for (const writer of writers.splice(0)) writer.stop();
	});

	/** A tree at `trees/<name>` and its own folder in a repository's git. */
	function layout(name: string): { tree: string; own: string } {
		const repo = join(home, "src", name, ".git");
		const own = join(repo, "worktrees", name);
		const tree = join(trees, name);
		mkdirSync(join(repo, "objects"), { recursive: true });
		mkdirSync(own, { recursive: true });
		mkdirSync(tree);
		return { tree, own };
	}

	it("is none, at once, where the tree's .git is a fifo", () => {
		const { tree, own } = layout("fifo-dot-git");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writers.push(lateWriter(join(tree, ".git"), `gitdir: ${own}\n`));

		const read = timed(() => treeGit(tree, "/nowhere-home"));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value).toBeUndefined();
	});

	it("is none, at once, where its way back is a fifo", () => {
		const { tree, own } = layout("fifo-gitdir");
		writeFileSync(join(tree, ".git"), `gitdir: ${own}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writers.push(lateWriter(join(own, "gitdir"), `${join(tree, ".git")}\n`));

		const read = timed(() => treeGit(tree, "/nowhere-home"));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value).toBeUndefined();
	});

	it("is none, at once, where its commondir is a fifo", () => {
		const { tree, own } = layout("fifo-commondir");
		writeFileSync(join(tree, ".git"), `gitdir: ${own}\n`);
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writers.push(lateWriter(join(own, "commondir"), "../..\n"));

		const read = timed(() => treeGit(tree, "/nowhere-home"));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value).toBeUndefined();
	});

	it("is the tree's git where every file is plain", () => {
		const { tree, own } = layout("plain");
		writeFileSync(join(tree, ".git"), `gitdir: ${own}\n`);
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");

		expect(treeGit(tree, "/nowhere-home")).toEqual({
			gitDir: own,
			common: join(home, "src", "plain", ".git"),
		});
	});
});
