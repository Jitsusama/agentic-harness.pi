/**
 * The strict profile on a room, where every lane's trees share one
 * repository's worktrees: what a granted folder or the folder a command
 * stands in lets it write there, and that the rules ask the machine for
 * the room's work folder where none is named.
 */

import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	standingOnRoom,
	strictRules,
	writesOnRoom,
} from "../../../../lib/internal/sandbox/strict-rules.ts";
import { offARoom, onARoom } from "../../../support/room-disk.ts";

// These cases name the room's work folder themselves; `undefined` for
// it asks the machine, so the machine's disk is read as no room's
// unless a case reads it as one (tests/support/room-disk.ts).
beforeEach(() => {
	offARoom();
});
afterEach(() => vi.restoreAllMocks());

/** The session these cases run in. */
const SESSION = { PI_SESSION_ID: "0a1b-session" };

// On a room every lane's trees share one repository's worktrees, and
// another lane's git folder there is that lane's tree, so a machine's
// grant of it whole would reach them all (round 000008 on #2660, B).
describe("the strict profile on a room", () => {
	let top: string;
	let bare: string;
	let tree: string;

	beforeEach(() => {
		top = realpathSync(mkdtempSync(join(tmpdir(), "strict-room-")));
		// No one's settings, so neither the person's nor the machine's decide.
		const env = {
			...process.env,
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_AUTHOR_NAME: "t",
			GIT_AUTHOR_EMAIL: "t@t",
			GIT_COMMITTER_NAME: "t",
			GIT_COMMITTER_EMAIL: "t@t",
		};
		const run = (cwd: string, ...args: string[]) =>
			execFileSync("git", args, { cwd, env, stdio: "ignore" });
		const source = join(top, "source");
		mkdirSync(source);
		run(source, "init", "-q");
		run(source, "commit", "-q", "--allow-empty", "-m", "first");
		bare = join(top, "world.git");
		run(top, "clone", "-q", "--bare", source, bare);
		tree = join(top, "trees", "mine");
		run(bare, "worktree", "add", "-q", "--detach", tree);
		run(
			bare,
			"worktree",
			"add",
			"-q",
			"--detach",
			join(top, "trees", "theirs"),
		);
	});

	afterEach(() => rmSync(top, { recursive: true, force: true }));

	it("grants only the git folder of the tree it stands in, never the worktrees whole", () => {
		const worktrees = join(bare, "worktrees");
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: join(tree, "zone"),
			grants: { read: [], write: [join(bare, "objects"), worktrees] },
		};
		mkdirSync(place.cwd);
		const work = join(top, "trees", ".pi-work");
		mkdirSync(join(work, "lane-b", "trees", "x"), { recursive: true });

		const written = writesOnRoom(place, [bare], work);

		expect(written).toContain(join(bare, "objects"));
		expect(written, "its own tree's").toContain(join(worktrees, "mine"));
		expect(written, "never whole").not.toContain(worktrees);
		expect(written, "never another lane's").not.toContain(
			join(worktrees, "theirs"),
		);
		expect(
			writesOnRoom(place, [bare], undefined),
			"off a room, as the machine grants it",
		).toEqual(place.grants.write);

		// Landlock can't take back what a grant of the repository gives, so
		// it is given in parts (ISXEG8 [969c4691]).
		const wholly = { ...place, grants: { read: [], write: [bare] } };
		const parts = writesOnRoom(wholly, [bare], work);
		expect(parts, "what a commit writes").toEqual(
			expect.arrayContaining([join(bare, "objects"), join(bare, "refs")]),
		);
		expect(parts, "its own tree's").toContain(join(worktrees, "mine"));
		for (const never of [bare, worktrees, join(bare, "hooks")]) {
			expect(parts, never.slice(top.length)).not.toContain(never);
		}

		// A room grants its trees folder, where the fence's lanes keep
		// their trees in the work folder (48BD93D0 [ec775acd]).
		const trees = join(top, "trees");
		// A link a fence lane planted, leading back into the work folder.
		symlinkSync(work, join(trees, "planted"));
		const folder = { ...place, grants: { read: [], write: [trees] } };
		const beside = writesOnRoom(folder, [bare], work);
		expect(beside, "the trees beside the work folder").toEqual(
			expect.arrayContaining([join(trees, "mine"), join(trees, "theirs")]),
		);
		for (const never of [
			trees,
			work,
			join(trees, "planted"),
			join(work, "lane-b"),
			join(worktrees, "mine"),
		]) {
			expect(beside, never.slice(top.length)).not.toContain(never);
		}

		// A grant of the folder above both, as World nodes grant /world,
		// splits the repository it holds (round 000022, A).
		mkdirSync(join(trees, "a,b"));
		const world = { ...place, grants: { read: [], write: [top] } };
		const above = writesOnRoom(world, [bare], work);
		expect(above, "what a commit writes, and its own tree's").toEqual(
			expect.arrayContaining([
				join(bare, "objects"),
				join(worktrees, "mine"),
				join(trees, "mine"),
			]),
		);
		for (const never of [
			top,
			bare,
			worktrees,
			join(bare, "hooks"),
			join(bare, "config"),
			join(worktrees, "theirs"),
			trees,
			work,
			join(trees, "a,b"),
		]) {
			expect(above, never.slice(top.length)).not.toContain(never);
		}
	});

	it("writes nothing of the work folder or the repository where it stands above them", () => {
		const trees = join(top, "trees");
		const work = join(trees, ".pi-work");
		mkdirSync(join(work, "lane-b", "trees", "x"), { recursive: true });
		const never = [work, join(work, "lane-b"), bare, trees, top];

		for (const cwd of [top, trees]) {
			const written = standingOnRoom(cwd, [bare], work);
			expect(written, cwd.slice(top.length)).toEqual(
				expect.arrayContaining([join(trees, "mine"), join(trees, "theirs")]),
			);
			for (const each of never) {
				expect(written, `${cwd.slice(top.length)}: ${each}`).not.toContain(
					each,
				);
			}
		}
		expect(standingOnRoom(join(work, "lane-b"), [bare], work)).toEqual([]);
		expect(standingOnRoom(tree, [bare], work), "a tree beside it").toEqual([
			tree,
		]);
		expect(standingOnRoom(top, [bare], undefined), "off a room").toEqual([top]);
	});

	it("splits a repository beside the work folder the machine doesn't name, and reads a link to it through", () => {
		const trees = join(top, "trees");
		const work = join(trees, ".pi-work");
		mkdirSync(join(work, "lane-b"), { recursive: true });
		const link = join(top, "home-link");
		symlinkSync(top, link);
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: tree,
			grants: { read: [], write: [top] },
		};
		const never = [top, link, bare, join(bare, "hooks"), trees, work];

		// Round 000003 on #2660, A: a grant of /world names no repository.
		for (const [what, written] of [
			["granted, named by none", writesOnRoom(place, [], work)],
			[
				"granted through a link",
				writesOnRoom(
					{ ...place, grants: { read: [], write: [link] } },
					[],
					work,
				),
			],
			["standing, named by none", standingOnRoom(top, [], work)],
			["standing through a link", standingOnRoom(link, [], work)],
		] as const) {
			expect(written, what).toContain(join(trees, "mine"));
			for (const each of never) {
				expect(written, `${what}: ${each}`).not.toContain(each);
			}
		}
		expect(writesOnRoom(place, [], work), "what a commit writes").toEqual(
			expect.arrayContaining([
				join(bare, "objects"),
				join(bare, "worktrees", "mine"),
			]),
		);

		// A .git planted in a tree it writes, naming another's git folder (B).
		const theirs = join(trees, "theirs");
		writeFileSync(join(theirs, ".git"), `gitdir: ${bare}/worktrees/mine\n`);
		expect(
			writesOnRoom({ ...place, cwd: theirs }, [], work),
			"no git folder a planted .git names",
		).not.toContain(join(bare, "worktrees", "mine"));
	});

	it("writes no tree in the room's work folder, which only the fence's lanes cut in", () => {
		const work = join(top, "trees");
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: tree,
			grants: { read: [], write: [join(bare, "worktrees")] },
		};

		expect(
			writesOnRoom(place, [bare], work),
			"no git folder of a tree there",
		).not.toContain(join(bare, "worktrees", "mine"));
	});
});

// The cases that take the machine's own answer through the rules:
// without them the defaults could stop asking and every other case
// would still pass. Where `/world` is a room's it is granted in parts,
// and where it is no folder at all nothing of it is granted.
describe("the strict profile where the machine's disk is a room's", () => {
	const place = {
		home: "/home/worker",
		runtimeDir: "/run/user/1001",
		cwd: "/home/worker/work",
		env: SESSION,
		grants: { read: [], write: [] as string[] },
	};

	beforeEach(() => {
		onARoom();
	});

	it("never grants the room's disk whole, nor the folder every lane's trees stand in", () => {
		const rules = strictRules({
			...place,
			grants: { read: [], write: ["/world"] },
		});

		expect(rules).not.toContainEqual(["--rwx", "/world"]);
		expect(rules).not.toContainEqual(["--rwx", "/world/trees"]);
	});

	it("never lets a command standing on the room's disk write it whole", () => {
		const rules = strictRules({ ...place, cwd: "/world" });

		expect(rules).not.toContainEqual(["--rwx", "/world"]);
		expect(rules).not.toContainEqual(["--rwx", "/world/trees"]);
	});
});
