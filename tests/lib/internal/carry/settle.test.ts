/**
 * Letting the old place go once a carried session has arrived, through
 * real git: a worktree holding only what was carried goes, one holding
 * anything since stays and is named, and a checkout of its own stays.
 */

import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Exec, spawnExec } from "../../../../lib/core/exec/index.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	holderIn,
	lsofCwds,
	processCwds,
	type SettleLine,
	settle,
} from "../../../../lib/internal/carry/settle.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	holdsBytesOf,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261116-SETTLE";

/**
 * A home with a checkout at `~/src/app` and a worktree of it on `topic`
 * at `~/trees/app-topic`, holding an unpushed commit and a change.
 */
async function homeWithWorktree() {
	const origin = await bareOrigin(made);
	const home = folder(made, "home");
	const checkout = await cloneAt(origin, join(home, "src", "app"));
	const tree = join(home, "trees", "app-topic");
	mkdirSync(join(home, "trees"), { recursive: true });
	await git(checkout, "worktree", "add", "-q", "-b", "topic", tree);
	await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	const from = join(folder(made, "scratch"), QUEST, "handover", "kestrel");
	return { home, checkout, tree, from };
}

/**
 * Commits a file in `zone` and one in `elsewhere`, and stands `tree`
 * in a sparse checkout of `zone` alone.
 */
async function sparseWithout(
	tree: string,
	...kept: readonly string[]
): Promise<void> {
	mkdirSync(join(tree, "zone"));
	mkdirSync(join(tree, "elsewhere"));
	await commit(tree, "zone/kept.txt", "kept\n");
	await commit(tree, "elsewhere/left.txt", "left\n");
	await commit(tree, "elsewhere/other.txt", "other\n");
	await git(tree, "sparse-checkout", "set", "--cone", ...kept, "zone");
}

/** What the patches carried into `from` say, one after another. */
function patchesIn(from: string): string {
	return readdirSync(from)
		.filter((name) => name.endsWith(".patch"))
		.map((name) => readFileSync(join(from, name), "utf8"))
		.join("");
}

async function carried(
	home: string,
	from: string,
	trees: readonly string[],
): Promise<void> {
	await carryAway({
		exec,
		into: from,
		home,
		quest: QUEST,
		session: { id: "s-1", cwd: trees[0] ?? home },
		trees,
	});
}

async function settled(
	home: string,
	from: string,
	{
		runsHere = false,
		holder,
		through = exec,
	}: { runsHere?: boolean; holder?: string; through?: Exec } = {},
): Promise<{ whole: boolean; lines: SettleLine[]; forgot: string[] }> {
	const lines: SettleLine[] = [];
	const forgot: string[] = [];
	const whole = await settle({
		exec: through,
		from,
		session: "s-1",
		home,
		runsHere,
		holderOf: async () => holder,
		forget: (folder) => forgot.push(folder),
		say: (line) => lines.push(line),
	});
	return { whole, lines, forgot };
}

describe("letting the old place go", () => {
	it("lets go of a worktree holding only what was carried, and keeps its branch", async () => {
		const { home, checkout, tree, from } = await homeWithWorktree();
		const head = await git(tree, "rev-parse", "HEAD");
		await carried(home, from, [tree]);

		const { whole, lines, forgot } = await settled(home, from);

		expect(forgot, "its broker record is dropped").toEqual([tree]);
		expect(lines).toEqual([
			{ kind: "tree", path: "~/trees/app-topic", did: "let go" },
			{ kind: "settled", session: "s-1", let: 1 },
		]);
		expect(whole, "it settled").toBe(true);
		expect(existsSync(tree), "the worktree is gone").toBe(false);
		expect(
			await git(checkout, "rev-parse", "topic"),
			"its branch still names its commit",
		).toBe(head);
	});

	it("keeps every tree when one has a commit the carry lacks, naming it", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		await commit(tree, "later.txt", "after the carry\n");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			path: "~/trees/app-topic",
			did: "kept",
		});
		expect(lines[0]?.kind === "tree" ? lines[0].why : "").toMatch(
			/commits since the carry/,
		);
		expect(lines.at(-1)).toMatchObject({ kind: "failed" });
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	it("keeps a tree whose uncommitted changes differ from those carried", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		writeFileSync(join(tree, "new.txt"), "written after the carry\n");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]?.kind === "tree" ? lines[0].why : "").toMatch(
			/uncommitted changes differ/,
		);
		expect(existsSync(join(tree, "new.txt")), "nothing was lost").toBe(true);
	});

	// Git told to expect files outside a sparse checkout's patterns
	// passes over one that stands there, so a carry never takes what was
	// written to it and letting the tree go would delete it.
	it("keeps a tree holding a file git is told to pass over, naming it", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await sparseWithout(tree);
		await git(tree, "config", "sparse.expectFilesOutsideOfPatterns", "true");
		mkdirSync(join(tree, "elsewhere"));
		writeFileSync(join(tree, "elsewhere", "left.txt"), "edited by hand\n");
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/elsewhere\/left\.txt.*told to pass over/su),
		});
		expect(
			existsSync(join(tree, "elsewhere", "left.txt")),
			"nothing was lost",
		).toBe(true);
	});

	// A sparse index keeps a folder outside the patterns as one entry,
	// which is never opened to see what stands in it.
	it("keeps a tree holding a folder its sparse index keeps closed, naming it", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await sparseWithout(tree, "--sparse-index");
		await git(tree, "config", "sparse.expectFilesOutsideOfPatterns", "true");
		mkdirSync(join(tree, "elsewhere"));
		writeFileSync(join(tree, "elsewhere", "new.txt"), "never added\n");
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/^It holds elsewhere, which git/u),
		});
		expect(
			existsSync(join(tree, "elsewhere", "new.txt")),
			"nothing was lost",
		).toBe(true);
	});

	// The same mark laid by hand, in a tree that is not sparse at all.
	it("keeps a tree holding a file marked by hand for git to pass over", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await git(tree, "update-index", "--skip-worktree", "work.txt");
		writeFileSync(join(tree, "work.txt"), "edited by hand\n");
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/^It holds work\.txt, which git/u),
		});
		expect(readFileSync(join(tree, "work.txt"), "utf8")).toBe(
			"edited by hand\n",
		);
	});

	// Git told to assume a file unchanged shows no edit to it either
	// (run on git 2.56.1: its status is empty and its add ends well), so
	// the carry has git look at each such file once more before its add.
	it("carries an edit to a file git is told to assume unchanged, and lets the tree go", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await git(tree, "update-index", "--assume-unchanged", "work.txt");
		writeFileSync(join(tree, "work.txt"), "edited by hand\n");
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from);

		expect(patchesIn(from), "the edit went with the carry").toContain(
			"+edited by hand",
		);
		expect(lines[0]).toMatchObject({ kind: "tree", did: "let go" });
		expect(whole, "it settled").toBe(true);
	});

	it("keeps a tree whose file git is told to assume unchanged was edited since the carry", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await git(tree, "update-index", "--assume-unchanged", "work.txt");
		await carried(home, from, [tree]);
		writeFileSync(join(tree, "work.txt"), "edited after the carry\n");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/uncommitted changes differ/u),
		});
		expect(readFileSync(join(tree, "work.txt"), "utf8")).toBe(
			"edited after the carry\n",
		);
	});

	it("keeps a tree whose index git can't list, saying so", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		const index = await git(
			tree,
			"rev-parse",
			"--path-format=absolute",
			"--git-path",
			"index",
		);
		writeFileSync(index, "no index at all\n");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			// Git's own reason follows, in whatever language it speaks here.
			why: expect.stringMatching(/^git couldn't list what it passes over: \S/u),
		});
		expect(existsSync(tree), "the tree stands").toBe(true);
	});

	it("lets go of a sparse tree where nothing stands that its checkout leaves out", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await sparseWithout(tree);
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from);

		expect(lines[0]).toMatchObject({ kind: "tree", did: "let go" });
		expect(whole, "it settled").toBe(true);
	});

	// The edit is written with no git run between it and the carry, so
	// the carry reads the index as the sparse checkout left it.
	it.each([
		["cones", []],
		["cones in a sparse index", ["--sparse-index"]],
	] as const)(
		"lets go of a sparse tree whose edit outside its patterns went with the carry, kept as %s",
		async (_, kept) => {
			const { home, tree, from } = await homeWithWorktree();
			await sparseWithout(tree, ...kept);
			mkdirSync(join(tree, "elsewhere"));
			writeFileSync(join(tree, "elsewhere", "left.txt"), "edited by hand\n");
			await carried(home, from, [tree]);

			const { whole, lines } = await settled(home, from);

			expect(patchesIn(from), "the edit went with the carry").toContain(
				"+edited by hand",
			);
			expect(lines[0]).toMatchObject({ kind: "tree", did: "let go" });
			expect(whole, "it settled").toBe(true);
		},
	);

	it("keeps a sparse tree edited outside its patterns since the carry", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await sparseWithout(tree);
		await carried(home, from, [tree]);
		mkdirSync(join(tree, "elsewhere"));
		writeFileSync(join(tree, "elsewhere", "left.txt"), "edited after\n");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/uncommitted changes differ/u),
		});
		expect(
			readFileSync(join(tree, "elsewhere", "left.txt"), "utf8"),
			"nothing was lost",
		).toBe("edited after\n");
	});

	// A sparse checkout of a large repository lists nearly all of it as
	// skipped: World's index, listed whole, ran to 284,626,480 characters
	// on a cloud room, past what one command may say. The ceiling here
	// is small and the tree's index wide, to the same effect.
	it("lets go of a sparse tree whose index lists past what a command may say", async () => {
		const { home, tree, from } = await homeWithWorktree();
		mkdirSync(join(tree, "wide"));
		for (let i = 0; i < 80; i++) {
			writeFileSync(join(tree, "wide", `${"file-".repeat(12)}${i}.txt`), "");
		}
		await git(tree, "add", "wide");
		await git(tree, "commit", "-q", "-m", "add a wide folder");
		await sparseWithout(tree);
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from, {
			through: spawnExec({ maxOutputChars: 4000 }),
		});

		expect(lines[0]).toMatchObject({ kind: "tree", did: "let go" });
		expect(whole, "it settled").toBe(true);
	});

	it("leaves a checkout of its own where it is, since only worktrees are let go", async () => {
		const { home, checkout, from } = await homeWithWorktree();
		await carried(home, from, [checkout]);

		const { whole, lines } = await settled(home, from);

		expect(lines[0]).toMatchObject({
			kind: "tree",
			path: "~/src/app",
			did: "stays",
		});
		expect(whole, "a checkout staying doesn't stop it settling").toBe(true);
		expect(existsSync(checkout), "the checkout stays").toBe(true);
	});

	it("says a tree already gone is gone, so settling twice is settled", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		await settled(home, from);

		const { whole, lines } = await settled(home, from);

		expect(lines).toEqual([
			{ kind: "tree", path: "~/trees/app-topic", did: "gone" },
			{ kind: "settled", session: "s-1", let: 0 },
		]);
		expect(whole, "settled again").toBe(true);
	});

	it("refuses while the session runs on this machine, letting nothing go", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from, { runsHere: true });

		expect(whole, "it didn't settle").toBe(false);
		expect(lines).toEqual([
			{
				kind: "failed",
				why: "Session s-1 runs on this machine again, so its place here is still in use.",
			},
		]);
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	it("keeps a tree something live here stands in, though it changed nothing", async () => {
		const { home, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);

		const { whole, lines } = await settled(home, from, {
			holder: "Process 42 works inside it.",
		});

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toEqual({
			kind: "tree",
			path: "~/trees/app-topic",
			did: "kept",
			why: "Process 42 works inside it.",
		});
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	// A linked worktree reads a work tree from settings of its own
	// (run on git 2.56.1), and letting a tree go takes its changes anew
	// to tell them from those carried: an add over that other folder.
	it("keeps a tree whose settings name another folder as its work tree, hashing none of its files", async () => {
		const { home, checkout, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		const other = folder(made, "other");
		writeFileSync(join(other, "key.txt"), "kept closed\n");
		await git(checkout, "config", "extensions.worktreeConfig", "true");
		await git(tree, "config", "--worktree", "core.worktree", other);

		const { whole, lines } = await settled(home, from);

		expect(
			await holdsBytesOf(tree, join(other, "key.txt")),
			"the other folder's file is no object of the tree's",
		).toBe(false);
		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/core\.worktree.*unset/su),
		});
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	it("keeps a tree whose settings name a folder that isn't there as its work tree", async () => {
		const { home, checkout, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		await git(checkout, "config", "extensions.worktreeConfig", "true");
		await git(
			tree,
			"config",
			"--worktree",
			"core.worktree",
			join(home, "gone"),
		);

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: expect.stringMatching(/gone".*core\.worktree.*unset/su),
		});
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	// Told it has no work tree at all, git answers no top.
	it("keeps a tree git can't say the top of", async () => {
		const { home, checkout, tree, from } = await homeWithWorktree();
		await carried(home, from, [tree]);
		await git(checkout, "config", "extensions.worktreeConfig", "true");
		await git(tree, "config", "--worktree", "core.bare", "true");

		const { whole, lines } = await settled(home, from);

		expect(whole, "it didn't settle").toBe(false);
		expect(lines[0]).toMatchObject({
			kind: "tree",
			did: "kept",
			why: "git couldn't say where its top lies.",
		});
		expect(existsSync(tree), "the worktree stays").toBe(true);
	});

	it("refuses when no done file names the session", async () => {
		const { home, from } = await homeWithWorktree();

		const { whole, lines } = await settled(home, from);

		expect(whole, "nothing to settle").toBe(false);
		expect(lines).toEqual([
			{
				kind: "failed",
				why: `No done file in ${from} names session s-1, so nothing here was carried to let go.`,
			},
		]);
	});
});

describe("what stands in a tree here", () => {
	it("names a live session the work broker's record says holds it", async () => {
		const tree = folder(made, "held");

		const why = await holderIn(tree, {
			brokerHolds: async () => 2,
			cwds: async () => [],
			self: process.pid,
		});

		expect(why).toBe("The work broker's record says 2 live sessions hold it.");
	});

	it("names a process working inside it, and none beside it", async () => {
		const tree = realpathSync(folder(made, "app"));
		const holders = (cwd: string) => ({
			brokerHolds: async () => 0,
			cwds: async () => [{ pid: 4242, cwd }],
			self: process.pid,
		});

		expect(await holderIn(tree, holders(join(tree, "src")))).toBe(
			"Process 4242 works inside it, so letting it go would pull its folder out from under it.",
		);
		expect(
			await holderIn(tree, holders(`${tree}-sibling`)),
			"a folder whose name merely starts the same is elsewhere",
		).toBeUndefined();
		expect(
			await holderIn(tree, { ...holders(tree), self: 4242 }),
			"and the process asking never holds it",
		).toBeUndefined();
	});

	it("finds a real process standing in a folder", async () => {
		const tree = realpathSync(folder(made, "stood-in"));
		// Waits until killed, standing in the tree meanwhile.
		const child = spawn("node", ["-e", "setInterval(() => {}, 1000)"], {
			cwd: tree,
			stdio: "ignore",
		});
		try {
			const pid = child.pid ?? -1;
			const cwds = await processCwds(exec);
			expect(
				cwds.find((one) => one.pid === pid)?.cwd,
				"the child's folder is read",
			).toBe(tree);
		} finally {
			child.kill();
		}
	});

	it("reads lsof's folders as a Mac lists them", () => {
		expect(
			lsofCwds("p12\nfcwd\nn/Users/joel/src/app\np40\nfcwd\nn/\n"),
		).toEqual([
			{ pid: 12, cwd: "/Users/joel/src/app" },
			{ pid: 40, cwd: "/" },
		]);
	});
});
