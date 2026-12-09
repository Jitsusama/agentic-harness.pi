/**
 * Sweeping ended sessions' trees out of a real repository.
 *
 * The sweep acts, so a fake git answering whatever it was told would
 * prove only that the sweep believes it. These cut real worktrees,
 * write the broker's records for them, and say which sessions still
 * run through stand-in process facts, which ../support/sweep-live.ts
 * sets up.
 */

import {
	chmodSync,
	existsSync,
	lstatSync,
	lutimesSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import type { ProcessFacts } from "../../../../lib/core/process/index.ts";
import type {
	HeldTree,
	TreeProvider,
} from "../../../../lib/core/work/broker.ts";
import { DEV_SHELL_IDLE_MS } from "../../../../lib/core/work/dev-shell-roots.ts";
import {
	type createTreeMemory,
	RecordsUnreadable,
} from "../../../../lib/core/work/memory.ts";
import {
	PUSHED_SETTLE_MS,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	CLONE_GONE,
	goneGitDir,
} from "../../../../lib/core/work/sweep-orphan.ts";
import { keptForGit } from "../../../../lib/core/work/sweep-refused.ts";
import {
	ENDED_AT_HELD_COMMIT,
	ENDED_AT_PIN,
	ENDED_ON_BRANCH,
	endedByProvider,
	stoppedRemoval,
} from "../../../../lib/core/work/sweep-why.ts";
import { treeIdentity } from "../../../../lib/core/work/tree.ts";
import { guardedExec } from "../../../../lib/internal/sandbox/tree-git.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	ENDED,
	elsewhere,
	exec,
	landed,
	machine,
	machineWithUs,
	NO_SUCH_PID,
	pinnedWhereNoRefHolds,
	REST_MS,
	RUNNING,
	SWEEP_TAKES_MS,
	settle,
	settleFolder,
	setUp,
	US_STARTED,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The runner that paces its removals, the only one taking unpushed trees. */
const paced = { betweenIdleTakes: async () => {} };

describe("sweeping the trees whose sessions have ended", () => {
	it("takes an ended session's merged tree, and its branch trunk has", async () => {
		const { main, memory, cut, sweep } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);
		// A build the tree made, which git ignores and the removal takes.
		mkdirSync(join(tree, "target"));
		writeFileSync(join(tree, "target", "out"), "built");

		const outcome = await sweep();

		expect(outcome.taken).toEqual([
			{ path: tree, branch: "done", branchGone: true, why: ENDED_ON_BRANCH },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
		expect(await git(main, "branch", "--list", "done")).toBe("");
		// No snapshot is live, so the idle phase has nothing to judge, and
		// it is still timed.
		expect(
			outcome.idleMs,
			"a run that found nothing idle said how long it looked",
		).toBeGreaterThanOrEqual(0);
	});

	it("takes a detached tree whose commit a ref holds", async () => {
		const { cut, sweep } = await setUp();
		const tree = await cut("snapshot", ["--detach", "@", "main"]);

		expect((await sweep()).taken).toEqual([
			{ path: tree, why: ENDED_AT_HELD_COMMIT },
		]);
	});

	it("says a ref holds the commit of a snapshot still at its pin, as most are, and names no pin", async () => {
		// The broker's own snapshot, pinned at a commit trunk holds: at its
		// pin and at a held commit both, which the held one answers for.
		const { main, state, memory, sweep } = await setUp();
		const tree = join(state, "pinned-held");
		const commit = (await git(main, "rev-parse", "main")).trim();
		await git(main, "worktree", "add", "-q", "--detach", tree, commit);
		memory.remember({
			identity: treeIdentity({
				intent: "snapshot",
				repo: { key: "local:repo" },
				purpose: "review",
				commit,
			}),
			path: tree,
			providerId: "git-worktree",
			owners: [ENDED],
		});

		expect((await sweep()).taken).toEqual([
			{ path: tree, why: ENDED_AT_HELD_COMMIT },
		]);
	});

	it("takes a clean snapshot at its pin, though no ref holds the commit", async () => {
		const { main, state, memory, sweep } = await setUp();
		const tree = join(state, "pinned");
		const pin = await pinnedWhereNoRefHolds(main, memory, tree);
		// A build the snapshot made, which git ignores and the removal takes.
		mkdirSync(join(tree, "target"));
		writeFileSync(join(tree, "target", "out"), "built");

		const outcome = await sweep();

		expect(outcome.taken).toEqual([
			{ path: tree, commit: pin, why: ENDED_AT_PIN },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("keeps a snapshot with a new file in it, or moved off its pin", async () => {
		const { main, state, memory, sweep } = await setUp();
		const noted = join(state, "noted");
		await pinnedWhereNoRefHolds(main, memory, noted);
		writeFileSync(join(noted, "notes.txt"), "written here\n");
		const moved = join(state, "moved");
		await pinnedWhereNoRefHolds(main, memory, moved);
		await git(moved, "commit", "-q", "--allow-empty", "-m", "only here");
		// A commit made there and left by checking the pin out again: only
		// that tree's own reflog holds it.
		const left = join(state, "left");
		const pin = await pinnedWhereNoRefHolds(main, memory, left);
		await git(left, "commit", "-q", "--allow-empty", "-m", "tried here");
		await git(left, "checkout", "-q", pin);

		const outcome = await sweep();

		expect(outcome.taken).toEqual([]);
		const why = new Map(outcome.kept.map((one) => [one.path, one.why]));
		expect([...why.keys()].sort()).toEqual([left, moved, noted].sort());
		expect(why.get(noted)).toMatch(/uncommitted changes/);
		expect(why.get(moved)).toMatch(/no branch or tag holds the commit/);
		expect(why.get(left)).toMatch(/no branch or tag holds the commit/);
		expect(existsSync(left), `${left}, with a commit it left, is kept`).toBe(
			true,
		);
		expect(existsSync(noted), `${noted}, with a file of its own, is kept`).toBe(
			true,
		);
		expect(
			existsSync(moved),
			`${moved}, with a commit of its own, is kept`,
		).toBe(true);
	});

	it("keeps a snapshot at its pin that a running session shares", async () => {
		const { main, state, memory, sweep } = await setUp();
		const tree = join(state, "shared");
		await pinnedWhereNoRefHolds(main, memory, tree, [ENDED, RUNNING]);

		expect((await sweep()).taken).toEqual([]);
		expect(
			existsSync(tree),
			`${tree}, which a running session shares, is kept`,
		).toBe(true);
	});

	it("never takes a tree a running session holds, or one claimed", async () => {
		const { cut, sweep } = await setUp();
		const live = await cut(
			"live",
			["-b", "live", "@", "main"],
			[ENDED, RUNNING],
		);
		const claimed = await cut("claimed", ["-b", "claimed", "@", "main"]);

		const outcome = await sweep([claimed]);

		expect(outcome.taken).toEqual([]);
		expect(
			existsSync(live),
			`${live}, which a running session holds, is kept`,
		).toBe(true);
		expect(existsSync(claimed), `${claimed}, which is claimed, is kept`).toBe(
			true,
		);
		expect(outcome.kept.map((one) => one.path)).toEqual([claimed]);
	});

	it("never takes a tree whose record names nobody", async () => {
		const { cut, sweep } = await setUp();
		const unsaid = await cut("unsaid", ["-b", "unsaid", "@", "main"], []);

		expect((await sweep()).taken).toEqual([]);
		expect(
			existsSync(unsaid),
			`${unsaid}, whose record names nobody, is kept`,
		).toBe(true);
	});

	it("takes a squash-landed tree once its HEAD sat a day, naming its remote", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await landed(cut, "landed");
		await settle(tree);

		const outcome = await sweep();

		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "landed",
				remote: "origin/landed",
				why: ENDED_ON_BRANCH,
			},
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(await git(main, "branch", "--list", "landed")).toContain("landed");
	});

	it("names no remote for a tree its own branch's remote doesn't hold, asking no other", async () => {
		const { cut, sweep } = await setUp();
		const tree = await cut("named", ["-b", "named", "@", "main"]);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "work on named");
		await git(tree, "push", "-q", "origin", "named:elsewhere");
		await settle(tree);

		const outcome = await sweep();

		expect(outcome.taken).toEqual([
			{ path: tree, branch: "named", why: ENDED_ON_BRANCH },
		]);
	});

	it("keeps a pushed tree whose HEAD moved within the day", async () => {
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "fresh");

		const outcome = await sweep();

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "nothing holds it, but fresh is not contained in trunk, so it is either a squash merge or the only copy of that work",
			},
		]);
	});

	it("takes trees at merged pull requests' heads at once, though their branches left the remote", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await landed(cut, "squashed");
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		const other = await landed(cut, "squashed-too");
		const otherHead = (await git(other, "rev-parse", "HEAD")).trim();
		// As a forge does once it squash-merges a pull request.
		for (const branch of ["squashed", "squashed-too"]) {
			await git(main, "push", "-q", "origin", "--delete", branch);
		}
		await git(main, "fetch", "-q", "--prune", "origin");
		const asked: string[][] = [];
		let pauses = 0;

		const outcome = await sweep([], undefined, {
			mergedHeads: async (checkout, base) => {
				asked.push([checkout, base]);
				return new Map([
					[head, 42],
					[otherHead, 43],
				]);
			},
			betweenIdleTakes: async () => {
				pauses++;
			},
		});

		expect(
			[...outcome.taken].sort((a, b) => a.path.localeCompare(b.path)),
		).toEqual(
			[
				{ path: tree, branch: "squashed", landed: 42, why: ENDED_ON_BRANCH },
				{
					path: other,
					branch: "squashed-too",
					landed: 43,
					why: ENDED_ON_BRANCH,
				},
			].sort((a, b) => a.path.localeCompare(b.path)),
		);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(asked, "one listing for the repository, of its trunk").toEqual([
			[main, "main"],
		]);
		expect(pauses, "the runner's pause between the two takes").toBe(1);
		// Kept, to cut the tree again at what was merged.
		expect(await git(main, "rev-parse", "squashed")).toContain(head);
	});

	it("keeps a tree at a merged head that moves just before it would go", async () => {
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "moving");
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		let moved = false;

		const outcome = await sweep([], undefined, {
			mergedHeads: async () => new Map([[head, 9]]),
			// Asked under the tree's record lock just before the move, as a
			// session committing there then would be.
			busyAmong: async (paths) => {
				if (!moved && paths.includes(tree)) {
					moved = true;
					await git(tree, "commit", "-q", "--allow-empty", "-m", "after");
				}
				return new Set();
			},
		});

		expect(moved, "asked who works there just before the move").toBe(true);
		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "it left the merged pull request's head since it was judged",
			},
		]);
		expect(existsSync(tree), `${tree} stands`).toBe(true);
	});

	it("keeps a tree at a merged head a session files a twin for just before it would go", async () => {
		const { cut, memory, sweep } = await setUp();
		const tree = await landed(cut, "twinned");
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		let filed = false;

		const outcome = await sweep([], undefined, {
			mergedHeads: async () => new Map([[head, 9]]),
			// Who works there is asked under the record's lock, after the
			// records were judged and before the move, as a session filing
			// the tree under a key of its own then would come.
			busyAmong: async (paths) => {
				const found = memory.recall().find((one) => one.path === tree);
				if (!filed && found !== undefined && paths.includes(tree)) {
					filed = true;
					memory.remember({
						...found,
						identity: { ...found.identity, key: `${found.identity.key}-twin` },
					});
				}
				return new Set();
			},
		});

		expect(filed, "the twin was filed just before the move").toBe(true);
		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept, "what it kept, and why").toEqual([
			{ path: tree, why: "a session took it up again" },
		]);
		expect(existsSync(tree), `${tree} stands`).toBe(true);
		expect(
			memory.recall().filter((one) => one.path === tree),
			"its records, the twin's among them",
		).toHaveLength(2);
	});

	it("says why a repository's merged pull requests couldn't be listed", async () => {
		const { main, cut, sweep } = await setUp();
		await landed(cut, "unlisted");

		const outcome = await sweep([], undefined, {
			mergedHeads: async () =>
				"gh couldn't list its merged pull requests (exit 4)",
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.unlisted).toEqual([
			{
				checkout: main,
				why: "gh couldn't list its merged pull requests (exit 4)",
			},
		]);
	});

	it("keeps a tree with a commit past a merged pull request's head, or dirty", async () => {
		const { cut, sweep } = await setUp();
		const ahead = await landed(cut, "ahead-of-merge");
		const merged = (await git(ahead, "rev-parse", "HEAD")).trim();
		await git(ahead, "commit", "-q", "--allow-empty", "-m", "after review");
		const dirty = await landed(cut, "dirty-at-merge");
		const at = (await git(dirty, "rev-parse", "HEAD")).trim();
		writeFileSync(join(dirty, "notes.txt"), "unsaved\n");

		const outcome = await sweep([], undefined, {
			mergedHeads: async () =>
				new Map([
					[merged, 7],
					[at, 8],
				]),
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.map((one) => one.path).sort()).toEqual(
			[ahead, dirty].sort(),
		);
	});

	it("takes a tree with a commit on no remote once it sat a day, keeping its branch at that commit", async () => {
		// The tree isn't the copy of its work: its branch is, in the checkout,
		// and no removal deletes a branch trunk doesn't hold.
		const { main, cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		const head = (await git(tree, "rev-parse", "HEAD")).trim();
		await settle(tree);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken).toEqual([
			{ path: tree, branch: "unpushed", unpushed: true, why: ENDED_ON_BRANCH },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(
			(await git(main, "rev-parse", "unpushed")).trim(),
			"the branch, still at the commit no remote holds",
		).toBe(head);
	});

	it("leaves a settled tree on a branch no remote holds to the runner that paces its removals", async () => {
		// A host's sweep runs on its own thread, and the first run meets a
		// backlog of hundreds, which it would take back to back.
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-host");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await settle(tree);

		const outcome = await sweep();

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "nothing holds it, but unpushed-host is not contained in trunk, so it is either a squash merge or the only copy of that work",
			},
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a settled tree on a branch no remote holds that a process stands in as it would go", async () => {
		// Its branch is read outside its record's lock, so who stands in it
		// is asked under the lock, just before the move.
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-busy");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await settle(tree);

		const outcome = await sweep([], undefined, {
			...paced,
			busyAmong: async (paths) => new Set(paths),
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{ path: tree, why: "a session took it up again" },
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a tree with a commit on no remote within the day, or one a quest claims", async () => {
		const { cut, sweep } = await setUp();
		const fresh = await landed(cut, "unpushed-fresh");
		await git(fresh, "commit", "-q", "--allow-empty", "-m", "only here");
		const claimed = await landed(cut, "unpushed-claimed");
		await git(claimed, "commit", "-q", "--allow-empty", "-m", "only here");
		await settle(claimed);

		const outcome = await sweep({ held: [], untilSpent: [claimed] });

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual(
			expect.arrayContaining([
				{
					path: fresh,
					why: "nothing holds it, but unpushed-fresh is not contained in trunk, so it is either a squash merge or the only copy of that work",
				},
				{
					path: claimed,
					why: "its quest claims it, and no remote holds its branch",
				},
			]),
		);
		expect(existsSync(fresh), `${fresh} is kept`).toBe(true);
		expect(existsSync(claimed), `${claimed} is kept`).toBe(true);
	});

	it("keeps a settled tree on a branch no remote holds whose ignored file its branch can't keep", async () => {
		// A git-ignored secret or note is in no commit, so it would go with
		// the tree; only what is made again, as build output, may.
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-ignored");
		writeFileSync(join(tree, ".gitignore"), ".env\n");
		await git(tree, "add", ".gitignore");
		await git(tree, "commit", "-q", "-m", "ignore .env");
		writeFileSync(join(tree, ".env"), "only here\n");
		await settle(tree);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "no remote holds its branch, and git can't show its branch holds all it has",
			},
		]);
		expect(existsSync(join(tree, ".env")), "the ignored file").toBe(true);
	});

	it("keeps a settled tree with a commit on no remote whose own reflog alone holds a commit it stood at", async () => {
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-reset");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "reset away");
		await git(tree, "reset", "-q", "--hard", "HEAD~1");
		await settle(tree);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: "no remote holds its branch, and git can't show its branch holds all it has",
			},
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("takes a settled tree with a commit on no remote whose reflog alone holds an old copy its branch makes again", async () => {
		// Its branch makes the same change, so the old copy loses only its
		// message; nobody is left to add to the reflog once its session ended.
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-amended");
		writeFileSync(join(tree, "amended.txt"), "the change\n");
		await git(tree, "add", "amended.txt");
		await git(tree, "commit", "-q", "-m", "first words");
		await git(tree, "commit", "-q", "--amend", "-m", "better words");
		await settle(tree);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken, "the old copy's change is on its branch").toEqual([
			{
				path: tree,
				branch: "unpushed-amended",
				unpushed: true,
				why: ENDED_ON_BRANCH,
			},
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("takes no ended tree past the moment it stops judging, pausing between unpushed takes", async () => {
		// The first run to take settled unpushed trees met 176 of them, and a
		// run its unit stops logs nothing and stamps nothing.
		const { cut, sweep } = await setUp();
		const trees: string[] = [];
		for (const branch of ["unpushed-one", "unpushed-two", "unpushed-three"]) {
			const tree = await landed(cut, branch);
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
			await settle(tree);
			trees.push(tree);
		}
		let clock = 0;

		const outcome = await sweep([], undefined, {
			awake: () => clock,
			stopsJudgingAt: 60_000,
			betweenIdleTakes: async () => {
				clock += 60_000;
			},
		});

		expect(
			outcome.taken,
			"one taken, then a pause past the moment",
		).toHaveLength(1);
		expect(outcome.endedLeft, "how many it left").toBe(2);
		expect(
			trees.filter((tree) => existsSync(tree)),
			"the trees past the moment",
		).toHaveLength(2);
	});

	it("takes no more ended trees once an act is armed, and says for what", async () => {
		// On 6 December a switch carrying a day's fixes waited on a pass
		// twice in one evening.
		const { cut, sweep } = await setUp();
		const trees: string[] = [];
		for (const branch of ["unpushed-four", "unpushed-five", "unpushed-six"]) {
			const tree = await landed(cut, branch);
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
			await settle(tree);
			trees.push(tree);
		}
		// Armed as the first tree goes.
		const armed = () =>
			trees.every((tree) => existsSync(tree)) ? undefined : "an armed switch";

		// Paced, as only a runner that paces its takes takes these.
		const outcome = await sweep([], undefined, {
			standsDownFor: armed,
			betweenIdleTakes: async () => {},
		});

		expect(outcome.taken, "one taken, then the act was armed").toHaveLength(1);
		expect(outcome.endedLeft, "how many it left").toBe(2);
		expect(outcome.stoodDownFor, "what it stood down for").toBe(
			"an armed switch",
		);
		expect(
			outcome.kept.map((one) => one.why),
			"why each was left",
		).toEqual([
			"the run stood down for an armed switch, so the next run judges it",
			"the run stood down for an armed switch, so the next run judges it",
		]);
		expect(
			trees.filter((tree) => existsSync(tree)),
			"the trees left for the next run",
		).toHaveLength(2);
	});

	it("begins nothing where an act is armed before it starts", async () => {
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-seven");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await settle(tree);
		let asked = 0;
		const claims = async (): Promise<readonly string[]> => {
			asked += 1;
			return [];
		};

		const outcome = await sweep(claims, undefined, {
			standsDownFor: () => "an armed take",
			betweenIdleTakes: async () => {},
		});

		expect(outcome.stoodDownFor, "what it stood down for").toBe(
			"an armed take",
		);
		expect(asked, "how often it asked what is claimed").toBe(0);
		expect(outcome.kept, "what it judged").toEqual([]);
		expect(existsSync(tree), "the tree is left").toBe(true);
	});

	it("stays stood down though the act is over before the run ends", async () => {
		// The next run goes on from what is left: a run that took up again
		// would meet the switch it stood down for.
		const { cut, sweep } = await setUp();
		const trees: string[] = [];
		for (const branch of ["unpushed-eight", "unpushed-nine", "unpushed-ten"]) {
			const tree = await landed(cut, branch);
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
			await settle(tree);
			trees.push(tree);
		}
		let said = 0;
		// Armed as the first tree goes, and over by the next ask.
		const armedOnce = () => {
			if (trees.every((tree) => existsSync(tree))) return undefined;
			said += 1;
			return said === 1 ? "an armed take" : undefined;
		};

		const outcome = await sweep([], undefined, {
			standsDownFor: armedOnce,
			betweenIdleTakes: async () => {},
		});

		expect(outcome.taken, "one taken, and no more").toHaveLength(1);
		expect(outcome.stoodDownFor, "what it stood down for").toBe(
			"an armed take",
		);
	});

	it("says nothing of standing down where nothing was armed", async () => {
		const { cut, sweep } = await setUp();
		const tree = await landed(cut, "unpushed-seven");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await settle(tree);

		const outcome = await sweep([], undefined, {
			standsDownFor: () => undefined,
			betweenIdleTakes: async () => {},
		});

		expect(outcome.taken, "the tree it took").toHaveLength(1);
		expect(outcome.stoodDownFor, "what it stood down for").toBeUndefined();
	});

	it("keeps a dirty tree and one with work trunk doesn't hold", async () => {
		const { cut, sweep } = await setUp();
		const dirty = await cut("dirty", ["-b", "dirty", "@", "main"]);
		writeFileSync(join(dirty, "notes.txt"), "unsaved\n");
		const ahead = await cut("ahead", ["-b", "ahead", "@", "main"]);
		await git(ahead, "commit", "-q", "--allow-empty", "-m", "work");

		const outcome = await sweep();

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept.map((one) => one.path).sort()).toEqual(
			[ahead, dirty].sort(),
		);
		expect(existsSync(dirty), `${dirty}, which is dirty, is kept`).toBe(true);
		expect(
			existsSync(ahead),
			`${ahead}, which is ahead of trunk, is kept`,
		).toBe(true);
	});

	it("leaves a tree and its record as they were when git refuses", async () => {
		const { main, memory, cut, sweep } = await setUp();
		const locked = await cut("locked", ["-b", "locked", "@", "main"]);
		await git(main, "worktree", "lock", "--reason", "kept\nfor a test", locked);

		const outcome = await sweep();

		// The reason, written by whatever ran there, comes back as one line.
		expect(outcome.refused).toEqual([
			{ path: locked, why: "git has it locked: kept for a test" },
		]);
		expect(existsSync(locked), `${locked}, which git refused, is kept`).toBe(
			true,
		);
		expect(memory.recall().map((one) => one.path)).toContain(locked);
	});

	it("says why git refused when the locks fault after the refusal", async () => {
		// A refused move can leave the tree aside, which its refusal says: a
		// fault giving the locks back after it would hide that as a kept tree.
		const { main, memory, cut, sweep } = await setUp();
		const locked = await cut("locked", ["-b", "locked", "@", "main"]);
		await git(main, "worktree", "lock", "--reason", "kept for a test", locked);
		const take = memory.whileUnheld.bind(memory);
		memory.whileUnheld = async (path, move, ...rest) => {
			const taken = await take(path, move, ...rest);
			if (path !== locked) return taken;
			throw new RecordsUnreadable(
				Object.assign(new Error("EIO: the lock couldn't be given back"), {
					code: "EIO",
					errno: -5,
				}),
			);
		};

		const outcome = await sweep();
		memory.whileUnheld = take;

		expect(outcome.refused, "what git refused").toEqual([
			{ path: locked, why: "git has it locked: kept for a test" },
		]);
		expect(
			outcome.kept.map((one) => one.path),
			"what was kept unjudged",
		).not.toContain(locked);
	});

	it("does nothing while another sweep runs, and takes over one that ended", async () => {
		const { lockPath, cut, sweep } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);

		writeFileSync(lockPath, String(process.pid));
		const busy = await sweep();
		expect(busy.skipped).toContain(String(process.pid));
		expect(busy.idleMs, "a skipped run timed an idle phase").toBeUndefined();
		expect(existsSync(tree), `${tree} is kept while another sweep runs`).toBe(
			true,
		);

		writeFileSync(lockPath, String(NO_SUCH_PID));
		const after = await sweep();
		expect(after.skipped).toBeUndefined();
		expect(after.taken.map((one) => one.path)).toEqual([tree]);
		expect(
			existsSync(lockPath),
			`${lockPath} is released once the sweep ends`,
		).toBe(false);
	});

	it("waits its turn for the lock when told to, and stands down once its wait is spent", async () => {
		const { lockPath, cut, sweep } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);
		writeFileSync(lockPath, String(process.pid));

		const spent = await sweep([], undefined, {
			lockWaitMs: 100,
			lockWaitEveryMs: 20,
		});
		expect(spent.skipped).toContain(String(process.pid));
		expect(existsSync(tree), `${tree} is kept while the lock stays held`).toBe(
			true,
		);

		// The other sweep ends a moment into this one's wait, as a host's
		// did at 10:21 on 25 November while the hourly runner stood down.
		setTimeout(() => rmSync(lockPath, { force: true }), 150);
		const waited = await sweep([], undefined, {
			lockWaitMs: 10_000,
			lockWaitEveryMs: 20,
		});
		expect(waited.skipped).toBeUndefined();
		expect(waited.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("rests after any sweep ends, until its rest is over", async () => {
		const { memory, lockPath, cut, elsewhereTree } = await setUp();
		const stamp = `${lockPath}.ended`;
		// The sweep's clock moves on while it runs, as a real sweep takes
		// minutes, through a provider it asks of a tree left a while.
		const started = Date.now();
		let clock = started;
		const slow: TreeProvider = {
			...elsewhere("its provider keeps it"),
			whyKept: async () => {
				clock += SWEEP_TAKES_MS;
				return "its provider keeps it";
			},
		};
		settleFolder(elsewhereTree("slow"));
		const rested = () =>
			sweepEndedTrees({
				exec,
				memory,
				claims: [],
				lockPath,
				facts: machineWithUs,
				providers: () => [slow],
				restMs: REST_MS,
				now: () => clock,
			});

		const first = await rested();
		expect(first.rested, "the first sweep rests").toBeUndefined();
		expect(
			statSync(stamp).mtimeMs,
			"the stamp is dated when the sweep ended, by its own clock",
		).toBeGreaterThanOrEqual(started + SWEEP_TAKES_MS - 1000);
		const ended = statSync(stamp).mtimeMs;
		const tree = await cut("done", ["-b", "done", "@", "main"]);

		clock += REST_MS / 2;
		const soon = await rested();
		expect(soon.rested).toContain("a sweep ended");
		expect(soon.idleMs, "a resting run timed an idle phase").toBeUndefined();
		expect(soon.skipped, "a rest is not a held lock").toBeUndefined();
		expect(existsSync(tree), `${tree} is kept while the sweeps rest`).toBe(
			true,
		);
		expect(statSync(stamp).mtimeMs, "a rest leaves the stamp as it was").toBe(
			ended,
		);

		clock += REST_MS;
		const later = await rested();
		expect(later.rested, "the rest is over").toBeUndefined();
		expect(later.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("rests from nothing when its stamp can't be read", async () => {
		const { memory, lockPath, cut } = await setUp();
		// A stamp that links to itself can't be read, nor written over.
		symlinkSync(`${lockPath}.ended`, `${lockPath}.ended`);
		const tree = await cut("done", ["-b", "done", "@", "main"]);

		const outcome = await sweepEndedTrees({
			exec,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			restMs: REST_MS,
		});

		expect(outcome.rested).toBeUndefined();
		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
	});

	it("asks for claims only in a sweep that runs, not one that rests or finds the lock held", async () => {
		// Asking makes each quest sign its whole tree on a host's thread, and
		// sixty first sweeps asking at once held a host past its watchdog on
		// 18 November, though all but one of them rested or skipped.
		const { memory, lockPath } = await setUp();
		let asked = 0;
		const sweep = () =>
			sweepEndedTrees({
				exec,
				memory,
				claims: () => {
					asked++;
					return [];
				},
				lockPath,
				facts: machine,
				restMs: REST_MS,
			});

		const ran = await sweep();
		const rested = await sweep();
		rmSync(`${lockPath}.ended`, { force: true });
		writeFileSync(lockPath, String(process.pid));
		const skipped = await sweep();

		expect(ran.rested ?? ran.skipped, "the first sweep ran").toBeUndefined();
		expect(rested.rested, "the second rested").toContain("a sweep ended");
		expect(skipped.skipped, "the third found the lock held").toContain(
			"another sweep is running",
		);
		expect(asked, "the sweeps that asked for claims").toBe(1);
	});

	it("asks for claims before it reads anything else, so a conversation closing meanwhile has said what its quests hold", async () => {
		const { memory, lockPath } = await setUp();
		const order: string[] = [];
		const watched: typeof memory = {
			...memory,
			recall: () => {
				order.push("recall");
				return memory.recall();
			},
		};

		await sweepEndedTrees({
			exec,
			memory: watched,
			claims: () => {
				order.push("claims");
				return [];
			},
			lockPath,
			facts: machine,
		});

		expect(order[0], "what the sweep asked first").toBe("claims");
	});
});

describe("trees whose repository is gone", () => {
	it("takes one whose clone went with finished work", async () => {
		const { memory, sweep, lostClone } = await setUp();
		const { tree, clone } = await lostClone("lost");

		const outcome = await sweep([], (gitDir) => gitDir.startsWith(clone));

		expect(outcome.taken, "saying why, as no ref can").toEqual([
			{ path: tree, why: CLONE_GONE },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	it("keeps one whose clone went when its records can't be read, and goes on", async () => {
		// The take's reading faults, so nothing can say no session filed a
		// record for the tree; it waits for the next sweep, unmoved.
		const { memory, sweep, lostClone } = await setUp();
		const { tree, clone } = await lostClone("unread");
		const take = memory.whileUnheld.bind(memory);
		const recall = memory.recall.bind(memory);
		memory.whileUnheld = async (path, move, ...rest) => {
			memory.whileUnheld = take;
			memory.recall = () => {
				memory.recall = recall;
				throw Object.assign(
					new Error("EIO: the records' folder couldn't be read"),
					{ code: "EIO", errno: -5 },
				);
			};
			return await take(path, move, ...rest);
		};

		const outcome = await sweep([], (gitDir) => gitDir.startsWith(clone));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: tree,
			why: "its records couldn't be read to say whether a session holds it: EIO: the records' folder couldn't be read",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	// Root removes what a folder's mode refuses, so the tree would go.
	it.skipIf(process.getuid?.() === 0)(
		"puts one whose files won't all go back, with its record",
		async () => {
			const { memory, sweep, lostClone, state } = await setUp();
			const { tree, clone } = await lostClone("cached");
			const readOnly = join(tree, listedAfterGitFile(tree));
			mkdirSync(join(readOnly, "deep"), { recursive: true });
			writeFileSync(join(readOnly, "deep", "file"), "built\n");
			chmodSync(readOnly, 0o500);
			try {
				const outcome = await sweep([], (gitDir) => gitDir.startsWith(clone));

				expect(outcome.taken).toEqual([]);
				expect(outcome.refused).toEqual([
					// The system's `rm` says why, as coreutils' and BSD's both put it.
					{ path: tree, why: expect.stringContaining("Permission denied") },
				]);
				// What the read-only folder holds is what can't go.
				expect(existsSync(join(readOnly, "deep")), "back home").toBe(true);
				expect(asidesOf(state, tree), "what is aside").toEqual([]);
				expect(memory.recall().map((one) => one.path)).toContain(tree);
				// Still a lost clone's tree, so the next sweep tells it so.
				expect(goneGitDir(tree), "the git folder its .git names").toBeDefined();
			} finally {
				const name = basename(readOnly);
				for (const where of [tree, ...asidesOf(state, tree)]) {
					if (existsSync(join(where, name)))
						chmodSync(join(where, name), 0o700);
				}
			}
		},
	);

	/**
	 * A folder name the tree lists after its `.git` file. A removal goes in
	 * the order the folder lists, so only a read-only folder after the file
	 * leaves the file gone, the case the put-back must mend; the order is
	 * the filesystem's, creation order on some and a hash on others.
	 */
	function listedAfterGitFile(tree: string): string {
		for (let i = 0; i < 64; i++) {
			const name = `cache-${i}`;
			mkdirSync(join(tree, name));
			const listed = readdirSync(tree);
			if (listed.indexOf(name) > listed.indexOf(".git")) {
				for (const other of listed) {
					if (other.startsWith("cache-") && other !== name)
						rmSync(join(tree, other), { recursive: true });
				}
				return name;
			}
		}
		throw new Error(`no folder name ${tree} lists after its .git file`);
	}

	it("keeps one whose clone went for any other reason", async () => {
		const { sweep, lostClone } = await setUp();
		const { tree } = await lostClone("lost");

		const outcome = await sweep([], () => false);

		expect(outcome.kept).toEqual([
			{ path: tree, why: "its repository is gone" },
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("says only git's entry went when the repository stands", async () => {
		// As `git worktree prune` leaves a tree whose folder it missed.
		const { main, cut, sweep } = await setUp();
		const tree = await cut("pruned", ["--detach", "@", "main"]);
		rmSync(join(main, ".git", "worktrees", "pruned"), { recursive: true });

		const outcome = await sweep([], () => false);

		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: `git's entry for it in ${join(main, ".git")} is gone, though the repository stands`,
			},
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});
});

describe("trees whose git pi won't run", () => {
	it("says git was refused there, not that its repository is gone", async () => {
		const { state, memory, lockPath, cut } = await setUp();
		const tree = await cut("unguarded", ["--detach", "@", "main"]);
		// A home holding none of the test's repositories, so the fence guards
		// none of them, and pi's git refuses each tree cut where trees go.
		const home = realpathSync(mkdtempSync(join(tmpdir(), "sweep-home-")));
		try {
			const outcome = await sweepEndedTrees({
				exec: guardedExec(exec, () => ({ home, fenced: false, trees: state })),
				memory,
				claims: [],
				lockPath,
				facts: machine,
			});

			expect(outcome.kept).toEqual([
				{ path: tree, why: "pi won't run git there, so it can't be judged" },
			]);
			// The refusal pi's git really wrote, with this run's folders in it,
			// through the cut to its kind: its words reworded, the kind is lost.
			expect(keptForGit(outcome.gitWouldntRun), "the kind of refusal").toEqual({
				keptForGit: {
					"it is a worktree of a repository the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox":
						{ count: 1, first: tree },
				},
			});
			expect(existsSync(tree), `${tree} is kept`).toBe(true);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("says a lost clone's repository is gone, though pi's git refuses its tree", async () => {
		// pi's git refuses a tree no worktree names back, as one whose clone
		// went, so only the git folder's absence can say it went.
		const { state, memory, lockPath, lostClone } = await setUp();
		const { tree } = await lostClone("lost");
		const home = realpathSync(mkdtempSync(join(tmpdir(), "sweep-home-")));
		try {
			const outcome = await sweepEndedTrees({
				exec: guardedExec(exec, () => ({ home, fenced: false, trees: state })),
				memory,
				claims: [],
				lockPath,
				facts: machine,
			});

			expect(outcome.kept).toEqual([
				{ path: tree, why: "its repository is gone" },
			]);
			expect(
				outcome.gitWouldntRun,
				"counted as gone, and not as refused too",
			).toBeUndefined();
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});

describe("trees a session still uses, whatever their owners say", () => {
	/** Name `sessions` on a tree's record, as a broker that knows them does. */
	function heldBy(
		memory: ReturnType<typeof createTreeMemory>,
		path: string,
		sessions: string[],
	): void {
		const record = memory.recall().find((one) => one.path === path);
		if (record !== undefined) memory.remember({ ...record, sessions });
	}

	it("keeps one a running session holds, though its process ended", async () => {
		// A session resumed after a restart runs in a new process; its
		// record still names the old one.
		const { memory, cut, sweepKnowing } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);
		heldBy(memory, tree, ["resumed"]);

		const outcome = await sweepKnowing({
			liveSessions: async () => new Set(["resumed"]),
		});

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("takes one whose sessions have all ended too", async () => {
		const { memory, cut, sweepKnowing } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);
		heldBy(memory, tree, ["ended"]);

		const outcome = await sweepKnowing({
			liveSessions: async () => new Set(["another"]),
		});

		// The record's sessions are named, so one reopened can recut it.
		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "done",
				branchGone: true,
				sessions: ["ended"],
				why: ENDED_ON_BRANCH,
			},
		]);
	});

	it("keeps one a running process stands in", async () => {
		const { cut, sweepKnowing } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);
		mkdirSync(join(tree, "deep"));

		const outcome = await sweepKnowing({
			standingIn: () => ["/", join(tree, "deep")],
		});

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps one naming no session whose git moved since the boot", async () => {
		// The record names its process alone, as every record written
		// before sessions were named does, so use since the boot is all
		// that can tell a resumed session is in it.
		const { cut, sweepKnowing } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);

		const outcome = await sweepKnowing({ bootedAt: Date.now() - 60_000 });

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("takes one naming no session whose git hasn't moved since", async () => {
		const { cut, sweepKnowing } = await setUp();
		const tree = await cut("done", ["-b", "done", "@", "main"]);

		const outcome = await sweepKnowing({ bootedAt: Date.now() + 60_000 });

		expect(outcome.taken).toEqual([
			{ path: tree, branch: "done", branchGone: true, why: ENDED_ON_BRANCH },
		]);
	});
});

describe("trees another provider cut", () => {
	it("takes a spent one through its provider, holding it meanwhile", async () => {
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		let holders: unknown;
		const provider = elsewhere(undefined, async (held) => {
			holders = memory.recall().find((one) => one.path === tree)?.owners;
			rmSync(held.path, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(holders).toEqual([{ pid: process.pid, startedAt: US_STARTED }]);
		expect(outcome.taken).toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	it("keeps one its provider says to keep", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);

		const outcome = await sweepWith(elsewhere("it has uncommitted changes"));

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it has uncommitted changes",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a spent one whose HEAD moved within the day, unasked", async () => {
		const { elsewhereCheckout, sweepWith } = await setUp();
		const tree = await elsewhereCheckout("world-tree");
		let asked = false;
		const provider: TreeProvider = {
			...elsewhere(undefined),
			whyKept: async () => {
				asked = true;
				return undefined;
			},
		};

		const outcome = await sweepWith(provider);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it moved within the last day, so a session may come back to it",
		});
		expect(
			asked,
			"the provider is asked nothing of a tree still settling",
		).toBe(false);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("takes a spent one once its HEAD sat a day", async () => {
		const { elsewhereCheckout, sweepWith } = await setUp();
		const tree = await elsewhereCheckout("world-tree");
		await settle(join(tree, "src"));

		const outcome = await sweepWith(elsewhere(undefined));

		expect(outcome.taken).toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
	});

	it("keeps a spent one with no git that changed within the day", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");

		const outcome = await sweepWith(elsewhere(undefined));

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it moved within the last day, so a session may come back to it",
		});
	});

	it("keeps a shareable one asked for within the day, which a session may join again", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);

		const outcome = await sweepWith(elsewhere(undefined));

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it is shareable and was asked for within the last day, so a session may join it again",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("reads every record no more often for many shareable trees than for one", async () => {
		// Asking whether a shareable tree was asked for within the day once
		// read every record per tree, minutes a run over hundreds of them.
		async function recallsFor(trees: number): Promise<number> {
			const { memory, elsewhereTree, sweepWith } = await setUp();
			for (let one = 0; one < trees; one++) {
				settleFolder(elsewhereTree(`dev-snapshot-${one}`, { shareable: true }));
			}
			const recall = memory.recall.bind(memory);
			let recalls = 0;
			memory.recall = () => {
				recalls++;
				return recall();
			};
			const outcome = await sweepWith(elsewhere(undefined));
			expect(outcome.kept, "every tree, asked for within the day").toHaveLength(
				trees,
			);
			return recalls;
		}

		const forOne = await recallsFor(1);
		const forFive = await recallsFor(5);

		expect(forFive, `reads for five trees against ${forOne} for one`).toBe(
			forOne,
		);
	});

	it("takes a spent shareable one nobody asked for in a day, marking it going as it goes", async () => {
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(state, "cut", "dev-snapshot.json"), then, then);
		const going: unknown[] = [];
		const provider = elsewhere(undefined, async () => {
			going.push(memory.recall().find((one) => one.path === tree)?.going);
			rmSync(tree, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken).toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(going, "its record's mark as the provider removed it").toEqual([
			expect.objectContaining({
				at: expect.any(Number),
				lock: expect.objectContaining({ path: expect.any(String) }),
			}),
		]);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	/**
	 * Have `memory` hand its records back by key, so a case judges the
	 * record it means first. A listing comes in the folder's own order,
	 * creation order on tmpfs and btrfs and by hash on ext4, so no naming
	 * of the files can settle it.
	 */
	function judgedByKey(memory: ReturnType<typeof createTreeMemory>): void {
		const recall = memory.recall.bind(memory);
		memory.recall = () =>
			[...recall()].sort((one, two) =>
				one.identity.key < two.identity.key ? -1 : 1,
			);
	}

	it("keeps a shareable one its twin record says was asked for within the day", async () => {
		// World files one tree under two keys, and the removal takes both,
		// so either's ask keeps it. The old record is judged first, so only
		// reading its twin's ask keeps the tree.
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(state, "cut", "dev-snapshot.json"), then, then);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({
			...record,
			identity: { ...record.identity, key: "dev-snapshot-by-name" },
		});
		judgedByKey(memory);

		const outcome = await sweepWith(elsewhere(undefined));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: tree,
			why: "it is shareable and was asked for within the last day, so a session may join it again",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a shareable one a twin record filed since the run's listing says was just asked for", async () => {
		// The run lists the records once, and a session that asked for the
		// tree under a new key and ended before the sweep reached it holds it
		// no more, so only the hold's reading of every ask, under the locks
		// it takes, keeps it, in words of its own.
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(state, "cut", "dev-snapshot.json"), then, then);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		const provider = {
			...elsewhere(undefined),
			whyKept: async () => {
				memory.remember({
					...record,
					identity: { ...record.identity, key: "dev-snapshot-by-name" },
				});
				return undefined;
			},
		};

		const outcome = await sweepWith(provider);

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: tree,
			why: "a session asked for it since the run listed it, so it may join it again",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a tree whose records can't be read just before its move, and goes on", async () => {
		// The fault comes in the take's last reading, whichever tree is taken
		// first; the other is taken after it, whatever order they list in.
		const { cut, memory, sweep } = await setUp();
		const one = await landed(cut, "first");
		const two = await landed(cut, "second");
		const heads = new Map<string, number>();
		for (const tree of [one, two]) {
			heads.set((await git(tree, "rev-parse", "HEAD")).trim(), 9);
		}
		const take = memory.whileUnheld.bind(memory);
		const recall = memory.recall.bind(memory);
		let faulted: string | undefined;
		memory.whileUnheld = async (path, move, ...rest) => {
			if (faulted !== undefined) return await take(path, move, ...rest);
			faulted = path;
			return await take(
				path,
				async (unheld) => {
					memory.recall = () => {
						memory.recall = recall;
						throw Object.assign(
							new Error("EIO: the records' folder couldn't be read"),
							{ code: "EIO", errno: -5 },
						);
					};
					return await move(unheld);
				},
				...rest,
			);
		};

		const outcome = await sweep([], undefined, {
			mergedHeads: async () => heads,
		});
		memory.whileUnheld = take;
		const kept = faulted ?? one;
		const taken = kept === one ? two : one;

		expect(
			outcome.taken.map((one) => one.path),
			"what the sweep took",
		).toEqual([taken]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: kept,
			why: "its records couldn't be read to say whether a session holds it: EIO: the records' folder couldn't be read",
		});
		expect(existsSync(kept), `${kept} is kept`).toBe(true);
		expect(existsSync(taken), `${taken} is taken`).toBe(false);
	});

	it("keeps a tree its hold refused, and goes on, when its records then can't be read", async () => {
		// The words come from a reading outside the locks, after the hold
		// refused; a passing fault there costs only the words.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot");
		const next = elsewhereTree("dev-tree");
		settleFolder(tree);
		settleFolder(next);
		const hold = memory.holdWhileUnheld.bind(memory);
		const recall = memory.recall.bind(memory);
		// The fault passes: the first read after the refusal fails, and the
		// rest of the run reads as ever, so the other tree is held and taken.
		// The hold refused is whichever it is asked for first, so the other
		// comes after the fault, whatever order the records list in.
		let refused: string | undefined;
		memory.holdWhileUnheld = async (path, ...rest) => {
			if (refused !== undefined) return await hold(path, ...rest);
			refused = path;
			memory.recall = () => {
				memory.recall = recall;
				throw new Error("EIO: the records' folder couldn't be read");
			};
			return undefined;
		};

		const outcome = await sweepWith(elsewhere(undefined));
		memory.holdWhileUnheld = hold;
		const kept = refused ?? tree;
		const taken = kept === tree ? next : tree;

		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: taken, why: endedByProvider("elsewhere") },
		]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: kept,
			why: "a session took it up again, asked for it, or finished a removal of it, and its records couldn't be read to say which: EIO: the records' folder couldn't be read",
		});
		expect(existsSync(kept), `${kept} is kept`).toBe(true);
		expect(existsSync(taken), `${taken} is taken`).toBe(false);
	});

	it("takes a shareable one filed under two keys once, and says only that it took it", async () => {
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({
			...record,
			identity: { ...record.identity, key: "dev-snapshot-by-name" },
		});
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		for (const key of ["dev-snapshot", "dev-snapshot-by-name"]) {
			utimesSync(join(state, "cut", `${key}.json`), then, then);
		}
		let releases = 0;
		const provider = elsewhere(undefined, async () => {
			releases += 1;
			rmSync(tree, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken).toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(
			outcome.kept.filter((one) => one.path === tree),
			"what it says it kept there",
		).toEqual([]);
		expect(releases, "releases").toBe(1);
	});

	it("takes a shareable one a killed run left marked, by when it was asked for before", async () => {
		// The mark rewrote its file, which is no ask: read by its file's
		// time, the half-removed tree would be kept a day. Only its twin is
		// marked, and the unmarked record is judged first, so the tree is
		// judged by when each was asked for rather than finished at once.
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(state, "cut", "dev-snapshot.json"), then, then);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({
			...record,
			identity: { ...record.identity, key: "dev-snapshot-by-name" },
			going: {
				at: Date.now(),
				by: ENDED,
				asked: then.getTime(),
			},
		});
		judgedByKey(memory);
		const provider = elsewhere(undefined, async () => {
			rmSync(tree, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
	});

	it("counts a shareable one taken when ending its mark fails after it went", async () => {
		const { state, memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
		utimesSync(join(state, "cut", "dev-snapshot.json"), then, then);
		const ends: (boolean | undefined)[] = [];
		memory.endGoing = async (_, failed) => {
			ends.push(failed);
			throw new Error("the record's lock is held");
		};
		const provider = elsewhere(undefined, async () => {
			rmSync(tree, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken).toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(outcome.refused, "what it refused").toEqual([]);
		expect(ends, "each end, whether its removal failed").toEqual([false]);
	});

	it("takes no more once another sweep has taken its lock over", async () => {
		// The sweep that took it over reads this one's marks as stopped and
		// finishes them, so marking on would race it.
		const { lockPath, elsewhereTree, sweepWith } = await setUp();
		const trees = [elsewhereTree("dev-one"), elsewhereTree("dev-two")];
		for (const tree of trees) settleFolder(tree);
		const provider = elsewhere(undefined, async (held) => {
			writeFileSync(`${lockPath}.theirs`, String(process.pid));
			renameSync(`${lockPath}.theirs`, lockPath);
			rmSync(held.path, { recursive: true, force: true });
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken, "what it took").toHaveLength(1);
		expect(
			trees.filter((tree) => existsSync(tree)),
			"a sweep went on taking trees under another sweep's lock",
		).toHaveLength(1);
	});

	it("judges none past the moment it stops judging, saying how many it left", async () => {
		// A runner whose unit stops it at a set time ends inside it, so its
		// line is logged and its stamp written, and the next run goes on.
		const { memory, lockPath, elsewhereTree } = await setUp();
		const trees = [
			elsewhereTree("dev-one"),
			elsewhereTree("dev-two"),
			elsewhereTree("dev-three"),
		];
		for (const tree of trees) settleFolder(tree);
		let clock = 0;
		const provider = elsewhere(undefined, async (held) => {
			clock += 60_000;
			rmSync(held.path, { recursive: true, force: true });
		});

		const outcome = await sweepEndedTrees({
			exec,
			memory,
			claims: [],
			lockPath,
			facts: machineWithUs,
			providers: () => [provider],
			awake: () => clock,
			stopsJudgingAt: 60_000,
		});

		expect(outcome.taken, "what it took").toHaveLength(1);
		expect(outcome.othersLeft, "how many it left").toBe(2);
		expect(
			trees.filter((tree) => existsSync(tree)),
			"the trees past the moment",
		).toHaveLength(2);
	});

	it("keeps one a quest claims by the checkout inside it", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");

		const outcome = await sweepWith(elsewhere(undefined), [join(tree, "src")]);

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "something still holds it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("never takes a running session's", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree", { owners: [RUNNING] });

		const outcome = await sweepWith(elsewhere(undefined));

		expect(outcome.taken).toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("leaves the record marked as stopped when the release fails, so nobody works in what is left", async () => {
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const provider = elsewhere(undefined, async () => {
			throw new Error("dev refused");
		});

		const outcome = await sweepWith(provider);

		expect(outcome.refused).toEqual([{ path: tree, why: "dev refused" }]);
		const found = memory.recall().find((one) => one.path === tree);
		expect(found?.going, "its mark").toEqual(
			expect.objectContaining({ at: expect.any(Number) }),
		);
		expect(found?.going?.lock, "its mark's lock").toBeUndefined();
		if (found === undefined) throw new Error("its record went");
		expect(await memory.goingState(found), "its state").toBe("standing");
	});

	it("finishes a removal that failed at the next sweep", async () => {
		// The failed end leaves the record naming nobody, which mustn't read
		// as held, or nothing but an ask would ever finish it.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		await sweepWith(
			elsewhere(undefined, async () => {
				throw new Error("dev refused");
			}),
		);

		const outcome = await sweepWith(
			elsewhere(undefined, async () => {
				rmSync(tree, { recursive: true, force: true });
			}),
		);

		expect(outcome.taken).toEqual([
			{ path: tree, why: stoppedRemoval("elsewhere") },
		]);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	it("keeps a killed run's ask time through a removal that fails again", async () => {
		// Dated by its file, rewritten by the killed run's mark, the tree
		// would read as asked for when that run marked it.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		const asked = Date.now() - 2 * PUSHED_SETTLE_MS;
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED, asked } });

		await sweepWith(
			elsewhere(undefined, async () => {
				throw new Error("dev refused");
			}),
		);

		const found = memory.recall().find((one) => one.path === tree);
		expect(found?.going?.asked, "when its mark says it was asked for").toBe(
			asked,
		);
	});

	it("finishes a stopped removal unjudged, though what it took out reads as changes", async () => {
		// Judged again, half a tree reads as moving, or as work its provider
		// keeps, and would be left half gone for a day or for good.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });
		let asked = false;
		const provider: TreeProvider = {
			...elsewhere(undefined, async () => {
				rmSync(tree, { recursive: true, force: true });
			}),
			whyKept: async () => {
				asked = true;
				return "it has uncommitted changes";
			},
		};

		const outcome = await sweepWith(provider);

		expect(outcome.taken).toEqual([
			{ path: tree, why: stoppedRemoval("elsewhere") },
		]);
		expect(asked, "the provider was asked whether to keep it").toBe(false);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	it("releases nothing of a stopped removal a session finished and cut afresh since the run listed it", async () => {
		// The run lists the stopped mark; before it holds the tree, a session
		// finishes the removal, cuts the tree afresh and ends, leaving work
		// its provider would keep. Finished as the stopped removal, unjudged,
		// that work would go.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		const [fresh] = memory.recall();
		if (fresh === undefined) throw new Error("no record was written");
		memory.remember({ ...fresh, going: { at: Date.now(), by: ENDED } });
		const real = memory.holdWhileUnheld.bind(memory);
		let recut = false;
		memory.holdWhileUnheld = async (...args) => {
			if (!recut) {
				recut = true;
				memory.remember(fresh);
				writeFileSync(join(tree, "src", "notes.txt"), "uncommitted\n");
				settleFolder(tree);
				const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
				utimesSync(join(tree, "src", "notes.txt"), then, then);
			}
			return await real(...args);
		};
		let releases = 0;
		const provider: TreeProvider = {
			...elsewhere(undefined, async () => {
				releases += 1;
				rmSync(tree, { recursive: true, force: true });
			}),
			whyKept: async (held) =>
				existsSync(join(held.path, "src", "notes.txt"))
					? "it has uncommitted changes"
					: undefined,
		};

		const outcome = await sweepWith(provider);

		expect(recut, "the tree was cut afresh meanwhile").toBe(true);
		expect(releases, "how many times it was released").toBe(0);
		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: tree,
			why: "a session finished its stopped removal since, so the next run judges what stands there through every gate",
		});
		expect(existsSync(join(tree, "src", "notes.txt")), "the fresh work").toBe(
			true,
		);
		expect(memory.recall(), "the fresh cut's record").toEqual([fresh]);

		const next = await sweepWith(provider);

		expect(releases, "how many times the next run released it").toBe(0);
		expect(next.kept, "what the next run kept, and why").toContainEqual({
			path: tree,
			why: "it has uncommitted changes",
		});
	});

	it("judges a folder through every gate while any record there is unmarked, whichever is listed first", async () => {
		// Code from before marks may file an unmarked twin beside a stopped
		// mark, naming what may be its fresh cut. Judged by the mark listed
		// first, the tree was finished unjudged, and with the hold asking for
		// the mark on every record, it would be kept by every run unjudged.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({
			...record,
			identity: { ...record.identity, key: "a-marked-twin" },
			going: { at: Date.now(), by: ENDED },
		});
		judgedByKey(memory);
		let releases = 0;
		const provider = elsewhere("it has uncommitted changes", async () => {
			releases += 1;
		});

		const outcome = await sweepWith(provider);

		expect(releases, "how many times it was released").toBe(0);
		expect(outcome.kept, "what it kept, and why").toContainEqual({
			path: tree,
			why: "it has uncommitted changes",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps a stopped removal whose provider isn't loaded, and says so", async () => {
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });

		const outcome = await sweepWith({ ...elsewhere(undefined), id: "other" });

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: `${record.providerId} isn't loaded to finish its removal`,
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("forgets a stopped removal whose folder is gone once its release fails, and says why", async () => {
		// Git's release runs `worktree remove` on the folder, which fails once
		// it is gone: kept stopped, the tree would be released again by every
		// sweep and refused to every session, for good.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });
		rmSync(tree, { recursive: true, force: true });
		const refusal = `fatal: '${tree}' is not a working tree`;
		let releases = 0;
		const provider: TreeProvider = {
			...elsewhere(undefined, async () => {
				releases += 1;
				throw new Error(refusal);
			}),
			releaseNeedsFolder: true,
		};

		const outcome = await sweepWith(provider);

		expect(releases, "how many times it was released").toBe(1);
		expect(outcome.taken, "what the sweep says it took, and why").toEqual([
			{
				path: tree,
				why: `its folder was gone when its release failed, so its record went as finished: ${refusal}`,
			},
		]);
		expect(outcome.refused, "what it says it refused").toEqual([]);
		expect(
			memory.recall().map((one) => one.path),
			"the records left",
		).not.toContain(tree);
	});

	it("keeps a stopped removal whose folder is gone stopped once its release fails, through a provider that needs no folder", async () => {
		// World's release resets a tree's processes and datastores, which
		// outlive its folder: forgotten, a fresh cut would meet what the
		// failed release never undid.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });
		rmSync(tree, { recursive: true, force: true });
		let releases = 0;
		const provider = elsewhere(undefined, async () => {
			releases += 1;
			throw new Error("its datastores wouldn't reset");
		});

		const outcome = await sweepWith(provider);

		expect(releases, "how many times it was released").toBe(1);
		expect(outcome.taken, "what the sweep says it took").toEqual([]);
		expect(outcome.refused, "what it says it refused, and why").toEqual([
			{ path: tree, why: "its datastores wouldn't reset" },
		]);
		const left = memory.recall().filter((one) => one.path === tree);
		expect(left.length, "the records left at its path").toBe(1);
		expect(left[0]?.going, "its mark").toBeDefined();
		expect(left[0]?.going?.lock, "its mark's lock").toBeUndefined();
	});

	/**
	 * A session from before marks, which takes a marked record for a free
	 * one and joins it, and a machine where it runs while `joiner.runs`
	 * says so, as this test's own process does.
	 */
	function oldCodeJoiner() {
		const JOINER = { pid: 4003, startedAt: 2500 };
		const joiner = { runs: true };
		const facts: ProcessFacts = {
			alive: (pid) =>
				(pid === JOINER.pid && joiner.runs) || pid === process.pid,
			startedAt: async (pid) =>
				pid === JOINER.pid && joiner.runs
					? JOINER.startedAt
					: pid === process.pid
						? US_STARTED
						: undefined,
		};
		return { JOINER, joiner, facts };
	}

	it("judges through every gate, and takes, a tree a session from before marks joined while its removal ran, once it ended", async () => {
		const { memory, lockPath, elsewhereTree } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const { JOINER, joiner, facts } = oldCodeJoiner();
		let releases = 0;
		const provider = elsewhere(undefined, async (held) => {
			releases += 1;
			if (releases > 1) {
				rmSync(held.path, { recursive: true, force: true });
				return;
			}
			// It joins while the sweep removes it, keeping the mark it doesn't
			// know of, and the removal then fails with the folder standing.
			const [marked] = memory.recall();
			if (marked === undefined) throw new Error("no record to join");
			memory.remember({
				...marked,
				owners: [...(marked.owners ?? []), JOINER],
			});
			throw new Error("its datastores wouldn't reset");
		});
		let judged = 0;
		const judging: TreeProvider = {
			...provider,
			whyKept: async () => {
				judged += 1;
				return undefined;
			},
		};
		const sweep = () =>
			sweepEndedTrees({
				exec,
				memory,
				claims: [],
				lockPath,
				facts,
				providers: () => [judging],
			});

		await sweep();
		const stopped = memory.recall();
		const again = await sweep();

		expect(
			stopped.map((one) => one.owners),
			"who its stopped record names",
		).toEqual([[JOINER]]);
		expect(releases, "how many times it was released").toBe(1);
		expect(judged, "how many times its provider judged it").toBe(1);
		expect(again.taken, "what the next sweep took").toEqual([]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);

		joiner.runs = false;
		const ended = await sweep();

		// Its mark cleared, it was judged afresh, not finished unjudged.
		expect(judged, "how many times its provider judged it once it ended").toBe(
			2,
		);
		expect(releases, "how many times it was released once it ended").toBe(2);
		expect(ended.taken, "what the sweep took once it ended, and why").toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(memory.recall(), "the records left").toEqual([]);
	});

	it("never finishes a stopped removal a session from before marks joined, but judges it through every gate once it ended", async () => {
		const { memory, lockPath, elsewhereTree } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const { JOINER, joiner, facts } = oldCodeJoiner();
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		const joined = {
			...record,
			owners: [JOINER],
			going: { at: Date.now(), by: ENDED },
		};
		memory.remember(joined);
		let releases = 0;
		const provider = elsewhere("it has uncommitted changes", async (held) => {
			releases += 1;
			rmSync(held.path, { recursive: true, force: true });
		});
		const sweep = () =>
			sweepEndedTrees({
				exec,
				memory,
				claims: [],
				lockPath,
				facts,
				providers: () => [provider],
			});

		const swept = await sweep();
		const asking = memory.finishGoing(
			joined,
			() => provider.release(joined, {}),
			facts,
		);

		await expect(asking, "what finishing it says").rejects.toMatchObject({
			name: "TreeInUse",
			pids: [JOINER.pid],
		});
		expect(swept.taken, "what the sweep took").toEqual([]);
		expect(releases, "how many times it was released").toBe(0);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
		expect(memory.recall(), "its record").toEqual([joined]);

		joiner.runs = false;
		const ended = await sweep();

		// Its mark cleared, its provider's gate keeps what the session left.
		expect(releases, "how many times it was released once it ended").toBe(0);
		expect(ended.kept, "what the sweep kept once it ended").toContainEqual({
			path: tree,
			why: "it has uncommitted changes",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
		expect(memory.recall(), "its record, unmarked").toEqual([
			{ ...record, owners: [JOINER] },
		]);
	});

	it("judges through every gate a tree whose mark names no owner", async () => {
		// Read as a stopped removal, a mark no code that ships wrote was
		// finished unjudged: `"going": 0` beside uncommitted work released it.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const marks: unknown[] = [0, {}, { at: 1 }];
		const trees = marks.map((going, index) => {
			const tree = elsewhereTree(`dev-${index}`);
			const record = memory.recall().find((one) => one.path === tree);
			if (record === undefined) throw new Error("no record was written");
			memory.remember({ ...record, going } as unknown as HeldTree);
			settleFolder(tree);
			return tree;
		});
		let releases = 0;
		const provider = elsewhere("it has uncommitted changes", async () => {
			releases += 1;
		});

		const outcome = await sweepWith(provider);

		expect(releases, "how many times one was released").toBe(0);
		expect(outcome.taken, "what the sweep took").toEqual([]);
		for (const tree of trees) {
			expect(outcome.kept, "what it kept, and why").toContainEqual({
				path: tree,
				why: "it has uncommitted changes",
			});
			expect(existsSync(tree), `${tree} is kept`).toBe(true);
		}
		expect(
			memory.recall().map((one) => one.going),
			"the marks read from its records",
		).toEqual([undefined, undefined, undefined]);
	});

	it("reads a record whose mark is null as unmarked, and sweeps on", async () => {
		// A record is a file anybody may edit: read as a mark, the null threw
		// out of the sweep at its ask time and ended the run for every tree.
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const nulled = elsewhereTree("dev-nulled");
		const other = elsewhereTree("dev-other");
		const record = memory.recall().find((one) => one.path === nulled);
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: null } as unknown as HeldTree);
		settleFolder(nulled);
		settleFolder(other);

		const outcome = await sweepWith(elsewhere(undefined));

		expect(
			outcome.taken.map((one) => one.path).sort(),
			"what the sweep took",
		).toEqual([nulled, other].sort());
		expect(outcome.refused, "what it refused").toEqual([]);
		expect(memory.recall(), "the records left").toEqual([]);
	});

	it("forgets a tree whose release took its folder and then failed, through a provider that needs the folder", async () => {
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const provider: TreeProvider = {
			...elsewhere(undefined, async () => {
				rmSync(tree, { recursive: true, force: true });
				throw new Error("its branch wouldn't go");
			}),
			releaseNeedsFolder: true,
		};

		const outcome = await sweepWith(provider);

		expect(
			outcome.taken.map((one) => one.path),
			"what the sweep says it took",
		).toEqual([tree]);
		expect(outcome.refused, "what it says it refused").toEqual([]);
		expect(
			memory.recall().map((one) => one.path),
			"the records left",
		).not.toContain(tree);
	});

	it("keeps stopped a tree whose release took its folder and then failed, through a provider that needs no folder", async () => {
		const { memory, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const provider = elsewhere(undefined, async () => {
			rmSync(tree, { recursive: true, force: true });
			throw new Error("its datastores wouldn't reset");
		});

		const outcome = await sweepWith(provider);

		expect(outcome.taken, "what the sweep says it took").toEqual([]);
		expect(outcome.refused, "what it says it refused, and why").toEqual([
			{ path: tree, why: "its datastores wouldn't reset" },
		]);
		const left = memory.recall().filter((one) => one.path === tree);
		expect(left.length, "the records left at its path").toBe(1);
		expect(left[0]?.going, "its mark").toBeDefined();
		expect(left[0]?.going?.lock, "its mark's lock").toBeUndefined();
	});
});

describe("the dev-shell roots of trees nobody entered", () => {
	/** A flake input root nix-direnv left in `tree`, touched `age` ago. */
	function enteredAgo(tree: string, age: number): string {
		const inputs = join(tree, ".direnv", "flake-inputs");
		mkdirSync(inputs, { recursive: true });
		const root = join(inputs, "nixpkgs-source");
		symlinkSync(`/nix/store/${"a".repeat(32)}-source`, root);
		const when = new Date(Date.now() - age);
		lutimesSync(root, when, when);
		return root;
	}

	it("drops them from a held tree once nobody entered it in the window", async () => {
		const { cut, sweep } = await setUp();
		const tree = await cut("live", ["-b", "live", "@", "main"], [RUNNING]);
		const root = enteredAgo(tree, DEV_SHELL_IDLE_MS + 60_000);

		const outcome = await sweep();

		expect(outcome.dropped).toEqual([{ path: tree, roots: 1 }]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
		expect(lstatSync(root, { throwIfNoEntry: false })).toBeUndefined();
	});

	it("keeps them in a tree entered inside the window", async () => {
		const { cut, sweep } = await setUp();
		const tree = await cut("live", ["-b", "live", "@", "main"], [RUNNING]);
		const root = enteredAgo(tree, 60_000);

		expect((await sweep()).dropped).toEqual([]);
		const kept = { symlink: lstatSync(root).isSymbolicLink() };
		expect(kept).toEqual({ symlink: true });
	});

	it("keeps them in a tree a running process stands in", async () => {
		// Its shell may be the one direnv loaded, whatever the roots' age.
		const { cut, sweepKnowing } = await setUp();
		const tree = await cut("live", ["-b", "live", "@", "main"], [RUNNING]);
		const root = enteredAgo(tree, DEV_SHELL_IDLE_MS + 60_000);

		const outcome = await sweepKnowing({ standingIn: () => [tree] });

		expect(outcome.dropped).toEqual([]);
		const kept = { symlink: lstatSync(root).isSymbolicLink() };
		expect(kept).toEqual({ symlink: true });
	});
});

describe("taking a tree only while its sessions have all ended", () => {
	it("doesn't run the take for a tree a running session holds", async () => {
		const { cut, memory } = await setUp();
		const tree = await cut("live", ["-b", "live", "@", "main"], [RUNNING]);
		let ran = false;

		const forgotten = await memory.whileUnheld(
			tree,
			async () => {
				ran = true;
				return true;
			},
			machine,
		);

		expect(ran, "the take never ran for a tree a running session holds").toBe(
			false,
		);
		expect(forgotten).toBeUndefined();
		expect(memory.recall().map((one) => one.path)).toContain(tree);
	});
});

describe("taking a tree in a repository of thousands", () => {
	// git's worktree move and remove each read every worktree the repository
	// has: on 22 November, with 2,061 in one, they took 29 s and 19 s a take,
	// so a run took 20 of 1,800 waiting, and each fell further behind.
	it("takes it through pi's guarded git without a git command that reads every worktree", async () => {
		const { main, state, memory, lockPath, cut } = await setUp();
		const tree = await cut("done", ["--detach", "@", "main"]);
		const ran: string[][] = [];
		const watched: Exec = async (command, args) => {
			if (command === "git") ran.push([...args]);
			return await exec(command, args);
		};
		// The outside sweep's git is always guarded, and the guard runs git
		// in a tree only while its git folder names it back, so a take that
		// left that folder naming the old place would be refused every time.
		// Trees are said to be cut elsewhere, so the guard holds these to its
		// back-pointer check alone.
		const home = realpathSync(mkdtempSync(join(tmpdir(), "sweep-home-")));
		const trees = realpathSync(mkdtempSync(join(tmpdir(), "sweep-trees-")));
		try {
			const outcome = await sweepEndedTrees({
				exec: guardedExec(watched, () => ({ home, fenced: false, trees })),
				memory,
				claims: [],
				lockPath,
				facts: machine,
			});

			expect(outcome.refused).toEqual([]);
			expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		} finally {
			rmSync(home, { recursive: true, force: true });
			rmSync(trees, { recursive: true, force: true });
		}
		// The judging phase lists the repository's worktrees once; nothing
		// else may ask git about worktrees, since each such command reads
		// every one.
		const worktreeCommands = ran
			.filter((args) => args.includes("worktree"))
			.map((args) => args[args.indexOf("worktree") + 1]);
		expect(
			worktreeCommands.filter((sub) => sub !== "list"),
			"a take asked git to read every worktree",
		).toEqual([]);
		const listed = await git(main, "worktree", "list", "--porcelain");
		expect(listed, "git still lists the taken tree").not.toContain(tree);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(asidesOf(state, tree), "the tree moved aside is gone too").toEqual(
			[],
		);
	});

	it("keeps one whose git folder holds submodules, as git would", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await cut("modules", ["--detach", "@", "main"]);
		const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
		mkdirSync(join(gitDir, "modules"));

		const outcome = await sweep();

		expect(outcome.taken).toEqual([]);
		expect(outcome.refused).toEqual([
			{ path: tree, why: "it holds submodules" },
		]);
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
		const listed = await git(main, "worktree", "list", "--porcelain");
		expect(listed, "git still lists the kept tree").toContain(tree);
	});

	it("keeps one with a submodule checked out at a name git would quote", async () => {
		const { main, state, memory, lockPath, cut } = await setUp();
		const tree = await cut("nested", ["--detach", "@", "main"]);
		const commit = await git(main, "rev-parse", "HEAD");
		// A clone of its own checked out inside, added to the index as the
		// take begins, after the sweep judged the tree clean.
		let added = false;
		const nested: Exec = async (command, args) => {
			const take = ["ls-files", "--stage", "-z"].every((arg) =>
				args.includes(arg),
			);
			if (command === "git" && take && !added) {
				added = true;
				const where = args[args.indexOf("-C") + 1] ?? "";
				mkdirSync(join(where, "données"));
				writeFileSync(join(where, "données", ".git"), "gitdir: elsewhere\n");
				await git(
					where,
					"update-index",
					"--add",
					"--cacheinfo",
					`160000,${commit},données`,
				);
			}
			return await exec(command, args);
		};

		const outcome = await sweepEndedTrees({
			exec: nested,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.refused).toEqual([
			{ path: tree, why: "it holds submodules" },
		]);
		expect(
			existsSync(join(tree, "données", ".git")),
			"the submodule's git folder is kept",
		).toBe(true);
		expect(asidesOf(state, tree)).toEqual([]);
	});

	it("keeps one whose .git is a link to another tree's, and that tree's git", async () => {
		const { main, cut, sweep } = await setUp();
		const ended = await cut("ended", ["--detach", "@", "main"]);
		const live = await cut("live", ["--detach", "@", "main"], [RUNNING]);
		const liveGit = await git(live, "rev-parse", "--absolute-git-dir");
		// Whatever ran in the ended tree pointed its .git at the live one's,
		// whose git folder names that link's target back.
		rmSync(join(ended, ".git"));
		symlinkSync(join(live, ".git"), join(ended, ".git"));

		const outcome = await sweep();

		// Kept before git is asked anything of it, where it was refused
		// at its take: a link there can name any index at all.
		expect(outcome.taken.map((one) => one.path)).not.toContain(ended);
		expect(outcome.kept).toContainEqual({
			path: ended,
			why: "where its index lies can't be read plainly, so it is kept unjudged",
		});
		expect(existsSync(liveGit), "the live tree's git folder is kept").toBe(
			true,
		);
		expect(await git(live, "status", "--porcelain")).toBe("");
		expect(
			worktreesOf(await git(main, "worktree", "list", "--porcelain")),
		).toContain(live);
	});

	it("keeps one whose .git names another tree's git folder, and that tree's git", async () => {
		const { main, cut, sweep } = await setUp();
		const ended = await cut("ended", ["--detach", "@", "main"]);
		const live = await cut("live", ["--detach", "@", "main"], [RUNNING]);
		const liveGit = await git(live, "rev-parse", "--absolute-git-dir");
		// A plain .git file naming the live tree's folder, which names the
		// live tree back, not this one: git reads this tree against the live
		// one's index at the same commit, so it judges clean.
		writeFileSync(join(ended, ".git"), `gitdir: ${liveGit}\n`);

		const outcome = await sweep();

		expect(outcome.taken.map((one) => one.path)).not.toContain(ended);
		expect(outcome.refused).toEqual([
			{ path: ended, why: `git's folder for it names ${live}` },
		]);
		expect(readFileSync(join(liveGit, "gitdir"), "utf8").trim()).toBe(
			join(live, ".git"),
		);
		expect(await git(live, "status", "--porcelain")).toBe("");
		expect(
			worktreesOf(await git(main, "worktree", "list", "--porcelain")),
		).toContain(live);
	});

	it("keeps one that turned dirty, putting it back as it was", async () => {
		const { main, memory, lockPath, cut } = await setUp();
		const tree = await cut("late", ["--detach", "@", "main"]);
		// A file written as the take begins, after the sweep judged it clean.
		const late = writingAsTheTakeBegins();

		const outcome = await sweepEndedTrees({
			exec: late,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.taken).toEqual([]);
		expect(outcome.refused).toEqual([
			{ path: tree, why: "it contains modified or untracked files" },
		]);
		expect(readFileSync(join(tree, "notes.txt"), "utf8")).toBe("unsaved\n");
		expect(memory.recall().map((one) => one.path)).toContain(tree);
		// Git's folder names the tree at its own place again, so git lists it
		// there and pi's guarded git still runs in it.
		const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
		expect(readFileSync(join(gitDir, "gitdir"), "utf8").trim()).toBe(
			join(tree, ".git"),
		);
		expect(
			worktreesOf(await git(main, "worktree", "list", "--porcelain")),
		).toContain(tree);
		expect(await git(tree, "status", "--porcelain")).toContain("notes.txt");
	});

	it("keeps one holding only a new file where the repository hides untracked files", async () => {
		const { main, memory, lockPath, cut } = await setUp();
		await git(main, "config", "status.showUntrackedFiles", "no");
		const tree = await cut("hidden", ["--detach", "@", "main"]);
		const late = writingAsTheTakeBegins();

		const outcome = await sweepEndedTrees({
			exec: late,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.refused).toEqual([
			{ path: tree, why: "it contains modified or untracked files" },
		]);
		expect(readFileSync(join(tree, "notes.txt"), "utf8")).toBe("unsaved\n");
	});

	it("leaves a tree that turned dirty aside, where git still reads it, when its place was taken", async () => {
		const { state, memory, lockPath, cut } = await setUp();
		const tree = await cut("crowded", ["--detach", "@", "main"]);
		const crowd: Exec = async (command, args) => {
			if (command === "git" && args.includes("--ignore-submodules=none")) {
				const where = args[args.indexOf("-C") + 1] ?? "";
				writeFileSync(join(where, "notes.txt"), "unsaved\n");
				mkdirSync(tree);
				writeFileSync(join(tree, "other"), "something else's\n");
			}
			return await exec(command, args);
		};

		const outcome = await sweepEndedTrees({
			exec: crowd,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		const [aside] = asidesOf(state, tree);
		expect(aside, "the tree is left aside").toBeDefined();
		expect(outcome.refused).toEqual([
			{
				path: tree,
				why: expect.stringMatching(
					/^it contains modified or untracked files; it is left at .*\.going-/,
				),
			},
		]);
		expect(await git(aside ?? "", "status", "--porcelain")).toContain(
			"notes.txt",
		);
	});

	it("reads a tree's status without rewriting its index, in the survey or the take", async () => {
		const { memory, lockPath, cut } = await setUp();
		const tree = await cut("stale", ["--detach", "@", "main"]);
		// A tracked file whose stat the index no longer matches, an hour
		// back, so a status that may lock would refresh the index and write
		// it back.
		const earlier = new Date(Date.now() - 60 * 60_000);
		lutimesSync(join(tree, ".gitignore"), earlier, earlier);
		const written: { take: boolean; wrote: boolean }[] = [];
		const watched: Exec = async (command, args) => {
			// The tree itself, or set aside as it is taken, never the checkout
			// the survey reads beside it.
			const where = args[args.indexOf("-C") + 1] ?? "";
			if (
				command !== "git" ||
				!args.includes("status") ||
				!where.startsWith(tree)
			) {
				return await exec(command, args);
			}
			const index = join(
				await git(where, "rev-parse", "--absolute-git-dir"),
				"index",
			);
			// Git writes an index through a lock file it renames into place, so
			// a new inode shows a rewrite where timestamps are too coarse to.
			const stamp = () => {
				const { ino, mtimeNs } = statSync(index, { bigint: true });
				return `${ino}:${mtimeNs}`;
			};
			const before = stamp();
			const result = await exec(command, args);
			written.push({
				take: args.includes("--ignore-submodules=none"),
				wrote: stamp() !== before,
			});
			return result;
		};

		const outcome = await sweepEndedTrees({
			exec: watched,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		expect(
			written.map((one) => one.take),
			"the survey asked, then the take",
		).toEqual([false, true]);
		expect(
			written.map((one) => one.wrote),
			"no status rewrote the index",
		).toEqual([false, false]);
	});

	it("puts back home a tree whose tracked file changed under a stale stat", async () => {
		const { memory, lockPath, cut } = await setUp();
		const tree = await cut("edited", ["--detach", "@", "main"]);
		// The same size as what the index holds, under a stat it doesn't
		// match, so only reading the file shows git the change.
		const edit: Exec = async (command, args) => {
			if (command === "git" && args.includes("--ignore-submodules=none")) {
				const where = args[args.indexOf("-C") + 1] ?? "";
				writeFileSync(join(where, ".gitignore"), "output/\n");
				const later = new Date(Date.now() + 60_000);
				lutimesSync(join(where, ".gitignore"), later, later);
			}
			return await exec(command, args);
		};

		const outcome = await sweepEndedTrees({
			exec: edit,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.refused).toEqual([
			{ path: tree, why: "it contains modified or untracked files" },
		]);
		expect(readFileSync(join(tree, ".gitignore"), "utf8")).toBe("output/\n");
	});

	it("leaves a tree cut at the same place mid-take its own git folder", async () => {
		const { main, memory, lockPath, cut } = await setUp();
		const tree = await cut("again", ["--detach", "@", "main"]);
		// A session asks for the same snapshot while the old one is aside.
		const recut: Exec = async (command, args) => {
			if (command === "git" && args.includes("--ignore-submodules=none")) {
				await git(main, "worktree", "add", "-q", "--detach", tree, "main");
			}
			return await exec(command, args);
		};

		const outcome = await sweepEndedTrees({
			exec: recut,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.taken.map((one) => one.path)).toEqual([tree]);
		const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
		expect(existsSync(join(gitDir, "HEAD")), "the new tree's git folder").toBe(
			true,
		);
		expect(await git(tree, "status", "--porcelain")).toBe("");
		const listed = await git(main, "worktree", "list", "--porcelain");
		expect(listed).toContain(tree);
	});

	// Root removes what a folder's mode refuses, so the git folder would go.
	it.skipIf(process.getuid?.() === 0)(
		"says a git folder that won't go stays, and goes on to the next tree",
		async () => {
			const { cut, state, sweep } = await setUp();
			const stuck = await cut("stuck", ["--detach", "@", "main"]);
			const next = await cut("next", ["--detach", "@", "main"]);
			const gitDir = await git(stuck, "rev-parse", "--absolute-git-dir");
			const readOnly = join(gitDir, "held");
			mkdirSync(join(readOnly, "deep"), { recursive: true });
			writeFileSync(join(readOnly, "deep", "file"), "kept\n");
			chmodSync(readOnly, 0o500);
			try {
				const outcome = await sweep();

				expect(outcome.taken.map((one) => one.path)).toEqual([next]);
				expect(outcome.refused).toEqual([
					{
						path: stuck,
						why: expect.stringMatching(/^its git folder .* stays: /),
					},
				]);
				expect(existsSync(stuck), `${stuck}'s files are gone`).toBe(false);
				expect(asidesOf(state, stuck), `${stuck}'s aside is gone`).toEqual([]);
			} finally {
				chmodSync(readOnly, 0o700);
			}
		},
	);

	// Root removes what a folder's mode refuses, so the aside would go.
	it.skipIf(process.getuid?.() === 0)(
		"says where what won't go is left, and still lets its git folder go",
		async () => {
			const { main, memory, cut, state, sweep } = await setUp();
			const tree = await cut("cache", ["--detach", "@", "main"]);
			const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
			// Build output the commit ignores, read-only as a module cache is.
			const readOnly = join(tree, "target", "held");
			mkdirSync(join(readOnly, "deep"), { recursive: true });
			writeFileSync(join(readOnly, "deep", "file"), "built\n");
			chmodSync(readOnly, 0o500);
			try {
				const outcome = await sweep();

				const [aside] = asidesOf(state, tree);
				expect(outcome.refused).toEqual([
					{
						path: tree,
						why: expect.stringMatching(/; what is left is at .*\.going-/),
					},
				]);
				expect(outcome.refused[0]?.why).toContain(aside ?? "no aside");
				expect(
					existsSync(join(aside ?? "", "target", "held", "deep")),
					"the tree's held folder is in the aside",
				).toBe(true);
				expect(existsSync(tree), "nothing at its own path").toBe(false);
				expect(existsSync(gitDir), "its git folder").toBe(false);
				const listed = worktreesOf(
					await git(main, "worktree", "list", "--porcelain"),
				);
				expect(listed).not.toContain(tree);
				expect(listed).not.toContain(aside);
				expect(
					memory.recall().map((one) => one.path),
					"its record",
				).not.toContain(tree);
			} finally {
				for (const where of [tree, ...asidesOf(state, tree)]) {
					const held = join(where, "target", "held");
					if (existsSync(held)) chmodSync(held, 0o700);
				}
			}
		},
	);

	it("leaves a git folder that names another tree by the time it would go", async () => {
		const { memory, lockPath, cut, state } = await setUp();
		const tree = await cut("renamed", ["--detach", "@", "main"]);
		const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
		const elsewhere = join(state, "elsewhere", ".git");
		// Once the take has asked git about the aside, something points its
		// git folder at another tree, as a repair or a move would.
		const repointed: Exec = async (command, args) => {
			const result = await exec(command, args);
			if (command === "git" && args.includes("--ignore-submodules=none")) {
				writeFileSync(join(gitDir, "gitdir"), `${elsewhere}\n`);
			}
			return result;
		};

		const outcome = await sweepEndedTrees({
			exec: repointed,
			memory,
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.refused).toEqual([
			{
				path: tree,
				why: `its git folder ${gitDir} no longer names it, so it stays`,
			},
		]);
		expect(existsSync(join(gitDir, "HEAD")), "its git folder").toBe(true);
		expect(readFileSync(join(gitDir, "gitdir"), "utf8").trim()).toBe(elsewhere);
		expect(asidesOf(state, tree), "what was aside").toEqual([]);
	});
});

/**
 * The runner, writing an untracked notes.txt into a tree as the take
 * begins, after the sweep judged the tree clean.
 */
function writingAsTheTakeBegins(): Exec {
	return async (command, args) => {
		if (command === "git" && args.includes("--ignore-submodules=none")) {
			const where = args[args.indexOf("-C") + 1] ?? "";
			writeFileSync(join(where, "notes.txt"), "unsaved\n");
		}
		return await exec(command, args);
	};
}

/** The worktrees `git worktree list --porcelain` names, each whole. */
function worktreesOf(listed: string): string[] {
	return listed
		.split("\n")
		.filter((line) => line.startsWith("worktree "))
		.map((line) => line.slice("worktree ".length));
}

/** What of `tree` is left moved aside beside it. */
function asidesOf(state: string, tree: string): string[] {
	return readdirSync(state)
		.filter((name) => name.startsWith(`${basename(tree)}.going-`))
		.map((name) => join(state, name));
}

describe("a tree whose record another process holds locked past the wait", () => {
	// On 22 November one record's lock, held past 10 s on a loaded machine,
	// failed the outside sweep's whole run 40 minutes in, logging nothing it
	// took.
	const held = "its record's lock has been held for over 10s";

	/** `real`, but another process holds `locked`'s record past the wait. */
	function lockedFor(
		real: ReturnType<typeof createTreeMemory>,
		locked: string,
	): ReturnType<typeof createTreeMemory> {
		const memory: typeof real = Object.create(real);
		const refuse = (path: string) => {
			// Coded as file-lock's own throw is, which its test pins.
			if (path === locked) {
				throw Object.assign(new Error(held), { code: "ELOCKHELD" });
			}
		};
		memory.whileUnheld = async (path, take, facts) => {
			refuse(path);
			return await real.whileUnheld(path, take, facts);
		};
		memory.holdWhileUnheld = async (
			path,
			lock,
			facts,
			stopped,
			unaskedSince,
		) => {
			refuse(path);
			return await real.holdWhileUnheld(
				path,
				lock,
				facts,
				stopped,
				unaskedSince,
			);
		};
		return memory;
	}

	it("keeps that ended tree and takes the others", async () => {
		const { memory, lockPath, cut } = await setUp();
		const first = await cut("first", ["--detach", "@", "main"]);
		const middle = await cut("middle", ["--detach", "@", "main"]);
		const last = await cut("last", ["--detach", "@", "main"]);

		const outcome = await sweepEndedTrees({
			exec,
			memory: lockedFor(memory, middle),
			claims: [],
			lockPath,
			facts: machine,
		});

		expect(outcome.taken.map((one) => one.path).sort()).toEqual(
			[first, last].sort(),
		);
		expect(outcome.kept, "the one it couldn't lock").toContainEqual({
			path: middle,
			why: held,
		});
		expect(outcome.refused).toEqual([]);
		expect(existsSync(middle), `${middle} is kept`).toBe(true);
		expect(memory.recall().map((one) => one.path)).toContain(middle);
	});

	it("keeps that tree a quest claims until spent", async () => {
		const { memory, lockPath, cut } = await setUp();
		const claimed = await cut("claimed", ["--detach", "@", "main"]);

		const outcome = await sweepEndedTrees({
			exec,
			memory: lockedFor(memory, claimed),
			claims: { held: [], untilSpent: [claimed] },
			lockPath,
			facts: machine,
		});

		expect(outcome.kept).toContainEqual({ path: claimed, why: held });
		expect(existsSync(claimed), `${claimed} is kept`).toBe(true);
		expect(memory.recall().map((one) => one.path)).toContain(claimed);
	});

	it("keeps that tree of a clone gone with finished work", async () => {
		const { memory, lockPath, lostClone } = await setUp();
		const { tree, clone } = await lostClone("lost");

		const outcome = await sweepEndedTrees({
			exec,
			memory: lockedFor(memory, tree),
			claims: [],
			lockPath,
			facts: machine,
			wentWithFinishedWork: (gitDir) => gitDir.startsWith(clone),
		});

		expect(outcome.kept).toContainEqual({ path: tree, why: held });
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("keeps that tree of another provider", async () => {
		const { memory, lockPath, elsewhereTree } = await setUp();
		const tree = elsewhereTree("dev-tree");
		settleFolder(tree);
		const provider = elsewhere(undefined, async (spent) => {
			rmSync(spent.path, { recursive: true, force: true });
		});

		const outcome = await sweepEndedTrees({
			exec,
			memory: lockedFor(memory, tree),
			claims: [],
			lockPath,
			facts: machineWithUs,
			providers: () => [provider],
		});

		expect(outcome.kept).toContainEqual({ path: tree, why: held });
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});
});
