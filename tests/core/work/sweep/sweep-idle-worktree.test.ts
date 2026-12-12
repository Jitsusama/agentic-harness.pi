/**
 * Taking back the worktrees a live session left clean, its branch
 * holding all it has, on a remote or only in the checkout, out of a real
 * repository, as the snapshot cases in `sweep-idle.test.ts` do. Nothing
 * exists only in such a tree, and its branch stays at its head while the
 * session lives, so asking for it again checks out the same branch and
 * head. Long because every case is one rule's, the take of a live
 * session's worktree, read against the same real repository and remote,
 * and a split by case would part what only together says when it goes.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	branchAt,
	HOUR,
	IDLE,
	leaveAlone,
	OPEN_SESSION,
	pushedAndLeft,
	sweepWhileOpen,
	untouchedFor,
} from "../support/idle-worktree.ts";
import {
	disposeAll,
	exec,
	machine,
	pinnedWhereNoRefHolds,
	RUNNING,
	setUp,
} from "../support/sweep-live.ts";

/**
 * Whether this machine's filesystem takes a file name that isn't UTF-8:
 * a Mac's APFS refuses one before git ever sees it.
 */
function takesNamesNotUtf8(): boolean {
	const folder = mkdtempSync(join(tmpdir(), "latin-"));
	try {
		writeFileSync(
			Buffer.concat([Buffer.from(`${folder}/`), Buffer.from("\xE9", "latin1")]),
			"",
		);
		return true;
	} catch {
		return false;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

afterEach(disposeAll);
afterEach(() => {
	vi.unstubAllEnvs();
});

/**
 * A live session's tree on `branch`, pushed, whose one commit wrote
 * `first` to a file and was amended to write `then`, with new words,
 * so its HEAD reflog alone holds the first copy.
 */
async function amendedTo(
	setup: Awaited<ReturnType<typeof setUp>>,
	branch: string,
	first: string | Buffer,
	then: string | Buffer,
): Promise<string> {
	const { tree } = await pushedAndLeft(setup, branch, IDLE);
	const file = join(tree, `${branch}.txt`);
	writeFileSync(file, first);
	await git(tree, "add", `${branch}.txt`);
	await git(tree, "commit", "-q", "-m", "first");
	writeFileSync(file, then);
	await git(tree, "add", `${branch}.txt`);
	await git(tree, "commit", "-q", "--amend", "-m", "first, amended");
	await git(tree, "push", "-q", "origin", branch);
	await leaveAlone(setup, tree, IDLE);
	return tree;
}

/** One commit adding each of `names` in `tree`, oldest first. */
async function commitsOfFiles(
	tree: string,
	names: readonly string[],
): Promise<string[]> {
	const made: string[] = [];
	for (const name of names) {
		writeFileSync(join(tree, name), `${name}\n`);
		await git(tree, "add", name);
		await git(tree, "commit", "-q", "-m", `add ${name}`);
		made.push((await git(tree, "rev-parse", "HEAD")).trim());
	}
	return made;
}

/**
 * The sweep's record memory, telling `holding` as a take's guard, run
 * while the record's lock is held, begins (true) and ends (false).
 */
function lockedWith(
	setup: Awaited<ReturnType<typeof setUp>>,
	holding: (held: boolean) => void | Promise<void>,
): Awaited<ReturnType<typeof setUp>>["memory"] {
	return Object.assign(Object.create(setup.memory), {
		whileUnusedSince: (
			path: string,
			since: number,
			take: () => Promise<boolean>,
			key?: string,
		) =>
			setup.memory.whileUnusedSince(
				path,
				since,
				async () => {
					await holding(true);
					try {
						return await take();
					} finally {
						await holding(false);
					}
				},
				key,
			),
	});
}

describe("taking the worktrees a live session left clean and pushed", () => {
	it("takes one an open session left unused a day, its branch on origin, saying whose and why", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "left-a-day", IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "left-a-day",
				sessions: [OPEN_SESSION],
				commit,
				remote: "origin/left-a-day",
				why: "unused for 24 h while its session stayed open, its branch on origin/left-a-day",
			},
		]);
		expect(existsSync(tree), `${tree} is still there`).toBe(false);
		expect(setup.memory.recall().map((one) => one.path)).not.toContain(tree);
		expect(
			await branchAt(setup.main, "left-a-day"),
			"its branch, which asking again checks out",
		).toBe(commit);
	});

	it("takes one its live quest claims until spent and lets idle rules take, keeping the rest it claims", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", IDLE);

		const outcome = await sweepWhileOpen(setup, {
			claims: {
				held: [],
				untilSpent: [older.tree, newest.tree],
				idleMayTake: [older.tree],
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([older.tree]);
		expect(existsSync(newest.tree), "the quest's newest is kept").toBe(true);
	});

	it("takes none a holder's list lets idle rules take, since a list can't be asked again, in a run that took one it kept", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		// The quest's newest, its session ended and trunk holding its branch,
		// which reclaim's rules take before the idle phase.
		const newest = await setup.cut("cut-last", ["-b", "cut-last", "@", "main"]);

		const outcome = await sweepWhileOpen(setup, {
			claims: {
				held: [],
				untilSpent: [older.tree, newest],
				idleMayTake: [older.tree],
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([newest]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
		expect(outcome.idleLetGoNone, "why none went").toBe(
			"this run took or refused a tree a list of claims kept, and a list can't be asked again",
		);
	});

	it("asks again after taking a tree its holder kept, and keeps what the holder no longer lets go", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await setup.cut("cut-last", ["-b", "cut-last", "@", "main"]);

		const outcome = await sweepWhileOpen(setup, {
			// As a quest does: an older tree goes only while its newest stands.
			claims: () => ({
				held: [],
				untilSpent: [older.tree, newest],
				idleMayTake: existsSync(newest) ? [older.tree] : [],
			}),
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([newest]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
		expect(outcome.idleLetGoNone, "why none went").toBe(
			"asked again, the holders let none of them go",
		);
	});

	it("asks again before the idle phase, so an older tree stays once its newest went some other way", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", IDLE);
		let asked = 0;

		const outcome = await sweepWhileOpen(setup, {
			claims: async () => {
				asked += 1;
				const answer = {
					held: [],
					untilSpent: [older.tree, newest.tree],
					idleMayTake: existsSync(newest.tree) ? [older.tree] : [],
				};
				// The quest's own session releases its newest as the run goes,
				// which nothing in the run's outcome records.
				if (asked === 1) {
					await git(setup.main, "worktree", "remove", "--force", newest.tree);
				}
				return answer;
			},
		});

		expect(outcome.taken, "what the run took").toEqual([]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
	});

	it("takes no older tree once its newest goes during the idle phase", async () => {
		const setup = await setUp();
		// Left longer, so the phase judges it first.
		const bystander = await pushedAndLeft(setup, "nobody-s", 2 * IDLE);
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", IDLE);

		const outcome = await sweepWhileOpen(setup, {
			claims: () => ({
				held: [],
				untilSpent: [older.tree, newest.tree],
				idleMayTake: existsSync(newest.tree) ? [older.tree] : [],
			}),
			// The quest's own session releases its newest between two takes,
			// after both asks named its older tree.
			betweenIdleTakes: async () => {
				if (existsSync(newest.tree)) {
					await git(setup.main, "worktree", "remove", "--force", newest.tree);
				}
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([bystander.tree]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
		expect(outcome.kept).toContainEqual({
			path: older.tree,
			why: "a tree its holders kept went during this sweep, so this one may be its quest's only one now",
		});
		expect(outcome.idleLetGoNone, "why none went, when one stayed let go").toBe(
			undefined,
		);
	});

	it("takes no older tree whose newest goes while the older is judged", async () => {
		const setup = await setUp();
		const bystander = await pushedAndLeft(setup, "nobody-s", 2 * IDLE);
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", IDLE);

		const outcome = await sweepWhileOpen(setup, {
			claims: () => ({
				held: [],
				untilSpent: [older.tree, newest.tree],
				idleMayTake: existsSync(newest.tree) ? [older.tree] : [],
			}),
			// The quest's own session releases its newest while the older's
			// status, the dearest of its judging, runs.
			exec: async (command, args) => {
				const judging = args.includes(older.tree) && args.includes("status");
				if (judging && existsSync(newest.tree)) {
					await git(setup.main, "worktree", "remove", "--force", newest.tree);
				}
				return await exec(command, args);
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([bystander.tree]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
	});

	it("pauses once after a take, however many trees it refuses before the next", async () => {
		const setup = await setUp();
		const first = await pushedAndLeft(setup, "nobody-s", 4 * IDLE);
		const dirty = await pushedAndLeft(setup, "half-done", 3 * IDLE);
		writeFileSync(join(dirty.tree, "notes.md"), "mine\n");
		await leaveAlone(setup, dirty.tree, 3 * IDLE);
		const last = await pushedAndLeft(setup, "nobody-else-s", 2 * IDLE);
		let pauses = 0;

		const outcome = await sweepWhileOpen(setup, {
			idleTakes: 4,
			betweenIdleTakes: async () => {
				pauses += 1;
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([
			first.tree,
			last.tree,
		]);
		expect(existsSync(dirty.tree), "the tree with a change").toBe(true);
		expect(pauses, "pauses between takes").toBe(1);
	});

	it("spends no take on a let-go tree it holds back once a kept tree went, pausing once", async () => {
		const setup = await setUp();
		// Judged in this order, oldest first.
		const first = await pushedAndLeft(setup, "nobody-s", 4 * IDLE);
		const older = await pushedAndLeft(setup, "cut-first", 3 * IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", 3 * IDLE);
		const last = await pushedAndLeft(setup, "nobody-else-s", 2 * IDLE);
		let pauses = 0;

		const outcome = await sweepWhileOpen(setup, {
			// Two worktree takes: the held-back tree once spent the second,
			// so the last tree's take shows it spends none now.
			idleTakes: 4,
			claims: () => ({
				held: [],
				untilSpent: [older.tree, newest.tree],
				idleMayTake: existsSync(newest.tree) ? [older.tree] : [],
			}),
			// The quest's own session releases its newest in the first pause.
			betweenIdleTakes: async () => {
				pauses += 1;
				if (existsSync(newest.tree)) {
					await git(setup.main, "worktree", "remove", "--force", newest.tree);
				}
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([
			first.tree,
			last.tree,
		]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
		expect(pauses, "pauses between takes").toBe(1);
	});

	it("takes none its holder let go when asking it again fails", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await setup.cut("cut-last", ["-b", "cut-last", "@", "main"]);
		let asked = 0;

		const outcome = await sweepWhileOpen(setup, {
			// A holder that answers once, then can't, lets nothing more go.
			claims: () => {
				asked += 1;
				if (asked > 1) throw new Error("the quests couldn't be read");
				return {
					held: [],
					untilSpent: [older.tree, newest],
					idleMayTake: [older.tree],
				};
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([newest]);
		expect(existsSync(older.tree), "the quest's one tree left").toBe(true);
		expect(outcome.idleLetGoNone, "why none went").toBe(
			"asking the holders again failed: the quests couldn't be read",
		);
	});

	it("still takes an older tree whose newest stands when a kept tree went before the idle phase", async () => {
		const setup = await setUp();
		const older = await pushedAndLeft(setup, "cut-first", IDLE);
		const newest = await pushedAndLeft(setup, "cut-last", IDLE);
		// Another quest's newest, its session ended and trunk holding it.
		const other = await setup.cut("other", ["-b", "other", "@", "main"]);

		const outcome = await sweepWhileOpen(setup, {
			claims: () => ({
				held: [],
				untilSpent: [older.tree, newest.tree, other],
				idleMayTake: existsSync(newest.tree) ? [older.tree] : [],
			}),
		});

		const taken = outcome.taken.map((one) => one.path);
		expect(taken, "what the run took").toEqual([other, older.tree]);
		expect(existsSync(newest.tree), "the quest's newest").toBe(true);
	});

	it("keeps every one its live quest claims until spent when its holder lets idle rules take none", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "claimed", IDLE);

		const outcome = await sweepWhileOpen(setup, {
			claims: { held: [], untilSpent: [tree] },
		});

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("gives the same branch and head back to a session asking for it again", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "asked-again", IDLE);
		await sweepWhileOpen(setup);

		// The work tool's cut of a branch that is here (providers/git.ts).
		await git(setup.main, "worktree", "add", "-q", tree, "asked-again");

		expect((await git(tree, "rev-parse", "HEAD")).trim()).toBe(commit);
		expect((await git(tree, "symbolic-ref", "--short", "HEAD")).trim()).toBe(
			"asked-again",
		);
	});

	it("keeps its branch while its session lives though trunk holds it, and lets it go once the session ends", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "merged", IDLE);
		await git(setup.main, "merge", "-q", "--ff-only", "merged");
		await git(setup.main, "push", "-q", "origin", "main");
		await git(setup.main, "fetch", "-q", "origin");
		const settled = new Date(Date.now() - 2 * IDLE);
		// The branch drop judges a branch settled by its reflog.
		const log = join(setup.main, ".git", "logs", "refs", "heads", "merged");
		utimesSync(log, settled, settled);
		// A tree a process works in stays held, so every sweep searches this
		// checkout for settled branches, as one on a busy machine does.
		const busy = await pushedAndLeft(setup, "busy", IDLE);
		const working = { busyAmong: async () => new Set([busy.tree]) };

		await sweepWhileOpen(setup, working);
		expect(existsSync(tree), "the tree went").toBe(false);
		await sweepWhileOpen(setup, working);
		expect(
			await branchAt(setup.main, "merged"),
			"its branch, while its session lives",
		).toBe(commit);

		await sweepWhileOpen(setup, {
			...working,
			liveSessions: async () => new Set(),
		});
		expect(
			await branchAt(setup.main, "merged"),
			"its branch, once its session ended",
		).toBeUndefined();
	});

	it("keeps one whose record names no session, which nothing could tell or keep its branch for", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "nobodys", IDLE);
		await leaveAlone(setup, tree, IDLE, []);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one holding an ignored file, and takes one holding only ignored folders and links", async () => {
		const setup = await setUp();
		const secret = await pushedAndLeft(setup, "secret", IDLE);
		writeFileSync(join(secret.tree, ".gitignore"), ".env\n");
		await git(secret.tree, "add", ".gitignore");
		await git(secret.tree, "commit", "-q", "-m", "ignore .env");
		await git(secret.tree, "push", "-q", "origin", "secret");
		writeFileSync(join(secret.tree, ".env"), "TOKEN=mine\n");
		await leaveAlone(setup, secret.tree, IDLE);
		const built = await pushedAndLeft(setup, "built", IDLE);
		writeFileSync(join(built.tree, ".gitignore"), "node_modules/\nresult\n");
		await git(built.tree, "add", ".gitignore");
		await git(built.tree, "commit", "-q", "-m", "ignore builds");
		await git(built.tree, "push", "-q", "origin", "built");
		mkdirSync(join(built.tree, "node_modules", "left-pad"), {
			recursive: true,
		});
		writeFileSync(join(built.tree, "node_modules", "left-pad", "x.js"), "");
		symlinkSync("/nix/store/made-again", join(built.tree, "result"));
		await leaveAlone(setup, built.tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.path)).toEqual([built.tree]);
		expect(existsSync(join(secret.tree, ".env")), "the ignored file").toBe(
			true,
		);
	});

	it("keeps one whose ignored folder no build makes, as a worktree's own .worktrees/", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "nested", IDLE);
		writeFileSync(join(tree, ".gitignore"), ".worktrees/\n");
		await git(tree, "add", ".gitignore");
		await git(tree, "commit", "-q", "-m", "ignore nested trees");
		await git(tree, "push", "-q", "origin", "nested");
		mkdirSync(join(tree, ".worktrees", "spike"), { recursive: true });
		writeFileSync(join(tree, ".worktrees", "spike", "notes.md"), "mine\n");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(
			existsSync(join(tree, ".worktrees", "spike", "notes.md")),
			"the worktree's own notes are kept",
		).toBe(true);
	});

	it("keeps one with a file marked skip-worktree, whose edits the status hides", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "hidden", IDLE);
		writeFileSync(join(tree, "local.conf"), "shared\n");
		await git(tree, "add", "local.conf");
		await git(tree, "commit", "-q", "-m", "add a config");
		await git(tree, "push", "-q", "origin", "hidden");
		await git(tree, "update-index", "--skip-worktree", "local.conf");
		writeFileSync(join(tree, "local.conf"), "mine\n");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("names its branch whole when a tag shares the name", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "shared-name", IDLE);
		// A tag by its ref, which asks for no signing.
		await git(tree, "update-ref", "refs/tags/shared-name", "HEAD");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => one.branch)).toEqual(["shared-name"]);
	});

	it("asks only its own remote branch when that holds its head, walking no other", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "own-first", IDLE);
		const asked: string[][] = [];

		const outcome = await sweepWhileOpen(setup, {
			exec: async (command, args) => {
				if (args.includes("for-each-ref")) asked.push([...args]);
				return await exec(command, args);
			},
		});

		expect(outcome.taken.map((one) => one.remote)).toEqual([
			"origin/own-first",
		]);
		// Judged when chosen; under its record's lock only the ref it was
		// judged on is read again, by merge-base rather than for-each-ref.
		expect(
			new Set(
				asked.filter((args) => args.includes(tree)).map((args) => args.at(-1)),
			),
			"the remote branches it asked to hold its head",
		).toEqual(new Set(["refs/remotes/*/own-first"]));
	});

	it("names trunk when its own branch was never pushed but trunk holds its head", async () => {
		const setup = await setUp();
		const tree = await setup.cut(
			"never-pushed",
			["-b", "never-pushed", "@", "main"],
			[RUNNING],
		);
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken.map((one) => [one.branch, one.remote])).toEqual([
			["never-pushed", "origin/main"],
		]);
	});

	it("keeps one only a branch of another name holds, asking no other remote branch", async () => {
		// Every remote branch asked, a tree at a time, read 17 GB from
		// one desktop's disk in 11 minutes on 3 December.
		const setup = await setUp();
		const tree = await setup.cut(
			"renamed",
			["-b", "renamed", "@", "main"],
			[RUNNING],
		);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "work on renamed");
		await git(tree, "push", "-q", "origin", "renamed:other-name");
		await leaveAlone(setup, tree, IDLE);
		const asked: string[][] = [];
		const recording: typeof exec = (
			command: string,
			args: readonly string[],
		) => {
			asked.push([...args]);
			return exec(command, args);
		};

		const outcome = await sweepWhileOpen(setup, { exec: recording });

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
		expect(
			asked.filter(
				(args) =>
					args.includes("for-each-ref") && args.at(-1) === "refs/remotes",
			),
			"no ask walks every remote branch",
		).toEqual([]);
	});

	it("keeps one whose own HEAD reflog alone holds a commit made there and reset away", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "reset", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(tree, "reset", "-q", "--hard", commit);
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("takes one whose HEAD reflog alone holds a commit its branch has again, amended to a new message", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "amended", IDLE);
		writeFileSync(join(tree, "amended.txt"), "the change\n");
		await git(tree, "add", "amended.txt");
		await git(tree, "commit", "-q", "-m", "first words");
		await git(tree, "commit", "-q", "--amend", "-m", "better words");
		await git(tree, "push", "-q", "origin", "amended");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken.map((one) => one.branch),
			"the old copy's change is on its branch",
		).toEqual(["amended"]);
	});

	it("keeps one whose HEAD reflog alone holds a commit amended to a different change", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "rewritten", IDLE);
		writeFileSync(join(tree, "rewritten.txt"), "the first change\n");
		await git(tree, "add", "rewritten.txt");
		await git(tree, "commit", "-q", "-m", "first");
		writeFileSync(join(tree, "rewritten.txt"), "another change\n");
		await git(tree, "add", "rewritten.txt");
		await git(tree, "commit", "-q", "--amend", "-m", "first");
		await git(tree, "push", "-q", "origin", "rewritten");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the first change exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose HEAD reflog alone holds a commit amended only in its whitespace", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "spaced", IDLE);
		writeFileSync(join(tree, "spaced.txt"), "a\nb\n");
		await git(tree, "add", "spaced.txt");
		await git(tree, "commit", "-q", "-m", "first");
		writeFileSync(join(tree, "spaced.txt"), "a\n  b\n");
		await git(tree, "add", "spaced.txt");
		await git(tree, "commit", "-q", "--amend", "-m", "first");
		await git(tree, "push", "-q", "origin", "spaced");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the first spacing exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose HEAD reflog alone holds an empty commit, though its branch has another", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "emptied", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "a note");
		await git(tree, "reset", "-q", "--hard", commit);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "another");
		await git(tree, "push", "-q", "origin", "emptied");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "its message exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose HEAD reflog alone holds two old copies when its branch holds only one's change", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "halfway", IDLE);
		const made = await commitsOfFiles(tree, ["kept.txt", "dropped.txt"]);
		await git(tree, "reset", "-q", "--hard", commit);
		await git(tree, "cherry-pick", "-x", made[0] ?? "");
		await git(tree, "push", "-q", "origin", "halfway");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "one change exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("takes one whose HEAD reflog alone holds two old copies, both remade on its branch", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "both", IDLE);
		const made = await commitsOfFiles(tree, ["one.txt", "two.txt"]);
		await git(tree, "reset", "-q", "--hard", commit);
		await git(tree, "cherry-pick", "-x", ...made);
		await git(tree, "push", "-q", "origin", "both");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken.map((taken) => taken.path),
			"the trees taken",
		).toEqual([tree]);
	});

	it("keeps one whose HEAD reflog alone holds more old copies than it matches, though its branch holds each", async () => {
		const setup = await setUp();
		const { tree, commit } = await pushedAndLeft(setup, "many", IDLE);
		const names = Array.from({ length: 21 }, (_, at) => `many-${at}.txt`);
		const made = await commitsOfFiles(tree, names);
		await git(tree, "reset", "-q", "--hard", commit);
		await git(tree, "cherry-pick", "-x", ...made);
		await git(tree, "push", "-q", "origin", "many");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "21 old copies are past its 20").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("matches no change while it holds the tree's record, taking an amended one all the same", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "matched", IDLE);
		writeFileSync(join(tree, "matched.txt"), "the change\n");
		await git(tree, "add", "matched.txt");
		await git(tree, "commit", "-q", "-m", "first words");
		await git(tree, "commit", "-q", "--amend", "-m", "better words");
		await git(tree, "push", "-q", "origin", "matched");
		await leaveAlone(setup, tree, IDLE);
		let locked = false;
		const underLock: string[][] = [];

		const outcome = await sweepWhileOpen(setup, {
			memory: lockedWith(setup, (held) => {
				locked = held;
			}),
			exec: (command: string, args: string[]) => {
				if (locked && command === "git") underLock.push(args);
				return exec(command, args);
			},
		});

		expect(outcome.taken.map((one) => one.branch)).toEqual(["matched"]);
		expect(underLock.length, "git calls under the lock").toBeGreaterThan(0);
		expect(
			underLock.filter(
				(args) => args.includes("merge-tree") || args.includes("diff-tree"),
			),
			"merges under the lock",
		).toEqual([]);
	});

	it.each([
		["only in its last line's trailing space", "a\nb \n", "a\nb\n"],
		["only in its last line's carriage return", "a\nb\r\n", "a\nb\n"],
		[
			"in a byte that isn't UTF-8",
			Buffer.from("caf\xE9\n", "latin1"),
			Buffer.from("caf\xE8\n", "latin1"),
		],
		[
			"past a NUL git still shows as text",
			`${"x".repeat(9000)}\0one\n`,
			`${"x".repeat(9000)}\0two\n`,
		],
		[
			"past a NUL and a hash, as git log opens a commit with",
			`${"x".repeat(9000)}\0${"a".repeat(40)}\none\n`,
			`${"x".repeat(9000)}\0${"a".repeat(40)}\ntwo\n`,
		],
		["in a binary file", Buffer.from([0, 1, 2]), Buffer.from([0, 1, 3])],
	])(
		"keeps one whose old copy added a file its amend wrote otherwise, %s",
		async (_, first, then) => {
			const setup = await setUp();
			const tree = await amendedTo(setup, "nearly", first, then);

			const outcome = await sweepWhileOpen(setup);

			expect(outcome.taken, "the first copy's bytes exist only there").toEqual(
				[],
			);
			expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
		},
	);

	it("keeps one whose old copy made its change elsewhere in the file", async () => {
		const setup = await setUp();
		const lines = " a\n b\n c\n d\n e\n f\n";
		const { tree } = await pushedAndLeft(setup, "placed", IDLE);
		const file = join(tree, "placed.txt");
		writeFileSync(file, lines);
		await git(tree, "add", "placed.txt");
		await git(tree, "commit", "-q", "-m", "before");
		writeFileSync(file, " a\n b\n c\n X\n d\n e\n f\n");
		await git(tree, "commit", "-q", "-am", "first");
		writeFileSync(file, " a\n b\n c\n d\n e\n X\n f\n");
		await git(tree, "commit", "-q", "--amend", "-am", "first");
		await git(tree, "push", "-q", "origin", "placed");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the first place exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose old copy made its edit at another place among lines alike", async () => {
		const setup = await setUp();
		const lines = Array.from({ length: 20 }, () => "a");
		const at = (place: number) =>
			`${[...lines.slice(0, place), "X", ...lines.slice(place)].join("\n")}\n`;
		const { tree } = await pushedAndLeft(setup, "alike", IDLE);
		const file = join(tree, "alike.txt");
		writeFileSync(file, `${lines.join("\n")}\n`);
		await git(tree, "add", "alike.txt");
		await git(tree, "commit", "-q", "-m", "before");
		writeFileSync(file, at(5));
		await git(tree, "commit", "-q", "-am", "first");
		writeFileSync(file, at(12));
		await git(tree, "commit", "-q", "--amend", "-am", "first");
		await git(tree, "push", "-q", "origin", "alike");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the first place exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose branch made its old copy's change again, then undid it", async () => {
		const setup = await setUp();
		const tree = await amendedTo(
			setup,
			"undone",
			"the change\n",
			"the change\n",
		);
		await git(tree, "revert", "--no-edit", "HEAD");
		await git(tree, "push", "-q", "origin", "undone");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the change is on no tip but the old copy").toEqual(
			[],
		);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it.each([
		[
			"for every file in the repository's info/attributes",
			"info",
			"* merge=union",
		],
		[
			"for the file by name in info/attributes",
			"info",
			"union.txt merge=union",
		],
		[
			"anchored at the top in info/attributes",
			"info",
			"/union.txt merge=union",
		],
		["in a .gitattributes in its branch", "tree", "* merge=union"],
		["as the configuration's default", "config", "merge.default=union"],
	])(
		"keeps one whose old copy a merge driver named %s would fold into its tip",
		async (_, where, named) => {
			const setup = await setUp();
			const branch = `driven-${where}`;
			const { tree } = await pushedAndLeft(setup, branch, IDLE);
			const file = join(tree, "union.txt");
			if (where === "tree") {
				writeFileSync(join(tree, ".gitattributes"), `${named}\n`);
			} else if (where === "info") {
				const common = resolve(
					tree,
					(await git(tree, "rev-parse", "--git-common-dir")).trim(),
				);
				mkdirSync(join(common, "info"), { recursive: true });
				writeFileSync(join(common, "info", "attributes"), `${named}\n`);
			} else {
				const [key = "", value = ""] = named.split("=");
				await git(tree, "config", key, value);
			}
			writeFileSync(file, "a\nb\nc\n");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "before");
			writeFileSync(file, "a\nc\n");
			await git(tree, "commit", "-q", "-am", "first");
			writeFileSync(file, "a\nB\nc\n");
			await git(tree, "commit", "-q", "--amend", "-am", "first");
			await git(tree, "push", "-q", "origin", branch);
			await leaveAlone(setup, tree, IDLE);

			const outcome = await sweepWhileOpen(setup);

			expect(outcome.taken, "the line's removal exists only there").toEqual([]);
			expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
		},
	);

	it("keeps one whose old copy a merge driver would fold in while GIT_CONFIG hides the configuration", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "hidden", IDLE);
		await git(tree, "config", "merge.default", "union");
		const file = join(tree, "hidden.txt");
		writeFileSync(file, "a\nb\nc\n");
		await git(tree, "add", "hidden.txt");
		await git(tree, "commit", "-q", "-m", "before");
		writeFileSync(file, "a\nc\n");
		await git(tree, "commit", "-q", "-am", "first");
		writeFileSync(file, "a\nB\nc\n");
		await git(tree, "commit", "-q", "--amend", "-am", "first");
		await git(tree, "push", "-q", "origin", "hidden");
		await leaveAlone(setup, tree, IDLE);
		vi.stubEnv("GIT_CONFIG", "/dev/null");

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the line's removal exists only there").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it.runIf(takesNamesNotUtf8())(
		"keeps one whose old copy changed a file whose name isn't UTF-8",
		async () => {
			const setup = await setUp();
			const { tree } = await pushedAndLeft(setup, "latin", IDLE);
			const name = Buffer.from("caf\xE9.txt", "latin1");
			const common = resolve(
				tree,
				(await git(tree, "rev-parse", "--git-common-dir")).trim(),
			);
			mkdirSync(join(common, "info"), { recursive: true });
			writeFileSync(
				join(common, "info", "attributes"),
				Buffer.concat([name, Buffer.from(" merge=union\n")]),
			);
			const file = Buffer.concat([Buffer.from(`${tree}/`), name]);
			writeFileSync(file, "a\nb\nc\n");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "before");
			writeFileSync(file, "a\nc\n");
			await git(tree, "commit", "-q", "-am", "first");
			writeFileSync(file, "a\nB\nc\n");
			await git(tree, "commit", "-q", "--amend", "-am", "first");
			await git(tree, "push", "-q", "origin", "latin");
			await leaveAlone(setup, tree, IDLE);

			const outcome = await sweepWhileOpen(setup);

			expect(outcome.taken, "the line's removal exists only there").toEqual([]);
			expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
		},
	);

	it("keeps one whose branch moved its old copy's file, making the change there", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "renamed", IDLE);
		const lines = Array.from({ length: 10 }, (_, at) => `line ${at}`);
		writeFileSync(join(tree, "before.txt"), `${lines.join("\n")}\n`);
		await git(tree, "add", "before.txt");
		await git(tree, "commit", "-q", "-m", "before");
		const changed = `${lines.map((line, at) => (at === 4 ? "line four" : line)).join("\n")}\n`;
		writeFileSync(join(tree, "before.txt"), changed);
		await git(tree, "commit", "-q", "-am", "first");
		await git(tree, "mv", "before.txt", "after.txt");
		await git(tree, "commit", "-q", "--amend", "-m", "first, moved");
		await git(tree, "push", "-q", "origin", "renamed");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken,
			"the change to the first file exists only there",
		).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose old copy differs only in line endings, though its configuration renormalizes", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "endings", IDLE);
		const file = join(tree, "endings.txt");
		writeFileSync(file, "a\nb\nc\n");
		await git(tree, "add", "endings.txt");
		await git(tree, "commit", "-q", "-m", "before");
		writeFileSync(file, "a\r\nB\r\nc\r\n");
		await git(tree, "commit", "-q", "-am", "first");
		writeFileSync(file, "a\nB\nc\n");
		await git(tree, "commit", "-q", "--amend", "-am", "first");
		await git(tree, "push", "-q", "origin", "endings");
		// Set only now, so each copy was written with the endings it has.
		await git(tree, "config", "core.autocrlf", "true");
		await git(tree, "config", "merge.renormalize", "true");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken, "the first copy's endings exist only there").toEqual(
			[],
		);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("takes one whose old copy its branch makes again on a base that moved, in other lines and blobs", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "moved", IDLE);
		const file = join(tree, "moved.txt");
		const lines = Array.from({ length: 10 }, (_, at) => `line ${at}`);
		writeFileSync(file, `${lines.join("\n")}\n`);
		await git(tree, "add", "moved.txt");
		await git(tree, "commit", "-q", "-m", "before");
		const base = (await git(tree, "rev-parse", "HEAD")).trim();
		lines[7] = "line 7, changed";
		writeFileSync(file, `${lines.join("\n")}\n`);
		await git(tree, "commit", "-q", "-am", "change");
		const old = (await git(tree, "rev-parse", "HEAD")).trim();
		await git(tree, "reset", "-q", "--hard", base);
		writeFileSync(
			file,
			`a prelude\n${lines.map((line, at) => (at === 7 ? "line 7" : line)).join("\n")}\n`,
		);
		await git(tree, "commit", "-q", "-am", "a prelude");
		await git(tree, "cherry-pick", "-x", old);
		await git(tree, "push", "-q", "origin", "moved");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken.map((one) => one.branch),
			"its change, a line further down",
		).toEqual(["moved"]);
	});

	it("keeps one whose reflog gained an old copy it hadn't matched before it held the tree's record", async () => {
		const setup = await setUp();
		const tree = await amendedTo(
			setup,
			"meanwhile",
			"the change\n",
			"the change\n",
		);
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		let locked = false;
		let moved = false;

		const outcome = await sweepWhileOpen(setup, {
			memory: lockedWith(setup, (held) => {
				locked = held;
			}),
			exec: async (command: string, args: string[]) => {
				if (locked && !moved) {
					moved = true;
					await git(tree, "commit", "-q", "--amend", "-m", "meanwhile");
					await git(tree, "reset", "-q", "--hard", head);
				}
				return exec(command, args);
			},
		});

		expect(moved, "the reflog moved under the lock").toBe(true);
		expect(outcome.taken, "its newest old copy was never matched").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one its session switched branch in between the choosing and the take, leaving no note", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "came-back", IDLE);
		let asked = 0;

		const outcome = await sweepWhileOpen(setup, {
			// The choosing asks first; the re-check under the record's lock
			// asks again, as the session switches to a branch at the same
			// head, its git dated back past the choosing's date so only the
			// branch tells.
			busyAmong: async () => {
				asked += 1;
				if (asked === 2) {
					await git(tree, "switch", "-q", "-c", "elsewhere");
					await untouchedFor(tree, IDLE + HOUR);
				}
				return new Set();
			},
		});

		expect(asked, "times the processes were asked").toBe(2);
		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
		expect(
			outcome.kept.find((one) => one.path === tree)?.why,
			"a worktree its session switched branch in was blamed on the reading",
		).toBe("a session took it up again");
		const notes = join(dirname(setup.lockPath), "kept-branches");
		expect(
			existsSync(notes) ? readdirSync(notes) : [],
			"notes left for a tree that stayed",
		).toEqual([]);
	});

	it("keeps one whose reading under its lock can't say, and says so", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "blind", IDLE);
		let asked = 0;

		const outcome = await sweepWhileOpen(setup, {
			// The choosing reads every process; the take's own reading, as
			// when lsof is cut at its limit, can't say.
			busyAmong: async () => {
				asked += 1;
				return asked === 1 ? new Set() : undefined;
			},
		});

		expect(outcome.taken, "a worktree was taken on a blind reading").toEqual(
			[],
		);
		expect(existsSync(tree), "a worktree went on a blind reading").toBe(true);
		expect(
			outcome.kept.find((kept) => kept.path === tree)?.why,
			"a reading that couldn't say was logged as a session taking it up",
		).toBe("the machine can't say which processes hold it");
	});

	it("takes worktrees first with half the share, so a backlog of snapshots never starves them", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "first", IDLE + HOUR);
		await pushedAndLeft(setup, "second", IDLE);
		// An older snapshot, which the snapshots' own turn would take first.
		const snapshot = join(setup.state, "older-snapshot");
		await pinnedWhereNoRefHolds(setup.main, setup.memory, snapshot, [RUNNING]);
		await leaveAlone(setup, snapshot, 2 * IDLE);

		const outcome = await sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machine,
			liveSessions: async () => new Set([OPEN_SESSION]),
			busyAmong: async () => new Set(),
			idleTakes: 2,
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([tree, snapshot]);
		expect(outcome.idleWorktreesLeft, "worktrees left past their half").toBe(1);
	});

	it("takes no idle tree once the run's moment has passed, though its floor would", async () => {
		// The idle rules' floor of takes holds against their own bound, never
		// against the moment a runner's unit stops it at.
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "late", IDLE + HOUR);
		const snapshot = join(setup.state, "late-snapshot");
		await pinnedWhereNoRefHolds(setup.main, setup.memory, snapshot, [RUNNING]);
		await leaveAlone(setup, snapshot, 2 * IDLE);

		const outcome = await sweepEndedTrees({
			exec,
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machine,
			liveSessions: async () => new Set([OPEN_SESSION]),
			busyAmong: async () => new Set(),
			idleTakes: 2,
			awake: () => 1,
			stopsJudgingAt: 0,
		});

		expect(outcome.taken, "idle trees taken past the moment").toEqual([]);
		expect(existsSync(tree), "the idle worktree").toBe(true);
		expect(existsSync(snapshot), "the idle snapshot").toBe(true);
		expect(outcome.idlePast, "the idle phase stood down").toBe(true);
	});

	it("stops the idle phase when a pause carries the run past its moment, below its floor", async () => {
		// The pause after the first take passes the moment: the second tree
		// is never judged, and the snapshots' census is never made.
		const setup = await setUp();
		const { tree: first } = await pushedAndLeft(setup, "before", IDLE + HOUR);
		const { tree: second } = await pushedAndLeft(setup, "after", IDLE);
		const snapshot = join(setup.state, "after-snapshot");
		await pinnedWhereNoRefHolds(setup.main, setup.memory, snapshot, [RUNNING]);
		await leaveAlone(setup, snapshot, 2 * IDLE);
		let clock = 0;
		let snapshotCensuses = 0;
		let secondJudged = 0;

		const outcome = await sweepEndedTrees({
			exec: (command: string, args: string[]) => {
				if (args.includes(second) && args.includes("status")) secondJudged += 1;
				return exec(command, args);
			},
			memory: setup.memory,
			claims: [],
			lockPath: setup.lockPath,
			facts: machine,
			liveSessions: async () => new Set([OPEN_SESSION]),
			busyAmong: async (paths: readonly string[]) => {
				if (paths.some((path) => path.endsWith("after-snapshot"))) {
					snapshotCensuses += 1;
				}
				return new Set();
			},
			idleTakes: 4,
			betweenIdleTakes: async () => {
				clock = 10;
			},
			awake: () => clock,
			stopsJudgingAt: 5,
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([first]);
		expect(existsSync(second), "the worktree past the moment").toBe(true);
		expect(existsSync(snapshot), "the snapshot past the moment").toBe(true);
		expect(outcome.idlePast, "the idle phase stood down").toBe(true);
		expect(snapshotCensuses, "censuses naming the snapshot").toBe(0);
		expect(secondJudged, "times the worktree past the moment was judged").toBe(
			0,
		);
	});

	it("keeps one used within the day", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "used-lately", IDLE - HOUR);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one with a file nobody committed, or a change", async () => {
		const setup = await setUp();
		const untracked = await pushedAndLeft(setup, "untracked", IDLE);
		writeFileSync(join(untracked.tree, "notes"), "mine\n");
		await leaveAlone(setup, untracked.tree, IDLE);
		const changed = await pushedAndLeft(setup, "changed", IDLE);
		writeFileSync(join(changed.tree, ".gitignore"), "changed\n");
		await leaveAlone(setup, changed.tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(
			existsSync(untracked.tree),
			`the tree with an untracked file is kept: ${untracked.tree}`,
		).toBe(true);
		expect(
			existsSync(changed.tree),
			`the tree with a change is kept: ${changed.tree}`,
		).toBe(true);
	});

	it("keeps one whose branch has a stash", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "stashed", IDLE);
		writeFileSync(join(tree, ".gitignore"), "stashed\n");
		await git(tree, "stash", "push", "-q");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one whose last commit is on no remote while its checkout has an origin a carry would clone from", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "ahead", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken,
			"a carry reads only trees, so the commit made there would stay behind",
		).toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("takes one whose last commit is on no remote from a checkout with no origin, its branch keeping that commit", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "ahead", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		const commit = (await git(tree, "rev-parse", "HEAD")).trim();
		// A remote by another name, as a checkout another machine of Joel's
		// serves has: a carry refuses a tree with no origin to clone from.
		await git(setup.main, "remote", "rename", "origin", "elsewhere");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup);

		expect(
			outcome.taken.map((one) => [one.branch, one.unpushed, one.remote]),
			"taken as unpushed, no remote named",
		).toEqual([["ahead", true, undefined]]);
		expect(existsSync(tree), `the tree is gone: ${tree}`).toBe(false);
		expect(
			(await git(setup.main, "rev-parse", "refs/heads/ahead")).trim(),
			"its branch in the checkout still holds the commit made there",
		).toBe(commit);
	});

	it("searches no remote branch for its head while it holds the tree's record, whose lock a session takes over past 30 s", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "walked", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(setup.main, "remote", "rename", "origin", "elsewhere");
		await leaveAlone(setup, tree, IDLE);
		let locked = false;
		const underLock: string[][] = [];

		const outcome = await sweepWhileOpen(setup, {
			memory: lockedWith(setup, (held) => {
				locked = held;
			}),
			exec: (command: string, args: string[]) => {
				if (locked) underLock.push([...args]);
				return exec(command, args);
			},
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(
			underLock.length,
			"git was asked nothing under the lock",
		).toBeGreaterThan(0);
		expect(
			underLock.filter((args) => args.includes("for-each-ref")),
			"git searched the remote branches for its head under the lock",
		).toEqual([]);
	});

	it("keeps one whose judged remote branch is gone by the time it holds the record", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "pruned", IDLE);
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup, {
			memory: lockedWith(setup, async (held) => {
				if (held) {
					await git(
						setup.main,
						"update-ref",
						"-d",
						"refs/remotes/origin/pruned",
					);
				}
			}),
		});

		expect(outcome.taken, "no remote holds its head any more").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps an unpushed one whose checkout gained an origin by the time it holds the record", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "gained", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		const url = (await git(setup.main, "remote", "get-url", "origin")).trim();
		await git(setup.main, "remote", "rename", "origin", "elsewhere");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup, {
			memory: lockedWith(setup, async (held) => {
				if (held) await git(setup.main, "remote", "add", "origin", url);
			}),
		});

		expect(outcome.taken, "a carry would now clone from it").toEqual([]);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps an unpushed one when git can't list its checkout's remotes", async () => {
		const setup = await setUp();
		const { tree } = await pushedAndLeft(setup, "unlisted", IDLE);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(setup.main, "remote", "rename", "origin", "elsewhere");
		await leaveAlone(setup, tree, IDLE);

		const outcome = await sweepWhileOpen(setup, {
			// A spawn that fails settles as exit 1, as an unset key does.
			exec: (command: string, args: string[]) =>
				args.at(-1) === "remote" || args.includes("remote.origin.url")
					? Promise.resolve({ code: 1, stdout: "", stderr: "spawn EAGAIN" })
					: exec(command, args),
		});

		expect(outcome.taken, "an unread list is no proof of no origin").toEqual(
			[],
		);
		expect(existsSync(tree), `the tree is kept: ${tree}`).toBe(true);
	});

	it("keeps one a process works in, or one something claims", async () => {
		const setup = await setUp();
		const busy = await pushedAndLeft(setup, "busy", IDLE);
		const claimed = await pushedAndLeft(setup, "claimed", IDLE);

		const outcome = await sweepWhileOpen(setup, {
			busyAmong: async () => new Set([busy.tree]),
			claims: [claimed.tree],
		});

		expect(outcome.taken).toEqual([]);
		expect(existsSync(busy.tree), `the busy tree is kept: ${busy.tree}`).toBe(
			true,
		);
		expect(
			existsSync(claimed.tree),
			`the claimed tree is kept: ${claimed.tree}`,
		).toBe(true);
	});
});
